#!/usr/bin/env node
'use strict';

// node learn-from-zero/check-browser.cjs [--pilots] [--screenshots <dir>] <url>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseArgs } = require('node:util');
const pilots = ['transaction', 'conflict'];

// Replay the local teaching functions separately from the deployed player. One
// expected entry per record() call catches skipped/repeated lines inside loops.
function lessonFixtures(pilotsOnly) {
  let frames;
  const ctx = vm.createContext({
    structuredClone,
    record(tag, explanation, state, writes = {}) {
      frames.push(structuredClone({ tag, explanation, state, writes }));
    }
  });
  for (const filename of ['routes.js', 'foundations.js', 'lessons.js', 'prerequisites.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, filename), 'utf8'), ctx, { filename });
  }
  const routes = vm.runInContext('({...routes, ...foundations, ...prerequisites})', ctx);
  const lessons = vm.runInContext('[...lessons, ...prerequisiteLessons]', ctx);
  const fixtures = new Map();
  for (const { id, title } of lessons) {
    if (pilotsOnly && !pilots.includes(id)) {
      fixtures.set(id, { id, title });
      continue;
    }
    const { fn, inputs } = routes[id];
    const source = new Map();
    for (const line of fn.toString().split('\n')) {
      const match = line.trim().match(/^(.*?)\s*\/\/\s*@(\w+)\s*$/);
      if (match) source.set(match[2], match[1]);
    }
    const cases = inputs.map(({ label, args }) => {
      frames = [];
      const result = structuredClone(fn(...structuredClone(args)));
      for (const frame of frames) {
        assert.ok(source.has(frame.tag), `${id}: no source marker for ${frame.tag}`);
        frame.code = source.get(frame.tag);
      }
      assert.ok(frames.length > 0, `${id}/${label}: empty route`);
      return { label, frames, call: `${fn.name}(${args.map(arg => JSON.stringify(arg)).join(', ')})`, result };
    });
    fixtures.set(id, { id, title, cases });
  }
  assert.equal(fixtures.size, 16);
  if (!pilotsOnly) assert.equal([...fixtures.values()].reduce((total, lesson) => total + lesson.cases.length, 0), 36);
  for (const [id, counts] of [['transaction', [9, 5, 7]], ['conflict', [5, 5]]]) {
    assert.deepEqual(Array.from(fixtures.get(id).cases, item => item.frames.length), counts, `${id}: pilot lengths`);
  }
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
      if (!el('sourceWrap').open) continue;
      const rect = line.getBoundingClientRect();
      if (rect.height === 0 || rect.top < top - 1 || rect.bottom > top + source.clientHeight + 1) {
        throw new Error(`restored line ${line.dataset.line} is clipped in #source`);
      }
    }
    return {
      hash: location.hash, title: el('title').innerText, scenario: el('scenario').value,
      position: el('position').innerText, trace: el('trace').innerText, changes: el('changes').innerText,
      effect: el('effect').innerText, lineNumber: el('lineNumber').innerText,
      sample: el('sampleCall').innerText, snippet: el('snippet').innerText,
      active: Array.from(active, line => [line.dataset.line, line.dataset.tag])
    };
  });
}

// Start measuring after native pre-click scrolling. The player may scroll only its code pane.
async function stepClick(page, id) {
  await page.evaluate(id => {
    document.addEventListener('click', event => {
      if (event.target.closest('#' + id)) window.acceptanceClickY = window.scrollY;
    }, { capture: true, once: true });
    window.acceptanceClickY = undefined;
  }, id);
  await page.locator('#' + id).click();
  const [before, after] = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return [window.acceptanceClickY, window.scrollY];
  });
  assert.ok(Math.abs(after - before) <= 2, `#${id} moved the page: ${before} → ${after}`);
}

async function checkResume(page, fixtures, id) {
  const lesson = fixtures.get(id), index = lesson.cases.length - 1;
  const total = lesson.cases[index].frames.length;
  await openLesson(page, lesson);
  await page.locator('#scenario').selectOption(String(index));
  await stepClick(page, 'run');
  const first = await snapshot(page);
  assert.equal(first.position, `第 1 / ${total} 步`);
  assert.equal(first.active.length, 1);
  await stepClick(page, 'next');
  const middle = await snapshot(page);
  assert.equal(middle.position, `第 2 / ${total} 步`);
  await stepClick(page, 'prev');
  assert.deepEqual(await snapshot(page), first, 'previous step');
  await stepClick(page, 'next');
  async function resume(saved) {
    await page.reload();
    assert.deepEqual(await snapshot(page), saved, 'resume after refresh');
    await openLesson(page, fixtures.get('dates'));
    await page.goBack();
    await page.waitForFunction(title => document.querySelector('#title')?.innerText === title, lesson.title);
    assert.deepEqual(await snapshot(page), saved, 'resume after Back');
    await page.goForward();
    await page.waitForFunction(title => document.querySelector('#title')?.innerText === title, fixtures.get('dates').title);
    await page.goBack();
    await page.waitForFunction(title => document.querySelector('#title')?.innerText === title, lesson.title);
    assert.deepEqual(await snapshot(page), saved, 'resume after Forward and Back');
  }
  await resume(middle);
  await stepClick(page, 'end');
  const last = await snapshot(page);
  assert.equal(last.position, `第 ${total} / ${total} 步`);
  await resume(last);
  await page.locator('#scenario').selectOption('0');
  const reset = await snapshot(page);
  assert.deepEqual(reset.active, [], 'scenario change should clear the highlight');
  assert.equal(reset.position, '未运行');
  assert.equal(reset.changes, '');
  assert.equal(reset.effect, '');
  assert.equal(reset.lineNumber, '');
  assert.equal(reset.snippet, '');
  assert.equal(reset.sample, lesson.cases[0].call);
}

async function checkOldBookmarks(page, fixtures) {
  // Legacy bookmarks stored only the selected input and step index.
  const bookmarks = [
    { id: 'transaction', index: 1, tag: 'addDraftOrder' },
    { id: 'conflict', index: 3, tag: 'returnConflict' }
  ];
  await page.evaluate(bookmarks => {
    for (const { id, index } of bookmarks) localStorage.setItem(`learn01-reader-v2:${id}`, JSON.stringify({ scenario: 1, index }));
  }, bookmarks);
  await page.reload();
  for (const { id, tag } of bookmarks) {
    const lesson = fixtures.get(id), item = lesson.cases[1];
    await openLesson(page, lesson);
    const saved = await snapshot(page);
    assert.equal(saved.scenario, '1', `${id}: migrated input`);
    const current = item.frames.findIndex(frame => frame.tag === tag);
    assert.equal(saved.position, `第 ${current + 1} / ${item.frames.length} 步`, `${id}: migrated cursor`);
    assert.equal(saved.active.length, 1);
    assert.equal(saved.active[0][1], tag, `${id}: migrated active line`);
    assert.equal(saved.trace, item.frames[current].explanation);
    assert.equal(saved.sample, item.call);
  }
}

// Runs in the page. The test never scrolls the source pane; the student's
// active line must already be visible; phones also show a standalone snippet.
async function walkCase({ lesson, index, label, frames, mobile }) {
  const el = id => document.getElementById(id);
  let step = 0;
  const check = (condition, message) => {
    if (!condition) throw new Error(`${lesson} / ${label} / step ${step}: ${message}`);
  };
  const scenario = el('scenario');
  check(scenario.options[index]?.value === String(index), 'missing numeric option');
  check(scenario.options[index].text.trim() === label, 'incorrect scenario label');
  check(scenario.selectedIndex === index, 'wrong scenario selected');
  const panel = el('source');
  const wrap = el('sourceWrap');
  check(wrap.open === !mobile, 'default full-function disclosure');
  const lines = [...panel.querySelectorAll('.line')];
  check(lines.every((line, i) => Number(line.dataset.line) === i + 1), 'source line numbers');
  function format(value) {
    if (Array.isArray(value)) return value.map(format).join('、') || '空';
    if (value === null) return '无';
    if (value === '') return '空字符串';
    if (typeof value === 'boolean') return value ? '是' : '否';
    return String(value);
  }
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
    check(trace === expected.explanation, `wrong trace: ${trace}`);
    check(el('lineNumber').innerText === `第 ${line.dataset.line} 行`, 'incorrect current line number');
    const position = el('position').getBoundingClientRect(), number = el('lineNumber').getBoundingClientRect();
    check(number.left >= position.right - 1 && Math.abs(number.top - position.top) < 4, 'step and line number should be adjacent');
    const effect = el('effect').innerText;
    check(/\p{Script=Han}/u.test(effect), `missing Chinese data effect: ${effect}`);
    const labels = [...el('changes').querySelectorAll('dt')];
    check(labels.length && labels.every(dt => dt.checkVisibility() && dt.nextElementSibling.checkVisibility()), 'no visible ledger');
    const changes = Object.entries(expected.writes);
    if (!changes.length) check(effect.includes('没有改数据'), `read-only step: ${effect}`);
    for (const [key, [before, after]] of changes) {
      check(effect.includes(`${key} ${format(before)} → ${format(after)}`), `missing ${key} delta: ${effect}`);
    }
    for (const [key, value] of Object.entries(expected.state)) {
      const dd = labels.find(dt => dt.innerText.trim() === key)?.nextElementSibling;
      const current = dd?.innerText.split('→').at(-1).trim().replace(/（已保存）$/, '');
      check(current === format(value), `${key}: ${dd?.innerText} (expected ${format(value)})`);
      const previous = frames[step - 2]?.state[key];
      if (lesson === 'transaction' && expected.tag.startsWith('rollbackOn') && typeof value === 'number' && previous !== value) {
        check(dd.innerText === `${previous}（草稿） → ${value}（已保存）`, `${key}: rollback must distinguish draft from saved`);
      }
    }
    check(el('position').innerText === `第 ${step} / ${frames.length} 步`, `position: ${el('position').innerText}`);
    check(el('prev').disabled === (step === 1) && el('next').disabled === (step === frames.length), 'step controls');
    const rect = line.getBoundingClientRect();
    const bounds = panel.getBoundingClientRect();
    const top = bounds.top + panel.clientTop;
    if (wrap.open) {
      const arrow = getComputedStyle(line.querySelector('.ln'), '::before').content;
      check(/[→➜➝▶➤➔]/u.test(arrow), `active marker: ${arrow}`);
      check(rect.height > 0 && rect.top >= top - 1 && rect.bottom <= top + panel.clientHeight + 1,
        `line ${line.dataset.line} (${rect.top}..${rect.bottom}) clipped inside panel (${top}..${top + panel.clientHeight})`);
    } else {
      const snippet = el('snippet');
      check(snippet.matches('pre') && snippet.checkVisibility() && snippet.innerText.trim() === expected.code, `mobile snippet for @${expected.tag}`);
      const snippetRect = snippet.getBoundingClientRect();
      check(snippetRect.top >= 0 && snippetRect.bottom <= innerHeight, `mobile snippet outside viewport for @${expected.tag}`);
    }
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
  const state = Object.fromEntries(Array.from(el('changes').querySelectorAll('dt'), dt =>
    [dt.innerText.trim(), dt.nextElementSibling.innerText.trim()]));
  return { state, branch: panel.querySelector('[aria-current="step"]').dataset.tag };
}

// Independently specified business outcomes, read from the visible ledger,
// rather than accepting the same code that generated the trace as the oracle.
const outcomes = {
  sale: [
    { 响应: 201, 订单: ['order-002'], 可售库存: 0, 明细数量: [1], 销售流水: [-1] },
    { 响应: 409, 订单: ['order-001'], 可售库存: 0, 明细数量: [1], 销售流水: [-1] }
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

function checkOutcome(id, index, state, expected = outcomes[id]?.[index]) {
  if (!expected) return;
  for (const [key, value] of Object.entries(expected)) {
    assert.ok(Object.hasOwn(state, key), `${id}/${index}: missing ${key} in ${JSON.stringify(state)}`);
    const current = state[key].split('→').at(-1).trim().replace(/（已保存）$/, '');
    const display = Array.isArray(value) ? value.join('、') || '空' : String(value);
    assert.equal(current, display, `${id}/${index}: ${key} was ${state[key]}`);
  }
}

function checkPilotResult(id, index, result, { state, branch }) {
  if (id === 'transaction') {
    const branches = ['returnCommitted', 'rollbackOnEmptyStock', 'rollbackOnPointsFailure'];
    const balances = [{orders:1, stock:0, points:10}, {orders:0, stock:0, points:0}, {orders:0, stock:1, points:0}];
    assert.equal(branch, branches[index], `${id}/${index}: displayed branch`);
    assert.deepEqual(result, balances[index], `${id}/${index}: expected final balance`);
    checkOutcome(id, index, state, {账本:'已保存', 订单数:result.orders, 库存:result.stock, 积分:result.points});
  } else {
    const retry = index === 0;
    const expected = retry ? {status:200, body:{id:101, qty:1}} : {status:409, body:{error:'同一请求号的件数不同'}};
    assert.equal(branch, retry ? 'returnOriginalOrder' : 'returnConflict', `${id}/${index}: displayed branch`);
    assert.deepEqual(result, expected, `${id}/${index}: expected HTTP response`);
    checkOutcome(id, index, state, {请求号:'K1', 订单号:retry ? result.body.id : 101, 原件数:retry ? result.body.qty : 1,
      本次件数:retry ? 1 : 2, 库存:0, 状态码:result.status});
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

async function copyAndRun(page, sandbox, lesson, index, item) {
  const label = `${lesson.id}/${index}`;
  await page.locator('#scenario').selectOption(String(index));
  const sample = page.locator('#sampleCall');
  assert.ok(await sample.isVisible(), `${label}: example hidden`);
  const visible = (await sample.innerText()).trim();
  assert.equal(visible, item.call, `${label}: selected input's invocation`);
  const sentinel = `acceptance: ${label}`;
  await page.evaluate(text => navigator.clipboard.writeText(text), sentinel);
  await page.locator('#copy').click();
  const handle = await page.waitForFunction(async sentinel => {
    const text = await navigator.clipboard.readText();
    return text && text !== sentinel && text;
  }, sentinel);
  const code = (await handle.jsonValue()).replace(/\r\n/g, '\n');
  await handle.dispose();
  assert.doesNotMatch(code, /\uFFFD|&(?:lt|gt|amp|quot|apos|#\d+|#x[\da-f]+);|\\u(?:[\da-f]{4}|\{[\da-f]+\})|\\["']/iu, `${label}: damaged/escaped code`);
  assert.match(code, /console\.log\s*\(/, `${label}: no logged example`);
  assert.ok(code.includes(visible), `${label}: clipboard disagrees with visible invocation`);
  const listing = await page.locator('#source .line code').allTextContents();
  const plain = listing.map(line => line.trimEnd()).join('\n');
  assert.equal(code.trimEnd(), `${plain}\n\nconsole.log(${visible});`, `${label}: copied listing and example`);
  if (pilots.includes(lesson.id)) {
    assert.match(code, /\/\/[^\n]*\p{Script=Han}/u, `${label}: no Chinese teaching comment`);
    assert.ok(await page.locator('#source code span').count() > 0, `${label}: missing syntax styling`);
    assert.ok(code.includes(lesson.id === 'transaction' ? 'draft.stock < 1' : 'previous.qty !== request.qty'), `${label}: raw operator`);
    if (lesson.id === 'conflict') assert.match(code, /["']K1["']/, `${label}: literal quoted key`);
  }
  // Execute the actual clipboard contents on a fresh page without course scripts.
  const blank = await sandbox.newPage();
  try {
    const logs = [], errors = [];
    blank.on('console', msg => {
      if (msg.type() === 'log') logs.push(Promise.all(msg.args().map(arg => arg.jsonValue())));
    });
    blank.on('pageerror', err => errors.push(err.message));
    await blank.addScriptTag({ content: code });
    assert.deepEqual(errors, [], `${label}: copied script error`);
    const values = await Promise.all(logs);
    assert.deepEqual(values, [[item.result]], `${label}: logged result for selected scenario`);
    return values[0][0];
  } finally { await blank.close(); }
}

async function capture(page, dir, name) {
  // Frame the controls, code and ledger within the original viewport.
  await page.locator('#scenario').evaluate(select => {
    const top = Math.max(document.querySelector('#title').getBoundingClientRect().top - 12,
      select.getBoundingClientRect().top - (innerWidth === 390 ? 60 : 190));
    window.scrollBy(0, top);
  });
  await page.screenshot({ path: path.join(dir, name), animations: 'disabled' });
}

async function checkViewport(browser, base, width, fixtures, options) {
  const mobile = width === 390;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 } });
  const sandbox = await browser.newContext();
  try {
    await sandbox.route('**/*', route => route.abort());
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.origin });
    await context.addInitScript(() => {
      if (!sessionStorage.getItem('acceptance-seeded')) {
        localStorage.setItem('learn01-v1', JSON.stringify(['transaction', 'conflict']));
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
    assert.equal(await progress.innerText(), '已看完：2 / 16 课', 'old completed pilots');
    assert.deepEqual((await snapshot(page)).active, [], 'no highlight before first run');
    const hrefs = await page.locator('#navlist a').evaluateAll(links => links.map(a => a.getAttribute('href')));
    assert.deepEqual(hrefs.sort(), [...fixtures.keys()].map(id => '#' + id).sort(), 'existing lesson hash links');
    await checkOldBookmarks(page, fixtures);
    for (const id of pilots) {
      await checkResume(page, fixtures, id);
      assert.equal(await progress.innerText(), '已看完：2 / 16 课', `replaying completed #${id} counts only once`);
    }
    if (!options.pilots) await checkResume(page, fixtures, 'sale');
    const selected = options.pilots ? pilots.map(id => fixtures.get(id)) : [...fixtures.values()];
    let cases = 0;
    let steps = 0;
    for (const lesson of selected) {
      await openLesson(page, lesson);
      if (lesson.id === 'sale') await checkQuiz(page);
      if (!options.pilots) await checkDownloadLinks(page, downloads);
      assert.equal(await page.locator('#scenario option').count(), lesson.cases.length, `${lesson.id}: number of cases`);
      for (const [index, item] of lesson.cases.entries()) {
        const result = await copyAndRun(page, sandbox, lesson, index, item);
        if (mobile) await page.locator('#prev').evaluate(button => button.scrollIntoView({ block: 'start' }));
        const run = await page.evaluate(walkCase, { lesson: lesson.id, index, label: item.label, frames: item.frames,
           mobile });
        checkOutcome(lesson.id, index, run.state);
        if (pilots.includes(lesson.id)) {
          checkPilotResult(lesson.id, index, result, run);
          if (mobile) {
            const toggle = page.locator('#sourceWrap > summary');
            await toggle.click();
            await page.waitForFunction(() => {
              const panel = document.querySelector('#source'), line = panel.querySelector('[aria-current="step"]');
              const top = panel.getBoundingClientRect().top + panel.clientTop;
              const rect = line.getBoundingClientRect();
              return rect.height > 0 && rect.top >= top - 1 && rect.bottom <= top + panel.clientHeight + 1;
            });
            await toggle.click();
          }
          if (options.screenshots && index === lesson.cases.length - 1) {
            if (!mobile) await capture(page, options.screenshots, lesson.id === 'transaction' ? 'transaction-rollback.png' : 'http-409.png');
            else if (lesson.id === 'transaction') {
              await stepClick(page, 'prev');
              await stepClick(page, 'prev');
              await capture(page, options.screenshots, 'mobile-step.png');
            }
          }
        }
        cases++;
        steps += item.frames.length;
      }
      assert.deepEqual(errors, [], 'browser errors');
    }
    assert.equal(cases, options.pilots ? 5 : 36);
    const complete = `已看完：${selected.length} / 16 课`;
    assert.equal(await progress.innerText(), complete);
    await page.reload();
    assert.equal(await progress.innerText(), complete, 'completion persists');
    if (!options.pilots) assert.deepEqual([...downloads].map(url => decodeURIComponent(new URL(url).pathname.split('/').pop())).sort(),
      [...downloadNames].sort(), 'all four downloads');
    assert.deepEqual(errors, [], 'browser errors');
    console.log(`PASS ${width}px: ${selected.length} lessons, ${cases} clipboard executions, ${steps} steps; migration, history and resume${options.pilots ? '' : ', quiz and four downloads'}`);
  } finally { await sandbox.close(); await context.close(); }
}

async function main() {
  const { values: options, positionals } = parseArgs({ allowPositionals: true, options: {
    pilots: { type: 'boolean', default: false }, screenshots: { type: 'string' }
  } });
  const arg = positionals[0] || process.env.BASE_URL;
  if (!arg || positionals.length > 1) throw new Error('Usage: node learn-from-zero/check-browser.cjs [--pilots] [--screenshots <dir>] <http(s)://host/path/learn-from-zero/>');
  if (options.screenshots) fs.mkdirSync(options.screenshots, { recursive: true });
  const base = new URL(arg);
  assert.ok(/^https?:$/.test(base.protocol), 'expected HTTP(S) URL');
  const fixtures = lessonFixtures(options.pilots);
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ timeout: 20000 });
  const deadline = setTimeout(() => {
    console.error('Browser acceptance exceeded 240 seconds');
    process.exitCode = 1;
    void browser.close();
  }, 240000);
  try {
    for (const width of [1280, 390]) {
      try { await checkViewport(browser, base, width, fixtures, options); }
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
