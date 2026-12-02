// node learn-from-zero/check-paths.cjs [--pilots] (Node 18+, no packages)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const inspector = require('node:inspector');
const path = require('node:path');
const { promisify } = require('node:util');
const vm = require('node:vm');

const pilotIds = ['transaction', 'conflict'];
const allIds = [...pilotIds, 'sale', 'dates', 'rooms', 'nights', 'outbox', 'ok',
  'created', 'tcp', 'udp', 'handshake', 'window', 'https', 'index', 'tree', 'list', 'stack', 'hash',
  'array', 'twosum', 'binary', 'process', 'lock', 'paging', 'deadlock'];

function checkListing(fn, listing) {
  const source = fn.toString();
  const lines = source.split(/\r?\n/).filter(line => !line.trimStart().startsWith('record('));
  const visible = listing(fn);
  const comment = '// Inserted by the line-number regression test.';
  const shifted = listing(`${comment}\n${source}`);
  assert.equal(visible.length, lines.length, `${fn.name}: hidden/visible lines`);
  assert.equal(shifted.length, lines.length + 1, `${fn.name}: comment must move the listing`);
  assert.equal(shifted[0].text, comment);

  const tags = new Map();
  lines.forEach((line, index) => {
    const marker = /\s*\/\/ @(\w+)\s*$/.exec(line);
    for (const row of [visible[index], shifted[index + 1]]) {
      assert.equal(row.tag ?? null, marker?.[1] ?? null, `${fn.name}:${index + 1}: wrong tag`);
      assert.equal(row.text.trimEnd(), line.slice(0, marker?.index).trimEnd(),
        `${fn.name}:${index + 1}: wrong statement`);
    }
    if (marker) {
      assert.ok(!tags.has(marker[1]), `${fn.name}: duplicate @${marker[1]}`);
      tags.set(marker[1], index);
    }
  });
  assert.ok(tags.size, `${fn.name}: no tagged lines`);
  return { lines, tags };
}

// Explicit business expectations prevent both the model and its narration
// from taking the same wrong branch and making the execution comparison pass.
function checkPilotBranches(id, args, frames, label) {
  if (id === 'transaction') {
    const [stock, pointsFail] = args;
    const expected = ['checkStock'];
    if (stock < 1) {
      expected.push('rollbackOnEmptyStock');
    } else {
      expected.push('deductStock', 'checkPointsFailure');
      if (pointsFail) expected.push('rollbackOnPointsFailure');
      else expected.push('addDraftPoints', 'commit', 'returnCommitted');
    }
    const branchTags = ['checkStock', 'rollbackOnEmptyStock', 'deductStock', 'checkPointsFailure',
      'rollbackOnPointsFailure', 'addDraftPoints', 'commit', 'returnCommitted'];
    assert.deepEqual(frames.filter(tag => branchTags.includes(tag)), expected, `${label}: incorrect stock/points path`);
  } else if (id === 'conflict') {
    const exits = frames.filter(tag => ['returnOriginalOrder', 'returnConflict'].includes(tag));
    assert.deepEqual(exits, [args[0] === 1 ? 'returnOriginalOrder' : 'returnConflict'],
      `${label}: incorrect same-key path`);
  }
}

async function main() {
  const options = process.argv.slice(2);
  assert.ok(!options.length || (options.length === 1 && options[0] === '--pilots'),
    'Usage: node learn-from-zero/check-paths.cjs [--pilots]');
  let frames = [];
  const context = vm.createContext({ structuredClone, record(tag) { frames.push(tag); } });
  for (const filename of ['routes.js', 'foundations.js', 'prerequisites.js', 'systems.js', 'reader.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, filename), 'utf8'), context, { filename });
  }
  const models = vm.runInContext('({...routes, ...foundations, ...prerequisites, ...systems})', context);
  const listing = vm.runInContext('listing', context);
  for (const id of options.length ? pilotIds : allIds) assert.ok(models[id], `missing lesson: ${id}`);
  const ids = options.length ? pilotIds : Object.keys(models);

  const session = new inspector.Session();
  session.connect();
  const post = promisify(session.post.bind(session));
  const breakpoints = new Map();
  let hits = [];
  session.on('Debugger.paused', ({ params }) => {
    for (const key of params.hitBreakpoints) hits.push(breakpoints.get(key));
    session.post('Debugger.resume');
  });
  let cases = 0, steps = 0;
  try {
    await post('Debugger.enable');
    for (const id of ids) {
      const { fn, inputs } = models[id];
      const { lines, tags } = checkListing(fn, listing);
      // No record function exists in this VM. V8 itself tells us which
      // statements ran in the learner's standalone code, in execution order.
      const url = `learner-path-${id}.js`;
      const standalone = vm.runInNewContext(`(${lines.join('\n')}\n)`, { structuredClone }, { filename: url });
      for (const [tag, lineNumber] of tags) {
        const { breakpointId, locations } = await post('Debugger.setBreakpointByUrl', { url, lineNumber });
        // V8 may slide a breakpoint off a blank or comment line. Reject that
        // location rather than counting the following statement as a hit.
        assert.equal(locations.length, 1, `${id}@${tag}: unresolved breakpoint`);
        assert.equal(locations[0].lineNumber, lineNumber, `${id}@${tag}: line has no executable statement`);
        breakpoints.set(breakpointId, tag);
      }
      assert.ok(inputs.length, `${id}: no inputs`);
      const observedTags = new Set();
      for (const { label, args } of inputs) {
        const name = `${id} / ${label}`;
        hits = [];
        frames = [];
        const standaloneResult = standalone(...structuredClone(args));
        const result = fn(...structuredClone(args));
        assert.deepEqual(structuredClone(result), structuredClone(standaloneResult), `${name}: result`);
        assert.ok(frames.length, `${name}: no frames`);
        assert.deepEqual(frames, hits, `${name}: recorded frames differ from executed statements`);
        checkPilotBranches(id, args, frames, name);
        for (const tag of frames) observedTags.add(tag);
        cases++;
        steps += frames.length;
      }
      if (pilotIds.includes(id)) {
        for (const tag of tags.keys()) assert.ok(observedTags.has(tag), `${id}@${tag}: no pilot input covers this step`);
      }
    }
  } finally {
    session.disconnect();
  }
  console.log(`${ids.length} lessons, ${cases} inputs, ${steps} frames: execution paths, pilot branches and shifted line numbers passed.`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
