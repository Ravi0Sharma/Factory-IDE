'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const engine = require('../lib/factory-run');
const { inventory, fingerprint, assess } = require('../lib/factory');
const { defaultConfig } = require('../lib/factory-config');

async function fixture(t, { test = 'node test.js', mode = 'Factory', file = 'renderer/style.css', done = [{ check: 'unit' }] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-run-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  fs.mkdirSync(project);
  const pkg = path.join(project, 'package.json');
  fs.writeFileSync(pkg, JSON.stringify({ scripts: { test, smoke: 'node -v' } }));
  const script = path.join(project, 'test.js');
  fs.writeFileSync(script, "console.log('ran test');");
  const config = { ...defaultConfig(project), mode };
  const contract = { goal: 'Switch theme', scope: ['**'], protected: [], done_when: done };
  const run = engine.createRun(contract, config);
  const evidence = { version: (await inventory(project)).version, fingerprint: await fingerprint(project, config) };
  const options = { approved: true, approvedFingerprint: evidence.fingerprint, logDir: path.join(root, 'logs') };
  const finish = (ok = true, tokens = 1) => engine.finishBuild(run, {
    ok, tokens, assessment: assess(config, [file], { contract }), changes: [file], ...evidence,
  });
  const start = () => engine.beginBuild(run, config, options);
  const verify = (extra) => engine.verify(project, run, config, { ...options, ...extra });
  return { run, project, script, pkg, config, contract, evidence, start, finish, verify };
}

test('Verify executes a trusted script in a separate copy and records versioned evidence', async t => {
  const { run, project, start, finish, verify, evidence } = await fixture(t, {
    test: 'node -e "require(\'fs\').writeFileSync(\'report\', \'ok\')"',
  });
  start();
  assert.equal(finish().next, 'verify');
  assert.equal((await verify()).ready, true);
  assert.equal(fs.existsSync(path.join(project, 'report')), false);
  const [result] = run.results;
  assert.equal(result.status, 'passed');
  assert.equal(result.exitCode, 0);
  assert.equal(result.version, evidence.version);
  assert.ok(result.durationMs >= 0);
  assert.ok(fs.existsSync(result.logPath));
  assert.equal(engine.readyGate(run, { ...evidence, version: 'changed' }).ready, false);
  assert.equal(engine.readyGate(run, { ...evidence, fingerprint: 'changed' }).ready, false);
  assert.equal(engine.readyGate(null, evidence).ready, false);
  start();
  assert.equal(finish(false).ready, false);
  assert.equal(run.results.length, 0);
});

test('Assisted preserves transitions, independent Review and High human approval', async t => {
  const { run, config, evidence, start, finish, verify } = await fixture(t, { mode: 'Assisted', file: 'preload.js' });
  assert.throws(() => engine.beginBuild(run, config), /Confirm/);
  start();
  assert.equal(finish().next, 'risk');
  await assert.rejects(verify(), /risk/);
  engine.acceptRisk(run);
  await assert.rejects(verify({ approved: false }), /Confirm/);
  assert.equal((await verify()).next, 'review');
  assert.deepEqual(run.results.map(r => r.id), ['unit', 'smoke']);
  assert.throws(() => engine.approve(run, evidence), /review/);
  assert.equal(engine.review(run, { ...evidence, approved: true, ok: true }).next, 'human');
  run.mode = 'Factory';
  assert.equal(engine.readyGate(run, evidence).ready, false);
  assert.throws(() => engine.approve(run, { ...evidence, version: 'stale' }), /changed/);
  assert.equal(engine.approve(run, evidence).ready, true);
  assert.equal(engine.readyGate(run, { ...evidence, version: 'stale' }).ready, false);
});

test('green tests cannot satisfy a separate human criterion', async t => {
  const { run, evidence, start, finish, verify } = await fixture(t, { done: ['Inspect the theme after restart'] });
  start();
  finish();
  assert.equal((await verify()).next, 'human');
  assert.equal(engine.approve(run, evidence).ready, true);
});

test('changed npm scripts, Plan and incomplete builds block command execution', async t => {
  const { run, config, pkg, start, finish, verify } = await fixture(t);
  assert.throws(() => engine.beginBuild(run, config, { plan: true }), /Plan/);
  assert.throws(() => engine.beginBuild(run, config, { unattended: true }), /Unattended/);
  start();
  finish(false);
  await assert.rejects(verify(), /Build/);
  start();
  finish();
  await assert.rejects(verify({ plan: true }), /Plan/);
  await assert.rejects(verify({ approvedFingerprint: 'stale' }), /changed/);
  fs.writeFileSync(pkg, JSON.stringify({ scripts: { test: 'node -v' } }));
  assert.match((await verify()).reason, /changed/);
  assert.equal(run.results[0].status, 'environment');
  assert.equal(run.results[0].exitCode, null);
});

test('repeat failure stops repairs across sessions and strips secrets from feedback', async t => {
  const { run, start, finish, verify } = await fixture(t, { test: 'echo token=private && exit 1' });
  start();
  finish();
  assert.equal((await verify()).next, 'build');
  assert.equal(run.results[0].status, 'failed');
  assert.doesNotMatch(run.feedback, /private/);
  Object.assign(run, JSON.parse(JSON.stringify(run)));
  start();
  assert.equal(run.attempts, 1);
  finish();
  assert.match((await verify()).reason, /Repeated failure/);
  assert.throws(start, /Repeated failure/);
  assert.equal(run.tokens, 2);
});

test('missing script, cancellation and timeout are not repairable test failures', async t => {
  for (const [test, status] of [[null, 'missing'], ['node -v', 'aborted'], ['node -e "setTimeout(()=>{},5000)"', 'timeout']]) {
    const { run, config, project, start, finish, verify } = await fixture(t, { test });
    config.timeoutSeconds = 1;
    const approvedFingerprint = await fingerprint(project, config);
    start();
    finish();
    run.fingerprint = approvedFingerprint;
    const signal = status === 'aborted' ? AbortSignal.abort() : null;
    const result = await verify({ signal, approvedFingerprint });
    assert.equal(result.ready, false);
    assert.equal(run.repairFrom, null);
    assert.equal(run.results[0].status, status);
  }
});

test('task budgets and repair history survive contract updates', async t => {
  const { run, config, contract, start, finish } = await fixture(t);
  start();
  finish(true, 60000);
  const time = run.startedAt;
  engine.renewContract(run, contract, config);
  assert.equal(run.tokens, 60000);
  assert.equal(run.startedAt, time);
  assert.throws(start, /token budget/);
  run.tokens = 0;
  run.startedAt -= 31 * 60000;
  assert.throws(start, /time budget/);
});

test('the queue only starts approved unblocked tasks under an active Autonomous budget', () => {
  const q = { mode: 'Autonomous', active: true, startedAt: Date.now(), tokens: 0, maxTokens: 10, maxMinutes: 2 };
  const tasks = [{ id: 1 }, { id: 2, approved: true, blockedBy: ['other'] }, { id: 3, approved: true }];
  assert.equal(engine.nextTask(q, tasks).id, 3);
  for (const state of [{ mode: 'Factory' }, { paused: true }, { plan: true }, { tokens: 10 }, { environmentError: true }]) {
    assert.equal(engine.nextTask({ ...q, ...state }, tasks), null);
  }
});

test('independent review repairs return to Verify and stop after three attempts even for different failures', async t => {
  const { run, evidence, start, finish, verify } = await fixture(t, { file: 'lib/chat.js' });
  for (let attempt = 0; attempt <= 3; attempt++) {
    start();
    assert.equal(run.attempts, attempt);
    assert.equal(finish().next, 'verify');
    assert.equal((await verify()).next, 'review');
    const gate = engine.review(run, { ...evidence, ok: false, feedback: 'Distinct finding ' + attempt });
    assert.equal(gate.next, attempt === 3 ? 'paused' : 'build');
  }
  assert.throws(start, /Repair budget/);
  assert.equal(run.errors.length, 4);
});

test('Verify refuses to follow links outside the project', { skip: process.platform === 'win32' }, async t => {
  const { run, project, start, finish, verify } = await fixture(t);
  fs.symlinkSync('..', path.join(project, 'out'));
  start();
  finish();
  run.version = (await inventory(project)).version;
  const report = await verify();
  assert.equal(report.ready, false);
  assert.match(report.reason, /Unsafe verification link/);
});

test('missing evidence, a protected file or a failed verification never allows Ready', async t => {
  const { run, evidence, start, finish } = await fixture(t);
  start();
  finish();
  run.results.push({ ...evidence, id: 'unit', status: 'passed', exitCode: 1 });
  assert.equal(engine.readyGate(run, evidence).ready, false);
  run.results[0].exitCode = 0;
  run.assessment.violations = ['protected.js'];
  assert.match(engine.readyGate(run, evidence).reason, /protected.js/);
  run.assessment.violations = [];
  run.contract.done_when.push({ check: 'missing' });
  assert.equal(engine.readyGate(run, evidence).ready, false);
});
