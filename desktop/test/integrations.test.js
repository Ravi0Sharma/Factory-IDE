'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBeads } = require('../lib/beads');
const { findBinary } = require('../lib/agents');
const { createStore } = require('../lib/store');
const { createMemory } = require('../lib/memory');
const rtk = require('../lib/rtk');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentide-integration-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const project = path.join(root, 'Project One');
  fs.mkdirSync(project);
  const store = createStore(path.join(root, 'profile'));
  store.addProject(project);
  return { root, project, store };
}

test('Beads imports old tasks once, preserves linked chat IDs and checks moves against live data',
  { skip: !findBinary('bd', process.env) }, async (t) => {
    const { project: p, store } = fixture(t);
    const beads = createBeads(process.env);
    fs.writeFileSync(path.join(p, '.beans.yml'), 'beans:\n  prefix: sample-\n');
    fs.mkdirSync(path.join(p, '.beans'));
    const file = path.join(p, '.beans', 'sample-1234--example.md');
    const original = '---\r\n# sample-1234\r\ntitle: "🪲"\r\nstatus: draft\r\ntags: [ui]\r\n---\r\n\r\nBody\r\n';
    fs.writeFileSync(file, original);
    const chat = store.createChat(p, { agent: 'codex' });
    delete chat.beadId;
    store.saveChat(p, { ...chat, beanId: 'sample-1234' });
    assert.equal(store.listChats(p)[0].beadId, 'sample-1234');
    assert.equal(store.getChat(p, chat.id).beadId, 'sample-1234');
    assert.equal((await beads.init(p)).imported, 1);
    assert.equal((await beads.init(p)).imported, 0);
    let [task] = await beads.list(p);
    assert.equal(task.column, 'intake');
    for (const to of ['triage', 'working', 'review', 'ready', 'review', 'working']) {
      task = await beads.moveBead(p, task.id, task.column, to);
      assert.equal(task.column, to);
      assert.equal(task.body.trim(), 'Body');
      assert.ok(task.tags.includes('ui'));
      assert.equal(task.tags.includes('agentide-review'), to === 'review');
    }
    assert.throws(() => beads.moveBead(p, task.id, 'working', 'constructor'), /Invalid/);
    await assert.rejects(beads.moveBead(p, task.id, 'ready', 'triage'), /changed/);
    assert.equal((await beads.update(p, task.id, { status: 'scrapped' })).column, null);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    await assert.rejects(beads.findBead(p, '--help'), /Invalid/);
  });

test('unavailable bd never starts a second Markdown tracker', async (t) => {
  const { project } = fixture(t);
  const beads = createBeads({ PATH: '' });
  assert.equal(beads.status(project).cli, false);
  await assert.rejects(beads.init(project), /Install Beads/);
  assert.deepEqual(fs.readdirSync(project), []);
});

test('scoped Obsidian vault, bounded recall, external edits and optional handoffs', (t) => {
  const { root, project, store } = fixture(t);
  const other = path.join(root, 'other');
  const vault = path.join(root, 'Vault');
  fs.mkdirSync(vault);
  fs.writeFileSync(path.join(vault, 'private.md'), 'not for agents');
  store.addProject(other);
  for (const p of [project, other]) store.setMemory(p, { vault });
  store.addProject(project);
  const memory = createMemory(store);
  const chat = { id: 'abc', beadId: 'test-xyz', stepId: 'build', messages: [{ role: 'assistant', text: 'Completed' }] };
  memory.capture(project, chat);
  assert.deepEqual(memory.notes(project), []);
  const file = memory.save(project, 'Lesson', 'Login flow', chat);
  const { folder } = memory.location(project);
  assert.ok(folder.startsWith(vault + path.sep));
  fs.appendFileSync(path.join(folder, file), 'Edited by a human');
  for (let i = 0; i < 4; i++) memory.save(project, 'Topic', 'other'.repeat(1000));
  const result = memory.recall(project, chat, 'login');
  assert.match(result, /Edited by a human/);
  assert.doesNotMatch(result, /not for agents/);
  assert.ok(result.length < 5400);
  assert.equal(memory.recall(other, chat, 'login'), '');
  store.setMemory(project, { auto: true });
  memory.capture(project, chat);
  assert.equal(memory.notes(project).length, 6);
  assert.match(memory.recall(project, chat, 'completed'), /Completed/);
});

test('rtk hooks preserve unrelated config and do not duplicate on reinstall',
  { skip: !findBinary('rtk', process.env) }, async (t) => {
    const { project } = fixture(t);
    fs.mkdirSync(path.join(project, '.codex'));
    const file = path.join(project, '.codex/hooks.json');
    fs.writeFileSync(file, JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Other', hooks: [] }] } }));
    for (const agent of ['codex', 'claude', 'gemini', 'codex']) {
      await rtk.install(project, agent, process.env);
      assert.equal(rtk.status(project, agent), 'Configured');
    }
    const hooks = JSON.parse(fs.readFileSync(file)).hooks.PreToolUse;
    assert.equal(hooks.length, 2);
    assert.equal(hooks[0].matcher, 'Other');
    assert.equal(hooks[1].hooks[0].command, 'rtk hook codex');
  });

test('legacy blockers are migrated into the Beads dependency graph', { skip: !findBinary('bd', process.env) }, async (t) => {
  const { project: p } = fixture(t);
  fs.mkdirSync(path.join(p, '.beans'));
  fs.writeFileSync(path.join(p, '.beans.yml'), 'beans:\n  prefix: old-\n');
  for (const id of ['old-aaa', 'old-bbb']) {
    const extra = id === 'old-bbb' ? 'blocked_by: [old-aaa]\n' : '';
    fs.writeFileSync(path.join(p, '.beans', id + '--example.md'), '---\ntitle: ' + id + '\nstatus: todo\n' + extra + '---\n');
  }
  const beads = createBeads(process.env);
  await beads.init(p);
  assert.deepEqual((await beads.findBead(p, 'old-bbb')).blockedBy, ['old-aaa']);
  await beads.update(p, 'old-aaa', { status: 'completed' });
  assert.deepEqual((await beads.list(p)).find((task) => task.id === 'old-bbb').blockedBy, []);
});
