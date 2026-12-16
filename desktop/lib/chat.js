'use strict';

// Runs the agent CLIs for a chat and turns their output into chat events.
// The parsers and command builders are pure functions so they can be tested without spawning anything.

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const { titleFrom } = require('./store');
const { isValidModel, isValidEffort } = require('./agents');

const MAX_SUMMARY = 200;

function shorten(text, max = MAX_SUMMARY) {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim();
  return line.length > max ? line.slice(0, max - 1) + '…' : line;
}

function message(role, text, extra = {}) {
  return { id: crypto.randomUUID(), role, text: String(text ?? ''), ...extra, ts: new Date().toISOString() };
}

// A short, human-readable description of a tool call's input.
function summarizeToolInput(name, input) {
  if (input == null) return '';
  if (typeof input !== 'object') return shorten(input);
  const pick = input.command ?? input.cmd ?? input.file_path ?? input.path ?? input.notebook_path ??
    input.pattern ?? input.url ?? input.query ?? input.description ?? input.prompt ?? input.skill;
  if (Array.isArray(pick)) return shorten(pick.join(' '));
  if (typeof pick === 'string' && pick) {
    if (name === 'Grep' && input.path) return shorten(`${pick} i ${input.path}`);
    return shorten(pick);
  }
  if (Array.isArray(input.todos)) return `${input.todos.length} punkter`;
  if (Array.isArray(input.edits) && input.file_path) return shorten(input.file_path);
  try {
    return shorten(JSON.stringify(input));
  } catch {
    return '';
  }
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  return '';
}

// ---- Parsers. Each returns a list of actions:
//   { kind: 'session', id } | { kind: 'delta', text } | { kind: 'message', message }
//   { kind: 'error', text } | { kind: 'result', costUsd?, isError?, text? }

function parseClaudeEvent(event) {
  const actions = [];
  if (!event || typeof event !== 'object') return actions;
  switch (event.type) {
    case 'system':
      if (event.subtype === 'init' && event.session_id) actions.push({ kind: 'session', id: event.session_id });
      break;
    case 'assistant': {
      const content = event.message?.content;
      if (typeof content === 'string' && content.trim()) {
        actions.push({ kind: 'message', message: message('assistant', content) });
        break;
      }
      for (const block of Array.isArray(content) ? content : []) {
        if (block?.type === 'text' && block.text?.trim()) {
          actions.push({ kind: 'message', message: message('assistant', block.text) });
        } else if (block?.type === 'tool_use') {
          const name = String(block.name || 'verktyg');
          const input = summarizeToolInput(name, block.input);
          actions.push({ kind: 'message', message: message('tool', input ? `${name}: ${input}` : name, { tool: { name, input } }) });
        }
      }
      break;
    }
    case 'result': {
      const cost = typeof event.total_cost_usd === 'number' ? event.total_cost_usd
        : typeof event.cost_usd === 'number' ? event.cost_usd : undefined;
      if (event.session_id) actions.push({ kind: 'session', id: event.session_id });
      const isError = Boolean(event.is_error) || (typeof event.subtype === 'string' && event.subtype.startsWith('error'));
      const text = isError ? (typeof event.result === 'string' && event.result) ||
        (Array.isArray(event.errors) && event.errors.join('\n')) || `The agent exited with an error (${event.subtype || 'unknown'}).` : undefined;
      actions.push({ kind: 'result', costUsd: cost, isError, text });
      break;
    }
    default:
      break;
  }
  return actions;
}

function parseCodexEvent(event) {
  const actions = [];
  if (!event || typeof event !== 'object') return actions;
  const type = event.type || event.msg?.type;
  if (type === 'thread.started' && event.thread_id) {
    actions.push({ kind: 'session', id: event.thread_id });
  } else if (type === 'session_configured' && (event.session_id || event.msg?.session_id)) {
    actions.push({ kind: 'session', id: event.session_id || event.msg.session_id });
  } else if (type === 'item.completed' || type === 'item.started') {
    const item = event.item || {};
    const kind = item.type || item.item_type;
    if (type === 'item.completed' && (kind === 'agent_message' || kind === 'assistant_message') && item.text?.trim()) {
      actions.push({ kind: 'message', message: message('assistant', item.text) });
    } else if (type === 'item.started' && kind === 'command_execution') {
      const input = shorten(item.command);
      actions.push({ kind: 'message', message: message('tool', `Run: ${input}`, { tool: { name: 'Command', input } }) });
    } else if (type === 'item.completed' && kind === 'file_change') {
      const input = shorten((item.changes || []).map((c) => `${c.kind || 'update'} ${c.path}`).join(', '));
      actions.push({ kind: 'message', message: message('tool', `Files: ${input}`, { tool: { name: 'File change', input } }) });
    } else if (type === 'item.started' && kind === 'mcp_tool_call') {
      const name = [item.server, item.tool].filter(Boolean).join('.') || 'MCP';
      const input = summarizeToolInput(name, item.arguments);
      actions.push({ kind: 'message', message: message('tool', input ? `${name}: ${input}` : name, { tool: { name, input } }) });
    } else if (type === 'item.started' && kind === 'web_search') {
      const input = shorten(item.query);
      actions.push({ kind: 'message', message: message('tool', `Web search: ${input}`, { tool: { name: 'Web search', input } }) });
    } else if (type === 'item.completed' && kind === 'error' && item.message) {
      actions.push({ kind: 'error', text: String(item.message) });
    }
  } else if (type === 'agent_message' && (event.message || event.msg?.message)) {
    actions.push({ kind: 'message', message: message('assistant', event.message || event.msg.message) });
  } else if (type === 'turn.failed') {
    actions.push({ kind: 'error', text: String(event.error?.message || 'The Codex run failed.') });
  } else if (type === 'error') {
    actions.push({ kind: 'error', text: String(event.message || event.error?.message || 'Unknown error from Codex.') });
  } else if (type === 'turn.completed') {
    actions.push({ kind: 'result' });
  }
  return actions;
}

function parseGeminiEvent(event) {
  const actions = [];
  if (!event || typeof event !== 'object') return actions;
  switch (event.type) {
    case 'init':
      if (event.session_id) actions.push({ kind: 'session', id: event.session_id });
      break;
    case 'message': {
      if (event.role && event.role !== 'assistant' && event.role !== 'model') break;
      const text = textOf(event.content ?? event.text);
      if (!text) break;
      actions.push(event.delta ? { kind: 'delta', text } : { kind: 'message', message: message('assistant', text) });
      break;
    }
    case 'tool_use': {
      const name = String(event.tool_name || event.name || 'verktyg');
      const input = summarizeToolInput(name, event.parameters ?? event.args ?? event.input);
      actions.push({ kind: 'message', message: message('tool', input ? `${name}: ${input}` : name, { tool: { name, input } }) });
      break;
    }
    case 'error':
      actions.push({ kind: 'error', text: String(event.message || event.error?.message || 'Unknown error from Gemini.') });
      break;
    case 'result': {
      const isError = event.status === 'error';
      actions.push({ kind: 'result', isError, text: isError ? String(event.error?.message || 'The Gemini run failed.') : undefined });
      break;
    }
    default:
      break;
  }
  return actions;
}

const PARSERS = { claude: parseClaudeEvent, codex: parseCodexEvent, gemini: parseGeminiEvent };

// One line of stdout. Lines that are not JSON objects are plain text from the agent.
function parseLine(agent, line) {
  const trimmed = String(line).trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('{')) {
    try {
      const event = JSON.parse(trimmed);
      if (event && typeof event === 'object') return PARSERS[agent](event);
    } catch { /* Fall through to plain text. */ }
  }
  return [{ kind: 'delta', text: line + '\n' }];
}

// ---- Commands

// Codex and Gemini receive instructions on the first message and when the context changes.
function withInstructions(text, systemPrompt) {
  if (!systemPrompt) return text;
  return `<instruktioner>\n${systemPrompt}\n</instruktioner>\n\n${text}`;
}

// Returns { args, stdin }. The prompt goes through stdin where possible so it can never be mistaken for a flag.
// Flags for the chosen model and effort. An empty or invalid value adds nothing, so the CLI's own default applies.
function modelArgs(agent, { model = '', effort = '' } = {}) {
  const args = [];
  const useModel = isValidModel(model);
  const useEffort = isValidEffort(agent, effort);
  if (agent === 'claude') {
    if (useModel) args.push('--model', model);
    if (useEffort) args.push('--effort', effort);
  } else if (agent === 'codex') {
    if (useModel) args.push('-m', model);
    if (useEffort) args.push('-c', `model_reasoning_effort="${effort}"`);
  } else if (agent === 'gemini') {
    if (useModel) args.push('--model', model);
  }
  return args;
}

function buildCommand(agent, { text, sessionId = null, systemPrompt = '', contextChanged = false, permissionMode = 'acceptEdits',
  model = '', effort = '' }) {
  const chosen = modelArgs(agent, { model, effort });
  if (agent === 'claude') {
    // Nobody can answer a permission prompt in print mode; the permission mode decides the rest.
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', permissionMode,
      '--permission-prompts', 'none'];
    args.push(...chosen);
    if (sessionId) args.push('--resume', sessionId);
    if (systemPrompt) args.push('--append-system-prompt', systemPrompt);
    return { args, stdin: text };
  }
  if (agent === 'codex') {
    const sandbox = permissionMode === 'plan' ? 'read-only' : 'workspace-write';
    const args = ['-a', 'never', 'exec', '--json', '--sandbox', sandbox, '--skip-git-repo-check'];
    // `codex exec resume` takes -m and -c itself, so they follow the subcommand when resuming.
    if (sessionId) args.push('resume', ...chosen, sessionId);
    else args.push(...chosen);
    args.push('-');
    return { args, stdin: sessionId && !contextChanged ? text : withInstructions(text, systemPrompt) };
  }
  if (agent === 'gemini') {
    const args = ['--output-format', 'stream-json'];
    if (permissionMode === 'bypassPermissions') args.push('--yolo');
    else if (permissionMode === 'plan') args.push('--approval-mode', 'plan');
    else if (permissionMode === 'acceptEdits' || permissionMode === 'auto') args.push('--approval-mode', 'auto_edit');
    args.push(...chosen);
    if (sessionId) args.push('--resume', sessionId);
    return { args, stdin: sessionId && !contextChanged ? text : withInstructions(text, systemPrompt) };
  }
  throw new Error('Unknown agent.');
}

// ---- Runner

const LABELS = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini CLI' };

function createRunner({ store, env, emit, binaryFor, systemPromptFor, permissionMode, agentOptions, prepareTurn, recall }) {
  const runs = new Map();

  function isRunning(chatId) {
    return runs.has(chatId);
  }

  async function send(projectPath, chatId, text) {
    if (runs.has(chatId)) return { error: 'The agent is already working in this chat. Wait or stop it first.' };
    const body = typeof text === 'string' ? text.trim() : '';
    if (!body) return { error: 'The message is empty.' };
    if (body.length > 200000) return { error: 'The message is too long.' };
    const chat = store.getChat(projectPath, chatId);
    if (!chat) return { error: 'Chat not found.' };
    const binary = binaryFor(chat.agent);
    if (!binary) return { error: `${LABELS[chat.agent] || chat.agent} is not installed.` };

    const pending = { stopped: false };
    runs.set(chatId, pending);
    try {
      const systemPrompt = systemPromptFor(projectPath, chat, body) || '';
      const memory = recall?.(projectPath, chat, body) || '';
      const onSuccess = await prepareTurn?.(projectPath, chat, body);
      if (pending.stopped || !store.getChat(projectPath, chatId)) return { error: 'The run was cancelled.' };
      return launch(projectPath, chat, body, binary, systemPrompt, onSuccess, memory);
    } finally {
      if (runs.get(chatId) === pending) runs.delete(chatId);
    }
  }

  function launch(projectPath, chat, body, binary, systemPrompt, onSuccess, memory) {
    const chatId = chat.id;
    const contextHash = crypto.createHash('sha256').update(systemPrompt).update(memory).digest('hex');
    const contextChanged = chat.contextHash !== contextHash;
    const first = !chat.messages.some((m) => m.role === 'user');
    chat.messages.push(message('user', body));
    if (chat.autoTitle && first) chat.title = titleFrom(body);
    store.saveChat(projectPath, chat);

    const { args, stdin } = buildCommand(chat.agent, {
      text: contextChanged && memory ? memory + '\n\nUser request\n' + body : body, sessionId: chat.sessionId, systemPrompt, contextChanged, permissionMode: permissionMode(projectPath, chat),
      ...(agentOptions?.(chat.agent) || {}),
    });

    const child = spawn(binary, args, {
      cwd: projectPath, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
      detached: process.platform !== 'win32',
    });
    const run = { child, stopped: false, pending: '', gotResult: false, failed: false, costUsd: undefined, stderr: '' };
    runs.set(chatId, run);
    emit({ chatId, type: 'start' });

    // The chat may be renamed or deleted while the agent runs; the file on disk wins for those.
    const save = () => {
      try {
        const disk = store.getChat(projectPath, chatId);
        if (!disk) return;
        if (!disk.autoTitle) { chat.title = disk.title; chat.autoTitle = false; }
        store.saveChat(projectPath, chat);
      } catch { /* Keep running; the next save may succeed. */ }
    };
    // Streamed plain text becomes one assistant message once something else happens.
    const flush = () => {
      if (!run.pending.trim()) { run.pending = ''; return; }
      chat.messages.push(message('assistant', run.pending.replace(/\s+$/, '')));
      run.pending = '';
      save();
    };
    const addMessage = (msg) => {
      flush();
      chat.messages.push(msg);
      save();
      emit({ chatId, type: 'message', message: msg });
    };
    const addError = (errorText) => {
      run.failed = true;
      flush();
      chat.messages.push(message('error', errorText));
      save();
      emit({ chatId, type: 'error', text: errorText });
    };
    const apply = (action) => {
      if (action.kind === 'session') {
        if (chat.sessionId !== action.id) { chat.sessionId = action.id; save(); }
      } else if (action.kind === 'delta') {
        run.pending += action.text;
        emit({ chatId, type: 'delta', text: action.text });
      } else if (action.kind === 'message') {
        addMessage(action.message);
      } else if (action.kind === 'error') {
        addError(action.text);
      } else if (action.kind === 'result') {
        run.gotResult = true;
        if (typeof action.costUsd === 'number') run.costUsd = action.costUsd;
        if (action.isError && action.text) addError(action.text);
      }
    };

    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        for (const action of parseLine(chat.agent, line)) apply(action);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { run.stderr = (run.stderr + chunk).slice(-4000); });
    child.stdin.on('error', () => { /* The process may exit before reading its input. */ });
    if (stdin != null) child.stdin.end(stdin); else child.stdin.end();

    let finished = false;
    const finish = async (code, spawnError) => {
      if (finished) return;
      finished = true;
      if (buffer.trim()) for (const action of parseLine(chat.agent, buffer)) apply(action);
      buffer = '';
      flush();
      if (run.stopped) {
        addMessage(message('system', 'The run was stopped.'));
      } else if (spawnError) {
        addError(`Could not start ${LABELS[chat.agent]}: ${spawnError.message}`);
      } else if (code !== 0 && !run.failed && !(run.gotResult && code === null)) {
        const detail = shorten(run.stderr.trim().split('\n').slice(-5).join(' '), 600);
        addError(`${LABELS[chat.agent]} exited with code ${code}${detail ? `: ${detail}` : '.'}`);
      }
      if (!run.failed && !run.stopped && code === 0) {
        chat.contextHash = contextHash;
        try { await onSuccess?.(); } catch (error) { addError(error.message); }
      }
      save();
      runs.delete(chatId);
      if (run.killTimer) clearTimeout(run.killTimer);
      emit({ chatId, type: 'done', ok: !run.stopped && !run.failed && code === 0, ...(typeof run.costUsd === 'number' ? { costUsd: run.costUsd } : {}) });
    };
    child.on('error', (error) => finish(null, error));
    child.on('close', (code) => finish(code));
    return { ok: true };
  }

  function kill(run, signal) {
    const { child } = run;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    try {
      if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, signal);
      else child.kill(signal);
    } catch {
      try { child.kill(signal); } catch { /* Already gone. */ }
    }
  }

  function stop(chatId) {
    const run = runs.get(chatId);
    if (!run) return { ok: true };
    run.stopped = true;
    kill(run, 'SIGTERM');
    run.killTimer = setTimeout(() => kill(run, 'SIGKILL'), 3000);
    run.killTimer.unref?.();
    return { ok: true };
  }

  function stopAll() {
    for (const run of runs.values()) {
      run.stopped = true;
      kill(run, 'SIGTERM');
    }
  }

  return { send, stop, stopAll, isRunning };
}

module.exports = {
  parseClaudeEvent, parseCodexEvent, parseGeminiEvent, parseLine, buildCommand, modelArgs, createRunner,
};
