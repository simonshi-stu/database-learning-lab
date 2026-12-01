#!/usr/bin/env node
'use strict';

// node learn-from-zero/check-browser.cjs http://localhost:8000/learn-from-zero/
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Replay the local teaching functions separately from the deployed player. One
// expected entry per record() call catches skipped/repeated lines inside loops.
function lessonFixtures() {
  let frames;
  const ctx = vm.createContext({
    structuredClone,
    record(tag, explanation) { frames.push({ tag, explanation }); }
  });
  for (const filename of ['routes.js', 'foundations.js', 'lessons.js', 'prerequisites.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, filename), 'utf8'), ctx, { filename });
  }
  const routes = vm.runInContext('({...routes, ...foundations, ...prerequisites})', ctx);
  const lessons = vm.runInContext('[...lessons, ...prerequisiteLessons]', ctx);
  const fixtures = new Map();
  for (const { id, title } of lessons) {
    const { fn, inputs } = routes[id];
    const source = new Map();
    for (const line of fn.toString().split('\n')) {
      const match = line.trim().match(/^(.*?)\s*\/\/\s*@(\w+)\s*$/);
      if (match) source.set(match[2], match[1]);
    }
    const cases = inputs.map(({ label, args }) => {
      frames = [];
      fn(...structuredClone(args));
      for (const frame of frames) {
        assert.ok(source.has(frame.tag), `${id}: no source marker for ${frame.tag}`);
        frame.code = source.get(frame.tag);
      }
      assert.ok(frames.length > 0, `${id}/${label}: empty route`);
      return { label, frames };
    });
    fixtures.set(id, { id, title, cases });
  }
  assert.equal(fixtures.size, 16);
  return fixtures;
}

async function openLesson(page, lesson) {
  const closedDirectory = page.locator('details#directory:not([open]) > summary');
  if (await closedDirectory.count()) await closedDirectory.click();
  await page.locator(`#navlist a[href="#${lesson.id}"]`).click();
  await page.waitForFunction(({ id, title }) =>
    location.hash === '#' + id && document.querySelector('h2#title')?.textContent.trim() === title,
  { id: lesson.id, title: lesson.title });
}

async function snapshot(page) {
  return page.evaluate(() => {
    const el = id => document.getElementById(id);
    const source = el('source');
    const active = source.querySelectorAll('.line[aria-current="step"]');
    const top = source.getBoundingClientRect().top + source.clientTop;
    for (const line of active) {
      const rect = line.getBoundingClientRect();
      if (rect.height === 0 || rect.top < top - 1 || rect.bottom > top + source.clientHeight + 1) {
        throw new Error(`restored line ${line.dataset.line} is clipped in #source`);
      }
    }
    return {
      hash: location.hash, title: el('title').innerText, scenario: el('scenario').value,
      position: el('position').innerText, trace: el('trace').innerText, changes: el('changes').innerText,
      active: Array.from(active, line => [line.dataset.line, line.dataset.tag])
    };
  });
}

async function checkResume(page, fixtures) {
  await openLesson(page, fixtures.get('sale'));
  await page.locator('#scenario').selectOption('1');
  await page.locator('#run').click();
  const first = await snapshot(page);
  assert.equal(first.position, '第 1 / 5 步');
  assert.equal(first.active.length, 1);
  await page.locator('#next').click();
  const middle = await snapshot(page);
  assert.equal(middle.position, '第 2 / 5 步');
  await page.locator('#prev').click();
  assert.deepEqual(await snapshot(page), first, 'previous step');
  await page.locator('#next').click();
  async function resume(saved) {
    await page.reload();
    assert.deepEqual(await snapshot(page), saved, 'resume after refresh');
    await openLesson(page, fixtures.get('dates'));
    await page.goBack();
    await page.waitForFunction(() => location.hash === '#sale' && document.querySelector('#title')?.textContent.includes('最后一件'));
    assert.deepEqual(await snapshot(page), saved, 'resume after Back');
  }
  await resume(middle);
  await page.locator('#end').click();
  const last = await snapshot(page);
  assert.equal(last.position, '第 5 / 5 步');
  await resume(last);
  assert.equal(await page.locator('#progress').innerText(), '已看完：2 / 16 课');
  await page.locator('#scenario').selectOption('0');
  assert.deepEqual((await snapshot(page)).active, [], 'scenario change should clear the highlight');
}

// Runs in the page. The test never scrolls the source pane; the student's
// active line must already be visible, including on phones where it wraps.
async function walkCase({ lesson, index, label, frames }) {
  const el = id => document.getElementById(id);
  let step = 0;
  const check = (condition, message) => {
    if (!condition) throw new Error(`${lesson} / ${label} / step ${step}: ${message}`);
  };
  const scenario = el('scenario');
  check(scenario.options[index]?.value === String(index), 'missing numeric option');
  check(scenario.options[index].text.trim() === label, 'incorrect scenario label');
  if (scenario.selectedIndex !== index) {
    scenario.value = String(index);
    scenario.dispatchEvent(new Event('change', { bubbles: true }));
    check(!el('source').querySelector('[aria-current="step"]'), 'stale highlight after change');
  }
  const panel = el('source');
  const lines = [...panel.querySelectorAll('.line')];
  check(lines.every((line, i) => Number(line.dataset.line) === i + 1), 'source line numbers');
  for (const expected of frames) {
    step++;
    el(step === 1 ? 'run' : 'next').click();
    await new Promise(requestAnimationFrame);
    const active = panel.querySelectorAll('.line[aria-current="step"]');
    check(active.length === 1, `expected one highlighted line, found ${active.length}`);
    const line = active[0];
    check(line.dataset.tag === expected.tag, `expected @${expected.tag}, found @${line.dataset.tag}`);
    check(line.textContent.includes(expected.code), `wrong statement for @${expected.tag}`);
    const trace = el('trace').innerText;
    check(trace.includes(`第 ${line.dataset.line} 行`) && trace.includes(expected.explanation), `wrong trace: ${trace}`);
    check(/\p{Script=Han}/u.test(el('changes').innerText), 'missing Chinese state');
    check(el('position').innerText === `第 ${step} / ${frames.length} 步`, `position: ${el('position').innerText}`);
    check(el('prev').disabled === (step === 1) && el('next').disabled === (step === frames.length), 'step controls');
    const rect = line.getBoundingClientRect();
    const bounds = panel.getBoundingClientRect();
    const top = bounds.top + panel.clientTop;
    check(rect.height > 0 && rect.top >= top - 1 && rect.bottom <= top + panel.clientHeight + 1,
      `line ${line.dataset.line} (${rect.top}..${rect.bottom}) clipped inside panel (${top}..${top + panel.clientHeight})`);
    const viewport = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > viewport) {
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let description = 'overflowing element';
      while (texts.nextNode()) {
        range.selectNodeContents(texts.currentNode);
        if (range.getBoundingClientRect().right > viewport + 1) {
          description = texts.currentNode.textContent.trim().slice(0, 90);
          break;
        }
      }
      check(false, `document width ${document.documentElement.scrollWidth} exceeds ${viewport}px: ${description}`);
    }
  }
  return Object.fromEntries(Array.from(el('changes').querySelectorAll('dt'), dt =>
    [dt.innerText.trim(), dt.nextElementSibling.innerText.trim()]));
}

// Independently specified business outcomes, read from the visible ledger,
// rather than accepting the same code that generated the trace as the oracle.
const outcomes = {
  sale: [
    { 响应: 201, 订单: ['order-002'], 可售库存: 0, 明细数量: [1], 销售流水: [-1] },
    { 响应: 409, 订单: ['order-001'], 可售库存: 0, 明细数量: [1], 销售流水: [-1] }
  ],
  conflict: [
    { 状态码: 201, 订单号: 101, 件数: 1, 库存: 0 },
    { 状态码: 409, 原订单号: 101, 原件数: 1, 本次件数: 2, 库存: 0 }
  ],
  dates: [
    { 退房: 4, 需占用的夜晚: [2, 3] }, { 退房: 3, 需占用的夜晚: [2] }, { 结果: '日期无效' }
  ],
  nights: [
    { 本次预订: 'BOOKED', 本次房晚: [2, 3], 别人的占用: [] },
    { 本次预订: 'REJECTED', 本次房晚: [], 别人的占用: [3] },
    { 本次预订: '无记录', 本次房晚: [], 别人的占用: [] }
  ]
};

function checkOutcome(id, index, state) {
  const expected = outcomes[id]?.[index];
  if (!expected) return;
  for (const [key, value] of Object.entries(expected)) {
    assert.ok(Object.hasOwn(state, key), `${id}/${index}: missing ${key} in ${JSON.stringify(state)}`);
    const current = state[key].split('→').at(-1).trim();
    const display = Array.isArray(value) ? value.join('、') || '空' : String(value);
    assert.equal(current, display, `${id}/${index}: ${key} was ${state[key]}`);
  }
}

async function checkQuiz(page) {
  await page.locator('#quizbox > summary').click();
  const boxes = page.locator('#options input[type="checkbox"]');
  await boxes.nth(1).check();
  await page.locator('#check').click();
  const wrong = await page.locator('#feedback').innerText();
  assert.match(wrong, /再选|重选/);
  await boxes.nth(1).uncheck();
  await boxes.nth(0).check();
  await boxes.nth(2).check();
  await page.locator('#check').click();
  const right = await page.locator('#feedback').innerText();
  assert.notEqual(right, wrong, 'changing quiz answers must update the verdict');
  assert.match(right, /^(选对|正确|答对)/);
}

const downloadNames = ['真实项目实验.py', '编程练习.py', 'hotel_source_lab.py', 'sales_source_lab.py'];

async function checkDownloadLinks(page, downloads) {
  for (const link of await page.locator('a[download]').all()) {
    const url = await link.evaluate(a => a.href);
    if (downloads.has(url)) continue;
    const name = decodeURIComponent(new URL(url).pathname.split('/').pop());
    assert.ok(downloadNames.includes(name), `unexpected download ${url}`);
    const closed = page.locator('#evidence:not([open]) > summary');
    if (await closed.count()) await closed.click();
    downloads.add(url);
    const [file] = await Promise.all([page.waitForEvent('download'), link.click()]);
    assert.equal(file.url(), url);
    assert.match(file.suggestedFilename(), /\.py$/);
    const downloaded = await file.path();
    assert.ok(downloaded, `download failed: ${name}`);
    const text = filename => fs.readFileSync(filename, 'utf8').replace(/\r\n/g, '\n');
    assert.equal(text(downloaded), text(path.join(__dirname, name)), `downloaded ${name} content`);
  }
}

async function checkViewport(browser, base, width, fixtures) {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
  try {
    await context.addInitScript(() => {
      if (!sessionStorage.getItem('acceptance-seeded')) {
        localStorage.setItem('learn01-v1', JSON.stringify(['transaction']));
        sessionStorage.setItem('acceptance-seeded', '1');
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(15000);
    const errors = [];
    const downloads = new Set();
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`);
    });
    page.on('requestfailed', request => {
      const message = request.failure()?.errorText;
      // Chromium can cancel a navigation when it hands the response to its download manager.
      if (message !== 'net::ERR_ABORTED' || !downloads.has(request.url())) errors.push(`${message} ${request.url()}`);
    });
    await page.goto(new URL('#transaction', base).href);
    const progress = page.locator('#progress');
    assert.equal(await progress.innerText(), '已看完：1 / 16 课', 'old completed transaction');
    assert.deepEqual((await snapshot(page)).active, [], 'no highlight before first run');
    await page.locator('#run').click();
    await page.locator('#end').click();
    assert.equal(await progress.innerText(), '已看完：1 / 16 课', 'replaying the seeded lesson counts only once');
    const hrefs = await page.locator('#navlist a').evaluateAll(links => links.map(a => a.getAttribute('href')));
    assert.deepEqual(hrefs.sort(), [...fixtures.keys()].map(id => '#' + id).sort(), 'existing lesson hash links');
    await checkResume(page, fixtures);
    let cases = 0;
    let steps = 0;
    for (const lesson of fixtures.values()) {
      await openLesson(page, lesson);
      if (lesson.id === 'sale') await checkQuiz(page);
      await checkDownloadLinks(page, downloads);
      assert.equal(await page.locator('#scenario option').count(), lesson.cases.length, `${lesson.id}: number of cases`);
      for (const [index, item] of lesson.cases.entries()) {
        const state = await page.evaluate(walkCase, { lesson: lesson.id, index, ...item });
        checkOutcome(lesson.id, index, state);
        cases++;
        steps += item.frames.length;
      }
      assert.deepEqual(errors, [], 'browser errors');
    }
    assert.equal(await progress.innerText(), '已看完：16 / 16 课');
    await page.reload();
    assert.equal(await progress.innerText(), '已看完：16 / 16 课', 'completion persists');
    assert.deepEqual([...downloads].map(url => decodeURIComponent(new URL(url).pathname.split('/').pop())).sort(),
      [...downloadNames].sort(), 'all four downloads');
    assert.deepEqual(errors, [], 'browser errors');
    console.log(`PASS ${width}px: 16 lessons, ${cases} scenarios, ${steps} steps; migration, resume, quiz and downloads`);
  } finally { await context.close(); }
}

async function main() {
  const arg = process.argv[2] || process.env.BASE_URL;
  if (!arg) throw new Error('Usage: node learn-from-zero/check-browser.cjs <http(s)://host/path/learn-from-zero/>');
  const base = new URL(arg);
  assert.ok(/^https?:$/.test(base.protocol), 'expected HTTP(S) URL');
  const fixtures = lessonFixtures();
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ timeout: 20000 });
  const deadline = setTimeout(() => {
    console.error('Browser acceptance exceeded 120 seconds');
    process.exitCode = 1;
    void browser.close();
  }, 120000);
  try {
    for (const width of [1280, 390]) {
      try { await checkViewport(browser, base, width, fixtures); }
      catch (error) { throw new Error(`${width}px ${base.href}: ${error.message}`, { cause: error }); }
    }
  } finally {
    clearTimeout(deadline);
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
