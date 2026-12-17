'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createStore } = require('../lib/store');
const { createBoard, authorizesBuild } = require('../lib/board');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentide-board-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = createStore(path.join(root, 'profile'));
  let column = 'intake';
  const beads = {
    findBead: () => ({ id: 'same-1234', title: 'Test', column }),
    moveBead(p, id, from, to) { assert.equal(column, from); column = to; },
  };
  const dir = path.join(root, 'project');
  fs.mkdirSync(dir);
  store.addProject(dir);
  const chat = store.createChat(dir, { agent: 'codex', stepId: 'triage', beadId: 'same-1234' });
  const calls = [];
  const runner = {
    isRunning: () => false,
    async send(projectPath, chatId, prompt) {
      const build = store.getChat(projectPath, chatId);
      await board.prepare(projectPath, build, prompt);
      calls.push(build);
      return { ok: true };
    },
  };
  const board = createBoard({ store, runner, beads });
  const task = () => beads.findBead(dir, chat.beadId);
  async function triage(text, reply = 'Done\n[[triage-ready]]') {
    const finish = await board.prepare(dir, chat, text);
    chat.messages.push({ role: 'assistant', text: reply });
    await finish?.();
    store.saveChat(dir, chat);
  }
  return { dir, beads, store, board, calls, task, chat, triage, runner };
}

test('triage without authorization asks first, persists the decision and starts Build once', async (t) => {
  const { dir, task, board, store, chat, triage, calls } = fixture(t);
  await triage('Is @build appropriate?');
  assert.equal(task().column, 'triage');
  assert.equal(chat.messages.at(-1).text, 'Done');
  assert.equal(store.listChats(dir)[0].buildRequested, true);
  assert.equal(calls.length, 0);
  await board.decide(dir, chat.id, false);
  assert.equal(store.getChat(dir, chat.id).buildRequested, false);
  assert.equal(task().column, 'triage');
  await triage('Ready?');
  const result = await board.decide(dir, chat.id, true);
  assert.equal(result.chatId, calls[0].id);
  assert.equal(task().column, 'working');
  await assert.rejects(() => board.decide(dir, chat.id, true), /no pending/);
  assert.equal(calls.length, 1);
});

test('explicit directive in a message or the project step starts its configured Build agent', async (t) => {
  for (const fromStep of [true, false]) {
    const { dir, store, chat, triage, calls, task } = fixture(t);
    store.saveStep(dir, { id: 'build', name: 'Build', agent: 'gemini', prompt: 'Implement it.' });
    if (fromStep) store.saveStep(dir, { id: 'triage', name: 'Triage', prompt: 'Check the task.\n@build' });
    await triage(fromStep ? 'Check it' : 'Check it\r\n@build');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].agent, 'gemini');
    assert.equal(calls[0].beadId, task().id);
    assert.equal(chat.buildChatId, calls[0].id);
    assert.equal(task().column, 'working');
  }
});

test('agent output, ambiguous scope, a moved task and Plan mode cannot trigger a build', async (t) => {
  const { dir, store, chat, triage, calls, task, board, beads } = fixture(t);
  assert.equal(authorizesBuild('Do not @build'), false);
  assert.equal(authorizesBuild('@build\nWait'), false);
  await triage('@build', 'Which file should I change?');
  assert.equal(chat.buildRequested, false);
  await triage('Check it', '@build\n[[triage-ready]]');
  assert.equal(chat.buildRequested, true);
  beads.moveBead(dir, task().id, 'triage', 'ready');
  await assert.rejects(() => board.decide(dir, chat.id, true), /no longer/);
  beads.moveBead(dir, task().id, 'ready', 'intake');
  store.saveSettings({ permissionMode: 'plan' });
  await triage('@build');
  assert.equal(task().column, 'intake');
  assert.equal(calls.length, 0);
});

test('missing build CLI keeps the task in Triage and allows a retry', async (t) => {
  const { dir, store, runner, task, chat, triage, board } = fixture(t);
  await triage('Check it');
  runner.send = () => ({ error: 'Agent is not installed' });
  await assert.rejects(() => board.decide(dir, chat.id, true), /not installed/);
  assert.equal(task().column, 'triage');
  assert.equal(store.listChats(dir).length, 1);
  assert.equal(store.getChat(dir, chat.id).buildRequested, true);
});

test('a running triage cannot override a manual move or a removed project', async (t) => {
  for (const removed of [true, false]) {
    const { dir, store, calls, task, chat, board, beads } = fixture(t);
    const finish = await board.prepare(dir, chat, '@build');
    if (removed) store.removeProject(dir);
    else beads.moveBead(dir, task().id, 'triage', 'ready');
    chat.messages.push({ role: 'assistant', text: 'Ready\n[[triage-ready]]' });
    await finish();
    assert.equal(calls.length, 0);
    assert.equal(chat.buildRequested, false);
  }
});
