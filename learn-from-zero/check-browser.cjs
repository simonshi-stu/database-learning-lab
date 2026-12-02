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
  for (const filename of ['routes.js', 'foundations.js', 'lessons.js', 'prerequisites.js', 'systems.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, filename), 'utf8'), ctx, { filename });
  }
  const routes = vm.runInContext('({...routes, ...foundations, ...prerequisites, ...systems})', ctx);
  const lessons = vm.runInContext('[...lessons, ...prerequisiteLessons, ...systemLessons]', ctx);
  // Lesson text is the oracle for the quiz, interview and digest tabs.
  const metas = new Map(lessons.map(({ quizzes, interviews, deep, ...lesson }) => {
    assert.equal(quizzes.length, 3, `${lesson.id}: three comprehension checks`);
    for (const quiz of quizzes) {
      assert.equal(quiz.options.length, 3, `${lesson.id}: three options`);
      assert.ok(quiz.options.some(([, right]) => right) && quiz.options.some(([, right]) => !right), `${lesson.id}: mixed options`);
    }
    assert.equal(interviews.length, 3, `${lesson.id}: three interview questions`);
    assert.ok(interviews.some(item => item.followUp), `${lesson.id}: a follow-up question`);
    // Either a real-project comparison or extended reading; the digest tab label tells which.
    assert.ok(deep.lead && deep.label, `${lesson.id}: digest lead and label`);
    if (deep.compare) {
      assert.ok(deep.pitfalls.length >= 3 && deep.snippet?.code && deep.label === '原项目对照', `${lesson.id}: project digest`);
      assert.equal(deep.extras, undefined, `${lesson.id}: no extras beside a project digest`);
      assert.ok(deep.compare.every(row => row.length === 3 && row.every(cell => cell.trim())), `${lesson.id}: three non-empty columns`);
    } else {
      assert.ok(deep.extras.length >= 3 && deep.label === '延伸阅读' && !deep.snippet && !deep.pitfalls, `${lesson.id}: reading digest`);
      assert.ok(deep.extras.every(([title, text]) => title && text), `${lesson.id}: titled extras`);
    }
    return [lesson.id, structuredClone({ quizzes, interviews, deep })];
  }));
  const fixtures = new Map();
  for (const { id, title } of lessons) {
    if (pilotsOnly && !pilots.includes(id)) {
      fixtures.set(id, { id, title, ...metas.get(id) });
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
    fixtures.set(id, { id, title, cases, ...metas.get(id) });
  }
  assert.equal(fixtures.size, 26);
  if (!pilotsOnly) assert.equal([...fixtures.values()].reduce((total, lesson) => total + lesson.cases.length, 0), 62);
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

async function openTab(page, name) {
  await page.locator(`.tabs [data-tab="${name}"]`).click();
  assert.equal(await page.locator(`.tabs [data-tab="${name}"]`).getAttribute('aria-selected'), 'true', `${name} tab selected`);
  assert.ok(await page.locator(`#panel-${name}`).isVisible(), `${name} panel visible`);
}

async function backToRun(page) {
  await openTab(page, 'run');
}

// Runs in the page: click option rows, then 核对选择.
function playQuiz({ q, picks }) {
  const card = document.querySelectorAll('#quizzes .quiz')[q];
  const rows = [...card.querySelectorAll('.option')];
  picks.forEach((pick, i) => { if (pick !== rows[i].querySelector('input').checked) rows[i].click(); });
  card.querySelector('.quiz-actions button').click();
  return {
    verdict: card.querySelector('.verdict').textContent,
    rows: rows.map((row, i) => ({ cls: row.className, why: row.querySelector('.why')?.textContent ?? null, picked: row.querySelector('input').checked }))
  };
}

async function checkQuizzes(page, lesson) {
  assert.equal(await page.locator('[data-tab="quiz"] .count').innerText(), String(lesson.quizzes.length), `${lesson.id}: quiz tab badge`);
  await openTab(page, 'quiz');
  const cards = page.locator('#quizzes .quiz');
  assert.equal(await cards.count(), lesson.quizzes.length, `${lesson.id}: quiz cards`);
  for (const [q, quiz] of lesson.quizzes.entries()) {
    assert.equal((await cards.nth(q).locator('h3').innerText()).trim(), quiz.prompt, `${lesson.id}: quiz ${q} prompt`);
    const texts = await cards.nth(q).locator('.option .text').allInnerTexts();
    assert.deepEqual(texts, quiz.options.map(([label]) => label), `${lesson.id}: quiz ${q} options`);
    const labels = await cards.nth(q).locator('.option .key').allInnerTexts();
    assert.deepEqual(labels, ['A', 'B', 'C'].slice(0, quiz.options.length), `${lesson.id}: option keys`);
    // Pick every wrong statement and skip the right ones: nothing matches.
    const wrongOnly = quiz.options.map(([, right]) => !right);
    const miss = await page.evaluate(playQuiz, { q, picks: wrongOnly });
    const expectedMisses = quiz.options.filter((_, i) => wrongOnly[i] !== quiz.options[i][1]).length;
    assert.equal(miss.verdict, `还有 ${expectedMisses} 处不对`, `${lesson.id}: quiz ${q} wrong verdict`);
    assert.ok(miss.rows.every(row => row.why && row.why.length > 4), `${lesson.id}: quiz ${q} explains every option`);
    assert.ok(miss.rows.some(row => /\bis-missed\b/.test(row.cls)) && miss.rows.some(row => /\bis-wrong\b/.test(row.cls)), `${lesson.id}: missed and wrong marked`);
    // Flip to exactly the right set without re-opening the card.
    const rightOnly = quiz.options.map(([, right]) => right);
    const hit = await page.evaluate(playQuiz, { q, picks: rightOnly });
    assert.equal(hit.verdict, '全部正确 ✓', `${lesson.id}: quiz ${q} right verdict`);
    assert.ok(hit.rows.every((row, i) => row.picked === rightOnly[i] && row.cls.includes('is-right') === rightOnly[i] && row.cls.includes('muted') === !rightOnly[i]), `${lesson.id}: quiz ${q} row states`);
    // Changing an answer after checking must reset the verdict and explanations.
    await page.evaluate(q => document.querySelectorAll('#quizzes .quiz')[q].querySelector('.option').click(), q);
    const cleared = await cards.nth(q).evaluate(card => ({ verdict: card.querySelector('.verdict').textContent, whys: card.querySelectorAll('.why').length, checked: card.classList.contains('checked') }));
    assert.deepEqual(cleared, { verdict: '', whys: 0, checked: false }, `${lesson.id}: quiz ${q} reset on change`);
  }
  await backToRun(page);
}

async function checkInterviews(page, lesson) {
  assert.equal(await page.locator('[data-tab="ask"] .count').innerText(), String(lesson.interviews.length), `${lesson.id}: interview tab badge`);
  await openTab(page, 'ask');
  const cards = page.locator('#interviews .iv');
  assert.equal(await cards.count(), lesson.interviews.length, `${lesson.id}: interview cards`);
  for (const [i, item] of lesson.interviews.entries()) {
    const card = cards.nth(i);
    assert.equal((await card.locator('.iv-q').first().locator('h3').innerText()).trim(), item.ask, `${lesson.id}: interview ${i} question`);
    const toggle = card.locator('.iv-toggle');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false', `${lesson.id}: answer hidden first`);
    assert.equal(await card.locator('.iv-answer p').first().innerText(), item.answer, `${lesson.id}: interview ${i} answer`);
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert.match(await toggle.innerText(), /收起参考回答/);
    assert.ok(await card.locator('.iv-answer').first().isVisible(), `${lesson.id}: interview ${i} revealed`);
    assert.equal(await card.locator('.iv-follow').count(), item.followUp ? 1 : 0, `${lesson.id}: follow-up presence`);
    if (item.followUp) {
      assert.equal((await card.locator('.iv-follow h3').innerText()).trim(), item.followUp.ask);
      assert.equal(await card.locator('.iv-follow > p').innerText(), item.followUp.answer);
    }
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  }
  await backToRun(page);
}

const downloadNames = ['真实项目实验.py', '编程练习.py', 'hotel_source_lab.py', 'sales_source_lab.py'];

async function checkDigest(page, labPage, base, lesson) {
  const deep = lesson.deep;
  assert.equal(await page.locator('[data-tab="deep"] .count').count(), 0, `${lesson.id}: digest tab has no count badge`);
  await openTab(page, 'deep');
  const digest = page.locator('#digest');
  assert.equal((await page.locator('[data-tab="deep"]').innerText()).trim(), deep.label || '对照与延伸', `${lesson.id}: digest tab label`);
  assert.equal(await digest.locator(':scope > .section-note').textContent(), deep.lead, `${lesson.id}: digest lead`);
  const rows = await digest.locator('.compare tbody tr').evaluateAll(trs => trs.map(tr => [...tr.children].map(td => td.textContent.trim())));
  if (deep.compare) {
    const head = await digest.locator('.compare thead th').allInnerTexts();
    assert.deepEqual(head, deep.compareHead || ['看哪里', '教学模型', '真实系统'], `${lesson.id}: compare head`);
    assert.deepEqual(rows, deep.compare, `${lesson.id}: comparison table`);
  } else assert.deepEqual(rows, [], `${lesson.id}: no fabricated comparison table`);
  if (deep.snippet) {
    assert.ok(deep.compare, `${lesson.id}: snippet beside a comparison`);
    assert.equal(await digest.locator('.codewindow').count(), 1, `${lesson.id}: code window`);
    assert.equal(await digest.locator('.codewindow-bar code').innerText(), deep.snippet.file, `${lesson.id}: snippet file name`);
    assert.equal(await digest.locator('.codewindow pre').evaluate(pre => pre.textContent), deep.snippet.code, `${lesson.id}: real code text`);
    assert.ok(await digest.locator('.codewindow pre .tok-keyword, .codewindow pre .tok-string, .codewindow pre .tok-comment').count() > 0, `${lesson.id}: Python highlighting`);
    if (deep.snippet.href) {
      // Quoted from a real repository at a full commit, in the file the window names.
      assert.equal(await digest.locator('.codewindow-bar a').getAttribute('href'), deep.snippet.href, `${lesson.id}: pinned source link`);
      const [, repo, commit, file] = deep.snippet.href.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([0-9a-f]{40})\/([^#]+)(?:#L\d+(?:-L\d+)?)?$/);
      assert.ok(deep.snippet.file.startsWith(file + ' · '), `${lesson.id}: link points at the quoted file ${file}`);
      assert.equal(await digest.locator('details.source-refs').count(), 1, `${lesson.id}: source references`);
      const refs = await digest.locator('details.source-refs a').evaluateAll(links => links.map(a => a.href));
      assert.ok(refs.length >= 2 && refs.every(href => href.startsWith(`https://github.com/${repo}/blob/${commit}/`) && /#L\d+/.test(href)), `${lesson.id}: references pinned to one commit with line anchors`);
      assert.equal(await digest.locator('details.source-refs li').count(), refs.length, `${lesson.id}: one reference per line`);
    } else {
      // Code from the teaching lab, not from the projects: no pretend source link.
      assert.equal(await digest.locator('.codewindow-bar a, details.source-refs').count(), 0, `${lesson.id}: no source link for lab code`);
    }
  } else {
    assert.equal(await digest.locator('.codewindow').count(), 0, `${lesson.id}: no fake project code`);
    // Reading lessons may still list where the project does this, always at a pinned commit.
    const refs = await digest.locator('details.source-refs a').evaluateAll(links => links.map(a => a.href));
    assert.ok(refs.every(href => /^https:\/\/github\.com\/simonshi-stu\/[^/]+\/blob\/[0-9a-f]{40}\/[^#]+#L\d+/.test(href)), `${lesson.id}: pinned references`);
  }
  assert.equal(await digest.locator('.pitfalls li').count(), deep.pitfalls?.length || 0, `${lesson.id}: pitfalls`);
  assert.equal(await digest.locator('.extras li').count(), deep.extras?.length || 0, `${lesson.id}: extras`);
  assert.equal(await digest.locator('.codewindow-note').count(), deep.snippet?.note ? 1 : 0, `${lesson.id}: snippet note`);
  // Every lab card must open that exact case in the lab page and offer a way back to this lesson.
  const labs = await digest.locator('.links a:not([download])').evaluateAll(links => links.map(a => ({ href: a.getAttribute('href'), label: a.getAttribute('aria-label') })));
  const targets = [...new Set([...(deep.labs || [])])];
  for (const { href, label } of labs) {
    const url = new URL(href, base);
    const target = url.hash.slice(1);
    assert.equal(url.pathname, new URL('lab.html', base).pathname, `${lesson.id}: lab link ${href}`);
    assert.equal(url.searchParams.get('from'), lesson.id, `${lesson.id}: lab return path`);
    assert.match(label, /^打开实验：\S/);
    if (targets.includes(target)) targets.splice(targets.indexOf(target), 1);
    await labPage.goto(url.href);
    await labPage.waitForFunction(() => document.querySelector('#case')?.options.length > 0);
    assert.equal(await labPage.locator('#case').inputValue(), target, `${lesson.id}: lab case ${target} exists`);
    assert.ok((await labPage.locator('#back').getAttribute('href')).endsWith('index.html#' + lesson.id), `${lesson.id}: back link`);
    assert.ok(await labPage.locator('#labTitle').innerText(), `${lesson.id}: lab title`);
  }
  assert.deepEqual(targets, [], `${lesson.id}: deep.labs without a card`);
  await backToRun(page);
  // The run-tab shortcut follows the selected scenario; it always points at one of the cards.
  const shortcut = page.locator('#onlineLab a');
  if (await shortcut.count()) {
    assert.ok(await shortcut.isVisible(), `${lesson.id}: run-tab lab shortcut visible`);
    assert.equal((await shortcut.innerText()).trim(), '在浏览器里看真实结果 →');
    const href = await shortcut.getAttribute('href');
    assert.ok(labs.some(card => card.href === href), `${lesson.id}: shortcut ${href} is not among ${labs.map(card => card.href)}`);
    assert.match(await page.locator('#onlineLab').innerText(), /不想装环境？/);
  } else {
    assert.ok(await page.locator('#onlineLab').isHidden(), `${lesson.id}: no empty lab note`);
  }
}

// Mirrors player.js downloadLinks(): which starter files each lesson offers.
function downloadsFor(id) {
  const sale = ['sale', 'conflict', 'created', 'ok'].includes(id), hotel = ['dates', 'rooms', 'nights'].includes(id);
  const out = [];
  if (sale || hotel) out.push(sale ? 'sales_source_lab.py' : 'hotel_source_lab.py');
  else if (['transaction', 'outbox'].includes(id)) out.push('真实项目实验.py');
  if (['array', 'twosum', 'binary', 'rooms', 'sale'].includes(id)) out.push('编程练习.py');
  return out;
}

async function checkDownloadLinks(page, lesson, downloads) {
  await openTab(page, 'deep');
  const links = page.locator('#digest .links a[download]');
  const expected = downloadsFor(lesson.id);
  assert.equal(await links.count(), expected.length, `${lesson.id}: download links`);
  assert.equal(await page.locator('a[download]').count(), expected.length, `${lesson.id}: downloads only in the digest`);
  for (const [i, link] of (await links.all()).entries()) {
    const url = await link.evaluate(a => a.href);
    const name = decodeURIComponent(new URL(url).pathname.split('/').pop());
    assert.ok(downloadNames.includes(name), `unexpected download ${url}`);
    assert.equal(name, expected[i], `${lesson.id}: download order`);
    assert.equal(await link.getAttribute('download'), ['真实项目实验.py', '编程练习.py'].includes(name) ? ({ '真实项目实验.py': 'project_lab.py', '编程练习.py': 'practice.py' })[name] : name, `${lesson.id}: download attribute`);
    if (downloads.has(url)) continue;
    downloads.add(url);
    const [file] = await Promise.all([page.waitForEvent('download'), link.click()]);
    assert.equal(file.url(), url);
    assert.match(file.suggestedFilename(), /\.py$/);
    const downloaded = await file.path();
    assert.ok(downloaded, `download failed: ${name}`);
    const text = filename => fs.readFileSync(filename, 'utf8').replace(/\r\n/g, '\n');
    assert.equal(text(downloaded), text(path.join(__dirname, name)), `downloaded ${name} content`);
  }
  await backToRun(page);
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
  // Frame the controls, code and ledger within the original viewport; desktop scrolls inside #app.
  await page.locator('#scenario').evaluate(select => {
    const top = Math.max(document.querySelector('#title').getBoundingClientRect().top - 12,
      select.getBoundingClientRect().top - (innerWidth === 390 ? 60 : 190));
    const app = document.getElementById('app');
    if (getComputedStyle(app).overflowY === 'auto') app.scrollTop += top; else window.scrollBy(0, top);
  });
  await page.screenshot({ path: path.join(dir, name), animations: 'disabled' });
}

async function checkViewport(browser, base, width, fixtures, options) {
  const mobile = width === 390;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, colorScheme: options.dark ? 'dark' : 'light' });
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
    const labPage = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(15000);
    labPage.setDefaultTimeout(5000);
    const errors = [];
    const downloads = new Set();
    for (const target of [page, labPage]) {
      target.on('pageerror', error => errors.push(error.message));
      target.on('response', response => {
        if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`);
      });
      target.on('requestfailed', request => {
        const message = request.failure()?.errorText;
        // Chromium can cancel a navigation when it hands the response to its download manager.
        if (message !== 'net::ERR_ABORTED' || !downloads.has(request.url())) errors.push(`${message} ${request.url()}`);
      });
    }
    await page.goto(new URL('#transaction', base).href);
    // Theme follows the system until the student picks one; the choice is remembered.
    const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme + ' / ' + getComputedStyle(document.documentElement).backgroundColor);
    assert.equal(await scheme(), options.dark ? 'dark / rgb(26, 26, 26)' : 'light / rgb(255, 255, 255)', `${width}px: initial theme`);
    await page.locator('[data-theme-toggle]').click();
    assert.equal(await scheme(), options.dark ? 'light / rgb(255, 255, 255)' : 'dark / rgb(26, 26, 26)', `${width}px: toggled theme`);
    await page.reload();
    assert.equal(await page.locator('[data-theme-toggle]').getAttribute('aria-pressed'), String(!options.dark), `${width}px: theme persists after reload`);
    await page.locator('[data-theme-toggle]').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('learn01-theme')), options.dark ? 'dark' : 'light', `${width}px: stored theme`);
    const progress = page.locator('#progress');
    assert.equal(await progress.innerText(), '已看完：2 / 26 课', 'old completed pilots');
    // With more lessons than fit, the directory scrolls inside its own box instead of painting over the progress line.
    const measureSidebar = () => page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const aside = document.querySelector('aside');
      return { header: box('header').height, navBottom: box('nav').bottom, progressTop: box('#progress').top,
        pageScroll: document.documentElement.scrollHeight - innerHeight, asideScroll: aside.scrollHeight - aside.clientHeight };
    });
    const checkSidebar = async (state, width) => {
      const sidebar = await measureSidebar();
      assert.ok(sidebar.navBottom <= sidebar.progressTop + 1, `${width}px ${state}: directory overlaps the progress line by ${sidebar.navBottom - sidebar.progressTop}px`);
      return sidebar;
    };
    const setDirectory = open => page.locator('#directory').evaluate((d, value) => { d.open = value; }, open);
    await setDirectory(false);
    await checkSidebar('collapsed', width);
    await setDirectory(true);
    let sidebar = await checkSidebar('open', width);
    if (width > 800) {
      assert.equal(sidebar.header, 48, `${width}px: navbar keeps its height`);
      assert.equal(sidebar.pageScroll, 0, `${width}px: sidebar does not push the page`);
      assert.equal(sidebar.asideScroll, 0, `${width}px: sidebar fits without scrolling`);
    }
    await page.locator('#directory summary').click();
    assert.equal(await page.locator('#directory').evaluate(d => d.open), false, `${width}px: summary collapses the directory`);
    await checkSidebar('collapsed by click', width);
    await page.locator('#directory summary').click();
    assert.equal(await page.locator('#directory').evaluate(d => d.open), true, `${width}px: summary reopens the directory`);
    if (mobile) await setDirectory(false);
    assert.deepEqual((await snapshot(page)).active, [], 'no highlight before first run');
    const hrefs = await page.locator('#navlist a').evaluateAll(links => links.map(a => a.getAttribute('href')));
    assert.deepEqual(hrefs.sort(), [...fixtures.keys()].map(id => '#' + id).sort(), 'existing lesson hash links');
    await checkOldBookmarks(page, fixtures);
    for (const id of pilots) {
      await checkResume(page, fixtures, id);
      assert.equal(await progress.innerText(), '已看完：2 / 26 课', `replaying completed #${id} counts only once`);
    }
    if (!options.pilots) await checkResume(page, fixtures, 'sale');
    const selected = options.pilots ? pilots.map(id => fixtures.get(id)) : [...fixtures.values()];
    let cases = 0;
    let steps = 0;
    for (const lesson of selected) {
      await openLesson(page, lesson);
      assert.equal(await page.locator('.tabs [data-tab]').count(), 4, `${lesson.id}: four tabs`);
      assert.equal(await page.locator('.tabs [aria-selected="true"]').getAttribute('data-tab'), 'run', `${lesson.id}: run tab first`);
      await checkQuizzes(page, lesson);
      await checkInterviews(page, lesson);
      await checkDigest(page, labPage, base, lesson);
      await checkDownloadLinks(page, lesson, downloads);
      assert.equal(await page.locator('.tabs [aria-selected="true"]').getAttribute('data-tab'), 'run', `${lesson.id}: back on run tab`);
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
    assert.equal(cases, options.pilots ? 5 : 62);
    const complete = `已看完：${selected.length} / ${fixtures.size} 课`;
    assert.equal(await progress.innerText(), complete);
    await page.reload();
    assert.equal(await progress.innerText(), complete, 'completion persists');
    assert.deepEqual([...downloads].map(url => decodeURIComponent(new URL(url).pathname.split('/').pop())).sort(),
      (options.pilots ? ['sales_source_lab.py', '真实项目实验.py'] : downloadNames).sort(), 'expected downloads');
    assert.deepEqual(errors, [], 'browser errors');
    console.log(`PASS ${width}px ${options.dark ? 'dark' : 'light'}: ${selected.length} lessons, ${cases} clipboard executions, ${steps} steps; theme toggle, tabs, ${selected.reduce((n, l) => n + l.quizzes.length + l.interviews.length, 0)} quizzes and interview cards, ${downloads.size} downloads, migration, history and resume`);
  } finally { await sandbox.close(); await context.close(); }
}

async function main() {
  const { values: options, positionals } = parseArgs({ allowPositionals: true, options: {
    pilots: { type: 'boolean', default: false }, screenshots: { type: 'string' }, dark: { type: 'boolean', default: false }
  } });
  const arg = positionals[0] || process.env.BASE_URL;
  if (!arg || positionals.length > 1) throw new Error('Usage: node learn-from-zero/check-browser.cjs [--pilots] [--dark] [--screenshots <dir>] <http(s)://host/path/learn-from-zero/>');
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
