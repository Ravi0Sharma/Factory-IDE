'use strict';

// Chat parsing, command building, the runner (against a fake CLI) and the store. No real model is called.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { parseClaudeEvent, parseCodexEvent, parseGeminiEvent, parseLine, buildCommand, modelArgs, createRunner } = require('../lib/chat');
const { createStore, DEFAULT_STEPS } = require('../lib/store');
const { commandEnvironment, findBinary, listAgents, isValidModel } = require('../lib/agents');

const CLAUDE_LINES = [
  { type: 'system', subtype: 'init', session_id: '6f1c2d4e-0000-4000-8000-000000000001', tools: ['Bash'], model: 'claude-opus-5-5' },
  { type: 'assistant', message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: 'Reading the file.' }] }, session_id: 's' },
  { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: '/p/README.md' } }] } },
  { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'contents' }] } },
  { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'npm test', description: 'Run tests' } }] } },
  { type: 'assistant', message: { content: [{ type: 'text', text: 'Klart!' }] } },
  { type: 'result', subtype: 'success', is_error: false, result: 'Klart!', total_cost_usd: 0.0123, session_id: '6f1c2d4e-0000-4000-8000-000000000001' },
].map((event) => JSON.stringify(event));

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'agentide-chat-test-'));
}

test('claude stream-json becomes session, messages, tools and a result', () => {
  const actions = CLAUDE_LINES.flatMap((line) => parseLine('claude', line));
  assert.deepEqual(actions.map((a) => a.kind), ['session', 'message', 'message', 'message', 'message', 'session', 'result']);
  assert.equal(actions[0].id, '6f1c2d4e-0000-4000-8000-000000000001');
  assert.equal(actions[1].message.role, 'assistant');
  assert.equal(actions[1].message.text, 'Reading the file.');
  assert.deepEqual(actions[2].message.tool, { name: 'Read', input: '/p/README.md' });
  assert.equal(actions[2].message.role, 'tool');
  assert.deepEqual(actions[3].message.tool, { name: 'Bash', input: 'npm test' });
  assert.equal(actions[4].message.text, 'Klart!');
  assert.equal(actions[6].costUsd, 0.0123);
  assert.equal(actions[6].isError, false);
  for (const action of actions.filter((a) => a.kind === 'message')) {
    assert.ok(action.message.id && action.message.ts);
  }
});

test('claude error results carry their text', () => {
  const [result] = parseClaudeEvent({ type: 'result', subtype: 'error_max_turns', is_error: true, total_cost_usd: 1 });
  assert.equal(result.isError, true);
  assert.match(result.text, /error_max_turns/);
  const [other] = parseClaudeEvent({ type: 'result', subtype: 'success', is_error: true, result: 'Credit balance is too low' });
  assert.equal(other.text, 'Credit balance is too low');
});

test('long tool inputs are shortened to one line', () => {
  const [action] = parseClaudeEvent({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'echo ' + 'x'.repeat(500) + '\nls' } }] } });
  assert.ok(action.message.tool.input.length <= 200);
  assert.ok(!action.message.tool.input.includes('\n'));
  const [todo] = parseClaudeEvent({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'TodoWrite', input: { todos: [1, 2, 3] } }] } });
  assert.equal(todo.message.tool.input, '3 punkter');
});

test('codex json events are understood and unknown ones ignored', () => {
  const lines = [
    { type: 'thread.started', thread_id: '0199a213-81c0-7800-8aa1-bbab2a035a53' },
    { type: 'turn.started' },
    { type: 'item.started', item: { id: 'i1', type: 'command_execution', command: 'bash -lc ls', status: 'in_progress' } },
    { type: 'item.completed', item: { id: 'i1', type: 'command_execution', command: 'bash -lc ls', exit_code: 0 } },
    { type: 'item.completed', item: { id: 'i2', type: 'file_change', changes: [{ path: 'a.js', kind: 'update' }] } },
    { type: 'item.completed', item: { id: 'i3', type: 'reasoning', text: 'thinking' } },
    { type: 'item.completed', item: { id: 'i4', type: 'agent_message', text: 'Done.' } },
    { type: 'something.new', foo: 1 },
    { type: 'turn.completed', usage: { input_tokens: 1 } },
  ].map((event) => JSON.stringify(event));
  const actions = lines.flatMap((line) => parseLine('codex', line));
  assert.deepEqual(actions.map((a) => a.kind), ['session', 'message', 'message', 'message', 'result']);
  assert.equal(actions[0].id, '0199a213-81c0-7800-8aa1-bbab2a035a53');
  assert.equal(actions[1].message.tool.input, 'bash -lc ls');
  assert.equal(actions[2].message.tool.input, 'update a.js');
  assert.equal(actions[3].message.text, 'Done.');
  assert.deepEqual(parseCodexEvent({ type: 'turn.failed', error: { message: 'kvot slut' } }), [{ kind: 'error', text: 'kvot slut' }]);
});

test('gemini stream-json deltas, tools and results', () => {
  const actions = [
    { type: 'init', session_id: 'g-1', model: 'gemini' },
    { type: 'message', role: 'user', content: 'hej' },
    { type: 'message', role: 'assistant', content: 'Hello ', delta: true },
    { type: 'message', role: 'assistant', content: 'there', delta: true },
    { type: 'tool_use', tool_name: 'read_file', tool_id: 't', parameters: { path: 'x.md' } },
    { type: 'result', status: 'success', stats: {} },
  ].flatMap((event) => parseGeminiEvent(event));
  assert.deepEqual(actions.map((a) => a.kind), ['session', 'delta', 'delta', 'message', 'result']);
  assert.equal(actions[1].text + actions[2].text, 'Hello there');
  assert.equal(actions[3].message.tool.input, 'x.md');
});

test('lines that are not JSON are plain text', () => {
  assert.deepEqual(parseLine('gemini', 'Hello from the agent'), [{ kind: 'delta', text: 'Hello from the agent\n' }]);
  assert.deepEqual(parseLine('codex', '{ trasig json'), [{ kind: 'delta', text: '{ trasig json\n' }]);
  assert.deepEqual(parseLine('claude', '   '), []);
});

test('commands follow each CLI and keep the prompt out of argv', () => {
  const claude = buildCommand('claude', { text: '--not-a-flag', sessionId: 'abc', systemPrompt: 'Be kind', permissionMode: 'plan' });
  assert.deepEqual(claude.args, ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'plan',
    '--permission-prompts', 'none', '--resume', 'abc', '--append-system-prompt', 'Be kind']);
  assert.equal(claude.stdin, '--not-a-flag');
  const fresh = buildCommand('claude', { text: 'hej' });
  assert.ok(!fresh.args.includes('--resume') && !fresh.args.includes('--append-system-prompt'));

  const codex = buildCommand('codex', { text: 'fixa', systemPrompt: 'Steg' });
  assert.deepEqual(codex.args.slice(-1), ['-']);
  assert.ok(codex.args.includes('--json') && codex.args.includes('workspace-write'));
  assert.match(codex.stdin, /Steg[\s\S]*fixa/);
  const resumed = buildCommand('codex', { text: 'mer', sessionId: 'tid', systemPrompt: 'Steg' });
  assert.deepEqual(resumed.args.slice(-3), ['resume', 'tid', '-']);
  assert.equal(resumed.stdin, 'mer');
  const updated = buildCommand('codex', { text: 'mer', sessionId: 'tid', systemPrompt: 'Ny skill', contextChanged: true });
  assert.match(updated.stdin, /Ny skill[\s\S]*mer/);
  assert.ok(buildCommand('codex', { text: 'test', permissionMode: 'plan' }).args.includes('read-only'));

  const gemini = buildCommand('gemini', { text: 'hej', permissionMode: 'acceptEdits' });
  assert.ok(gemini.args.includes('stream-json') && gemini.args.includes('auto_edit'));
  assert.throws(() => buildCommand('unknown', { text: 'x' }));
});

test('model and effort flags per CLI; the default adds none', () => {
  const base = (agent, extra = {}) => buildCommand(agent, { text: 'hej', ...extra }).args;
  for (const agent of ['claude', 'codex', 'gemini']) {
    assert.deepEqual(modelArgs(agent, {}), []);
    assert.deepEqual(base(agent, { model: '', effort: '' }), base(agent));
  }

  const claude = buildCommand('claude', { text: 'hej', sessionId: 'abc', model: 'opus', effort: 'xhigh' }).args;
  assert.deepEqual(claude.slice(claude.indexOf('--model'), claude.indexOf('--model') + 4), ['--model', 'opus', '--effort', 'xhigh']);
  assert.ok(claude.includes('--resume'));

  const codex = buildCommand('codex', { text: 'fixa', model: 'gpt-6.3-astra', effort: 'ultra' }).args;
  assert.deepEqual(codex.slice(-5), ['-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort="ultra"', '-']);
  const resumed = buildCommand('codex', { text: 'mer', sessionId: 'tid', model: 'gpt-6.3-astra', effort: 'high' }).args;
  assert.deepEqual(resumed.slice(-7), ['resume', '-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort="high"', 'tid', '-']);

  const gemini = buildCommand('gemini', { text: 'hej', model: 'gemini-pro', effort: 'high' }).args;
  assert.deepEqual(modelArgs('gemini', { model: 'gemini-pro', effort: 'high' }), ['--model', 'gemini-pro']);
  assert.ok(gemini.includes('gemini-pro') && !gemini.includes('high'));

  // Invalid values never reach argv.
  assert.deepEqual(modelArgs('claude', { model: '--dangerously-skip-permissions', effort: 'ultra' }), []);
  assert.deepEqual(modelArgs('codex', { model: 'a b', effort: 'high"; x="y' }), []);
  assert.deepEqual(modelArgs('claude', { model: 42, effort: null }), []);
  for (const bad of ['', '-x', '--model', 'a b', 'a;b', 'x'.repeat(101), 'a\nb', 'a=b']) assert.ok(!isValidModel(bad), bad);
  for (const good of ['opus', 'claude-opus-5-5', 'gpt-6.3-astra', 'opus[1m]', 'models/gemini-pro']) assert.ok(isValidModel(good), good);
});

test('listAgents offers efforts and model suggestions, Codex models from its cache', () => {
  const home = tmpdir();
  try {
    fs.mkdirSync(path.join(home, '.codex'));
    fs.writeFileSync(path.join(home, '.codex', 'models_cache.json'), JSON.stringify({
      models: [{ slug: 'gpt-a', visibility: 'list' }, { slug: 'gpt-hidden', visibility: 'hide' }, { slug: '-bad' }],
    }));
    const agents = Object.fromEntries(listAgents({ PATH: '' }, home).map((a) => [a.id, a]));
    assert.deepEqual(agents.codex.models, ['gpt-a']);
    assert.deepEqual(agents.claude.efforts, ['low', 'medium', 'high', 'xhigh', 'max']);
    assert.ok(agents.claude.models.includes('opus'));
    assert.deepEqual(agents.gemini.efforts, []);
    assert.deepEqual(listAgents({ PATH: '' }, tmpdir()).find((a) => a.id === 'codex').models, []);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('store: model and effort are saved per agent and validated', () => {
  const dir = tmpdir();
  try {
    const store = createStore(dir);
    let saved = store.saveSettings({ agentOptions: { codex: { model: ' gpt-a ', effort: 'ultra' } } });
    assert.deepEqual(saved.agentOptions.codex, { model: 'gpt-a', effort: 'ultra' });
    saved = store.saveSettings({ agentOptions: { codex: { effort: 'low' } } });
    assert.deepEqual(saved.agentOptions.codex, { model: 'gpt-a', effort: 'low' });
    assert.deepEqual(saved.agentOptions.claude, { model: '', effort: '' });
    store.saveSettings({ agentOptions: { claude: { model: 'opus', effort: 'max' } } });

    assert.throws(() => store.saveSettings({ agentOptions: { claude: { model: '--yolo' } } }));
    assert.throws(() => store.saveSettings({ agentOptions: { claude: { effort: 'ultra' } } }), /effort/);
    assert.throws(() => store.saveSettings({ agentOptions: { gemini: { effort: 'high' } } }));
    assert.throws(() => store.saveSettings({ agentOptions: { other: { model: 'x' } } }));
    assert.throws(() => store.saveSettings({ agentOptions: null }));

    // A fresh store reads the same file, as after a restart; values edited by hand are dropped.
    const again = createStore(dir).getSettings().agentOptions;
    assert.deepEqual(again.claude, { model: 'opus', effort: 'max' });
    assert.deepEqual(again.codex, { model: 'gpt-a', effort: 'low' });
    const file = path.join(dir, 'ide.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    data.settings.agentOptions.claude = { model: '-x', effort: 'ultra' };
    fs.writeFileSync(file, JSON.stringify(data));
    assert.deepEqual(createStore(dir).getSettings().agentOptions.claude, { model: '', effort: '' });

    assert.deepEqual(store.saveSettings({ agentOptions: { claude: { model: '', effort: '' } } }).agentOptions.claude,
      { model: '', effort: '' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('store: projects, settings, chats and steps persist atomically', () => {
  const dir = tmpdir();
  try {
    const store = createStore(dir);
    const noOptions = { claude: { model: '', effort: '' }, codex: { model: '', effort: '' }, gemini: { model: '', effort: '' } };
    assert.deepEqual(store.getSettings(), { lastProject: null, defaultAgent: 'claude', permissionMode: 'acceptEdits', agentOptions: noOptions });
    store.addProject('/a/project-one');
    store.addProject('/a/project-two');
    assert.deepEqual(store.listProjects().map((p) => p.name).sort(), ['project-one', 'project-two']);
    assert.equal(store.getSettings().lastProject, '/a/project-two');
    assert.ok(store.hasProject('/a/project-one'));
    assert.ok(!store.hasProject('/a/annat'));
    assert.throws(() => store.saveSettings({ permissionMode: 'allt' }));
    assert.equal(store.saveSettings({ permissionMode: 'plan' }).permissionMode, 'plan');
    store.removeProject('/a/project-two');
    assert.equal(store.getSettings().lastProject, null);

    const steps = store.listSteps('/a/project-one');
    assert.deepEqual(steps.map((s) => s.name), ['Triage', 'Plan', 'Build', 'Review']);
    for (const step of DEFAULT_STEPS) {
      assert.match(step.prompt, /beads/);
      assert.doesNotMatch(step.prompt, /GitHub(?! issues or pull requests)/);
    }
    const custom = store.saveStep('/a/project-one', { name: 'Document', prompt: 'Write docs', agent: 'codex', skills: ['a', 'a'] });
    assert.ok(custom.id);
    assert.deepEqual(custom.skills, ['a']);
    assert.equal(store.listSteps('/a/project-one').length, 5);
    store.deleteStep('/a/project-one', 'triage');
    assert.deepEqual(store.listSteps('/a/project-one').map((s) => s.name), ['Plan', 'Build', 'Review', 'Document']);

    const chat = store.createChat('/a/project-one', { agent: 'claude', stepId: 'build' });
    assert.equal(chat.title, 'Build');
    assert.equal(chat.stepId, 'build');
    assert.throws(() => store.createChat('/a/project-one', { agent: 'claude', stepId: 'missing' }));
    assert.throws(() => store.getChat('/a/project-one', '../../ide'));
    store.renameChat('/a/project-one', chat.id, 'New name');
    assert.equal(store.listChats('/a/project-one')[0].title, 'New name');
    store.deleteChat('/a/project-one', chat.id);
    assert.deepEqual(store.listChats('/a/project-one'), []);
    const leftovers = fs.readdirSync(dir, { recursive: true }).filter((name) => String(name).endsWith('.tmp'));
    assert.deepEqual(leftovers, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('agents are found on the extended PATH', () => {
  const dir = tmpdir();
  try {
    const bin = path.join(dir, 'claude');
    fs.writeFileSync(bin, '#!/bin/sh\n', { mode: 0o755 });
    const env = { PATH: dir };
    assert.equal(findBinary('claude', env), bin);
    const agents = listAgents(env);
    assert.deepEqual(agents.map((a) => [a.id, a.available, a.instructionFile]),
      [['claude', true, 'CLAUDE.md'], ['codex', false, 'AGENTS.md'], ['gemini', false, 'GEMINI.md']]);
    if (process.platform !== 'win32') {
      assert.ok(commandEnvironment({ PATH: '/usr/bin' }, '/home/x').PATH.split(path.delimiter).includes('/home/x/.local/bin'));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runner streams a fake claude run into events and the chat file', { skip: process.platform === 'win32' }, async () => {
  const dir = tmpdir();
  try {
    const project = path.join(dir, 'projekt');
    fs.mkdirSync(project);
    const fake = path.join(dir, 'claude');
    // Echoes recorded stream-json and records argv and stdin so the test can check them.
    fs.writeFileSync(fake, `#!${process.execPath}
const fs = require('node:fs');
let input = '';
process.stdin.on('data', (c) => { input += c; });
process.stdin.on('end', () => {
  fs.writeFileSync(${JSON.stringify(path.join(dir, 'call.json'))}, JSON.stringify({ argv: process.argv.slice(2), input, cwd: process.cwd() }));
  for (const line of ${JSON.stringify(CLAUDE_LINES)}) process.stdout.write(line + '\\n');
});
`, { mode: 0o755 });
    const store = createStore(path.join(dir, 'ud'));
    store.addProject(project);
    const events = [];
    let resolveDone;
    const done = new Promise((resolve) => { resolveDone = resolve; });
    const runner = createRunner({
      store,
      env: process.env,
      emit: (event) => { events.push(event); if (event.type === 'done') resolveDone(); },
      binaryFor: () => fake,
      systemPromptFor: () => 'Stegprompt',
      permissionMode: () => 'acceptEdits',
      agentOptions: (agent) => (agent === 'claude' ? { model: 'opus', effort: 'high' } : {}),
    });
    const chat = store.createChat(project, { agent: 'claude' });
    assert.deepEqual(await runner.send(project, chat.id, 'Hello  there\nagent'), { ok: true });
    assert.ok(runner.isRunning(chat.id));
    assert.match((await runner.send(project, chat.id, 'igen')).error, /already/);
    await done;
    assert.ok(!runner.isRunning(chat.id));

    assert.deepEqual(events.map((e) => e.type), ['start', 'message', 'message', 'message', 'message', 'done']);
    assert.equal(events.at(-1).costUsd, 0.0123);
    const call = JSON.parse(fs.readFileSync(path.join(dir, 'call.json'), 'utf8'));
    assert.equal(call.input, 'Hello  there\nagent');
    assert.equal(fs.realpathSync(call.cwd), fs.realpathSync(project));
    assert.deepEqual(call.argv.slice(-2), ['--append-system-prompt', 'Stegprompt']);
    assert.deepEqual(call.argv.slice(call.argv.indexOf('--model'), call.argv.indexOf('--model') + 4),
      ['--model', 'opus', '--effort', 'high']);

    const saved = store.getChat(project, chat.id);
    assert.equal(saved.title, 'Hello there agent');
    assert.equal(saved.sessionId, '6f1c2d4e-0000-4000-8000-000000000001');
    assert.deepEqual(saved.messages.map((m) => m.role), ['user', 'assistant', 'tool', 'tool', 'assistant']);

    // The second message resumes the session.
    const again = new Promise((resolve) => { resolveDone = resolve; });
    await runner.send(project, chat.id, 'Continue');
    await again;
    const second = JSON.parse(fs.readFileSync(path.join(dir, 'call.json'), 'utf8'));
    assert.ok(second.argv.includes('--resume'));
    assert.ok(second.argv.includes('--model') && second.argv.includes('high'));
    assert.equal(store.getChat(project, chat.id).title, 'Hello there agent');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runner reports failures and can be stopped', { skip: process.platform === 'win32' }, async () => {
  const dir = tmpdir();
  try {
    const project = path.join(dir, 'projekt');
    fs.mkdirSync(project);
    const failing = path.join(dir, 'failing');
    fs.writeFileSync(failing, '#!/bin/sh\necho "not logged in" >&2\nexit 3\n', { mode: 0o755 });
    const slow = path.join(dir, 'slow');
    fs.writeFileSync(slow, '#!/bin/sh\necho "arbetar"\nsleep 30\n', { mode: 0o755 });
    const store = createStore(path.join(dir, 'ud'));
    store.addProject(project);
    let binary = failing;
    let events = [];
    let resolveDone;
    const runner = createRunner({
      store, env: process.env,
      emit: (event) => { events.push(event); if (event.type === 'done') resolveDone(); },
      binaryFor: (agent) => (agent === 'gemini' ? null : binary),
      systemPromptFor: () => '', permissionMode: () => 'acceptEdits',
    });

    const chat = store.createChat(project, { agent: 'codex', title: 'Fixed title' });
    let done = new Promise((resolve) => { resolveDone = resolve; });
    await runner.send(project, chat.id, 'hej');
    await done;
    const error = events.find((e) => e.type === 'error');
    assert.match(error.text, /code 3.*not logged in/);
    assert.equal(store.getChat(project, chat.id).title, 'Fixed title');
    assert.equal(store.getChat(project, chat.id).messages.at(-1).role, 'error');

    binary = slow;
    events = [];
    done = new Promise((resolve) => { resolveDone = resolve; });
    await runner.send(project, chat.id, 'arbeta');
    for (let i = 0; i < 100 && !events.some((e) => e.type === 'delta'); i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.deepEqual(runner.stop(chat.id), { ok: true });
    await done;
    assert.ok(events.some((e) => e.type === 'delta' && e.text === 'arbetar\n'), JSON.stringify(events));
    const roles = store.getChat(project, chat.id).messages.map((m) => m.role);
    assert.deepEqual(roles.slice(-3), ['user', 'assistant', 'system']);

    const gemini = store.createChat(project, { agent: 'gemini' });
    assert.match((await runner.send(project, gemini.id, 'hello')).error, /not installed/);
    assert.match((await runner.send(project, gemini.id, '   ')).error, /empty/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
