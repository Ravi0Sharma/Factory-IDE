'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore } = require('../lib/store');
const { createFactory } = require('../lib/factory-service');
const { applyEdits } = require('../lib/factory-edits');

const proposal = edits => '```json\n' + JSON.stringify({ edits }) + '\n```';
async function fixture(t, { mode = 'Factory', name = 'renderer/style.css', linked = false, approve = true, test = 'node -v' } = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-integration-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const store = createStore(path.join(temp, 'profile'));
  const p = path.join(temp, 'project');
  fs.mkdirSync(path.join(p, 'renderer'), { recursive: true });
  const pkg = path.join(p, 'package.json');
  fs.writeFileSync(pkg, JSON.stringify({ scripts: { test, smoke: 'node -v' } }));
  fs.writeFileSync(path.join(p, name), 'old');
  fs.writeFileSync(path.join(p, 'user.txt'), 'existing local changes');
  store.addProject(p);
  const bead = { id: 'abc-1', column: 'triage', blockedBy: [] };
  const chat = store.createChat(p, { agent: 'codex', beadId: linked ? bead.id : null });
  const contract = { goal: 'change', scope: [name], protected: [], done_when: [{ check: 'unit' }] };
  const stages = [];
  const deps = {
    store, env: process.env, changed() {}, confirm: async () => approve,
    beads: {
      list: async () => [{ ...bead }], findBead: async () => bead,
      moveBead: async (_, id, from, to) => { assert.equal(id, bead.id); assert.equal(from, bead.column); bead.column = to; },
    },
    async send(p, id) {
      const current = store.getChat(p, id);
      const stage = current.stepId;
      stages.push(stage);
      const reply = stage === 'build' ? proposal([{ path: name, before: 'old', after: 'new' }]) :
        stage === 'review' ? '[[approved]]' : 'Small plan';
      current.messages.push({ role: 'assistant', text: reply });
      store.saveChat(p, current);
      return { ok: true };
    },
  };
  const service = createFactory(deps);
  const { config } = await service.get(p);
  config.mode = mode;
  const activate = () => service.configure(p, config, true);
  const action = (action, data) => service.action(p, chat.id, action, data);
  const inspect = () => service.inspect(p, chat.id);
  return { p, pkg, name, store, config, service, stages, contract, bead, chat, activate, action, inspect, deps };
}

test('Factory works without Git or Beads and invalidates Ready on later changes', async t => {
  const { p, config, service, stages, activate, action, contract, inspect, deps, chat } = await fixture(t);
  assert.equal(service.simulate(p, config, ['renderer/style.css']).risk, 'low');
  assert.equal(fs.existsSync(path.join(p, '.agentide')), false);
  assert.equal((await activate()).active, true);
  await action('contract', contract);
  assert.deepEqual(stages, ['plan', 'build']);
  const info = await inspect();
  assert.equal(info.decision.ready, true, JSON.stringify(info));
  assert.deepEqual(info.run.changes, ['renderer/style.css']);
  assert.equal(info.run.results[0].status, 'passed');
  assert.ok((await createFactory(deps).inspect(p, chat.id)).decision.ready);
  fs.appendFileSync(path.join(p, 'user.txt'), ' changed');
  assert.equal((await inspect()).decision.ready, false);
});

test('Assisted High requires every transition and sign-off on the exact reviewed version', async t => {
  const { action, activate, stages, contract, inspect, p, service, bead } =
    await fixture(t, { mode: 'Assisted', name: 'preload.js', linked: true });
  await activate();
  await action('contract', contract);
  assert.deepEqual(stages, []);
  for (const stage of ['plan', 'build', 'risk', 'verify', 'review']) {
    assert.equal((await inspect()).next, stage);
    await action(stage);
  }
  assert.deepEqual(stages, ['plan', 'build', 'review']);
  assert.equal(bead.column, 'review');
  await assert.rejects(service.assertReady(p, bead.id));
  const { run } = await inspect();
  await assert.rejects(action('human', { version: 'expired' }));
  await action('human', { version: run.version });
  assert.equal(bead.column, 'ready');
  await service.assertReady(p, bead.id);
  fs.writeFileSync(path.join(p, 'preload.js'), 'unverified');
  assert.equal((await service.list(p))[0].diverged, true);
  await assert.rejects(service.assertReady(p, bead.id));
});

test('Plan, cancelled activation and later changes to scripts prevent execution', async t => {
  const cancelled = await fixture(t, { approve: false });
  await assert.rejects(cancelled.activate(), /cancelled/);
  assert.equal(cancelled.service.current(cancelled.p), null);
  const { action, activate, store, contract, pkg, stages } = await fixture(t);
  await activate();
  store.saveSettings({ permissionMode: 'plan' });
  await assert.rejects(action('contract', contract), /Plan/);
  store.saveSettings({ permissionMode: 'acceptEdits' });
  fs.writeFileSync(pkg, '{}');
  await assert.rejects(action('contract', contract), /scripts/);
  assert.deepEqual(stages, []);
});

test('validate every proposed edit before writing, including links and scope', async t => {
  const { p, name, contract } = await fixture(t);
  const allowed = { path: name, before: 'old', after: 'new' };
  fs.symlinkSync(p, path.join(p, 'link'));
  for (const file of ['../project/user.txt', 'link/user.txt', 'user.txt']) {
    assert.throws(() => applyEdits(p, { ...contract, scope: ['**'], protected: ['user.txt'] },
      proposal([allowed, { path: file, before: 'existing', after: 'oops' }])));
  }
  assert.equal(fs.readFileSync(path.join(p, name), 'utf8'), 'old');
});

test('Autonomous picks only eligible approved tasks and can be paused', async t => {
  const { p, contract, activate, action, stages, service, bead, inspect } = await fixture(t, { mode: 'Autonomous', linked: true });
  await activate();
  await action('contract', contract);
  bead.blockedBy = ['dependency'];
  await service.queue(p, true);
  assert.deepEqual(stages, []);
  bead.blockedBy = [];
  await service.queue(p, true);
  assert.deepEqual(stages, ['plan', 'build']);
  assert.ok((await inspect()).decision.ready);
});
