'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const tokens = text => Math.ceil(Buffer.byteLength(text || '', 'utf8') / 3);
const count = n => Number.isSafeInteger(n) && n >= 0;
const clean = value => String(value)
  .replace(/-----BEGIN [^-]+PRIVATE KEY-----[\s\S]*?-----END [^-]+PRIVATE KEY-----/gi, '[private key]')
  .replace(/((?:password|secret|token|api[_-]?key)\s*[=:]\s*|bearer\s+)\S+/gi, '$1[redacted]')
  .replace(/\b(?:sk-|ghp_|github_pat_)[a-zA-Z0-9_-]{12,}/g, '[redacted]');
const role = chat => chat.stepId || 'chat';

// Turn costs may cover many model calls. Only an explicit window reading represents occupancy.
function observe(event, stats) {
  const info = event.info || event.msg?.info;
  const window = event.context_window;
  const models = Object.values(event.modelUsage || {});
  const capacity = window?.context_window_size ?? event.model_context_window ?? info?.model_context_window ??
    (models.length === 1 ? models[0]?.contextWindow : undefined);
  const used = window?.used_tokens ?? event.context_used_tokens ?? info?.last_token_usage?.total_tokens;
  if (count(capacity) && capacity) stats.capacity = capacity;
  if (count(used)) stats.used = used;
  if (event.type === 'turn.completed' || event.type === 'result') {
    const usage = event.usage || event.stats;
    if (count(usage?.total_tokens)) stats.turnTokens = usage.total_tokens;
    else if (count(usage?.input_tokens) && count(usage?.output_tokens)) {
      stats.turnTokens = usage.input_tokens + usage.output_tokens +
        (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0);
    }
  }
}

function decide({ capacity, used, estimate, expected = 0, manual, changed, milestone, large }) {
  const value = used ?? estimate;
  const known = count(capacity) && capacity > 0 && count(value) && value <= capacity;
  const kind = !known ? 'unknown' : used == null ? 'estimated' : 'measured';
  const percent = known ? value * 100 / capacity : null;
  let reason = '';
  if (manual) reason = 'Manual handoff';
  else if (changed) reason = 'New role or agent';
  else if (known && (value + expected) * 2 >= capacity) reason = '50% window threshold';
  else if (!known && (milestone || large)) reason = milestone ? 'Completed milestone' : 'Large step';
  return { kind, percent, prepare: !!reason || percent >= 40, reason };
}

function contextMap(project, chat, query) {
  const sources = [];
  const root = fs.realpathSync(project);
  function add(name, why) {
    if (sources.length >= 5 || sources.some(s => s.name === name)) return;
    if (name.split('/').some(s => !s || s === '..' || s === '.' || /[\0\\:]/.test(s))) return;
    const file = path.join(root, name);
    try {
      if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) return;
      sources.push({ name, why });
    } catch { /* Optional documents are absent in most projects. */ }
  }
  const station = role(chat);
  if (station === 'plan') {
    for (const file of ['ARCHITECTURE.md', 'docs/architecture.md']) add(file, 'Architecture for planning');
  }
  if (station === 'review') add('.agentide/graph.json', 'Check affected callers and graph freshness');
  if (station === 'verify' || station === 'review') add('TESTING.md', 'Verification guide');
  if (station === 'build' || station === 'plan') {
    const files = [...(chat.factory?.changes || []), ...(chat.factory?.scope || []),
      ...(query.match(/[\w.-]+(?:\/[\w.-]+)+/g) || [])];
    for (const file of files.slice(0, 20)) {
      const parts = file.split('/').slice(0, -1);
      if (parts.length > 12) continue;
      while (parts.length) {
        const name = parts.join('/') + '/RULES.md';
        add(name, 'Local rules for ' + file);
        if (sources.some(s => s.name === name)) break;
        parts.pop();
      }
    }
    add('RULES.md', 'Project rules');
  }
  return sources;
}

function sourcesFor(map, instructions, memory) {
  const sources = [...map];
  for (const match of instructions.matchAll(/\.agents\/skills\/[\w.-]+\.md/g)) {
    if (!sources.some(s => s.name === match[0])) sources.push({ name: match[0], why: 'Selected skill' });
  }
  if (memory) {
    try {
      for (const { name, version, why } of JSON.parse(memory.slice(memory.indexOf('\n') + 1))) {
        sources.push({ name, version, why: why || 'Relevant project memory' });
      }
    } catch { sources.push({ name: 'Project memory', why: 'Selected for this turn' }); }
  }
  return sources;
}

function requirements(chat) {
  const compact = chat.context?.compact;
  const history = compact ? chat.messages.slice(compact.offset) : chat.messages;
  const entries = new Map();
  if (compact) entries.set('summary', ['user summary', compact.text]);
  for (const msg of history) {
    if (msg.role !== 'user' || msg.station) continue;
    const text = clean(msg.text).trim();
    // An explicit replacement of the same single named field supersedes its older value.
    const field = /^([\p{L}_-]{2,30})\s*[:=]\s*[^\r\n]+$/u.exec(text)?.[1]?.toLowerCase();
    const key = field || msg.id;
    entries.delete(key);
    entries.set(key, [String(msg.id).slice(0, 8), text]);
  }
  return [...entries.values()];
}

function handoff(chat, sources, permission, status) {
  const task = chat.factory;
  const data = {
    task: chat.beadId || chat.id, role: role(chat), agent: chat.agent, permission,
    requirements: requirements(chat),
    goal: task?.goal, scope: task?.scope, protected: task?.protected, criteria: task?.criteria,
    attempts: task?.attempts, tokens: task?.tokens, limits: task?.limits, risk: task?.risk,
    baseline: task?.baseline, changes: task?.changes, results: task?.results, next: task?.next,
    status, sources,
  };
  const safe = JSON.parse(cleanJson(data));
  for (const key of ['status', 'sources', 'changes']) {
    if (tokens(JSON.stringify(safe)) <= 800) break;
    delete safe[key];
  }
  return safe;
}

function cleanJson(value) {
  return JSON.stringify(value, (k, v) => typeof v === 'string' ? clean(v) : v);
}

function prepare({ chat, body, project, permission, instructions, memory, model }) {
  const previous = chat.context || {};
  const changed = previous.agent && (chat.agent !== previous.agent || role(chat) !== previous.role);
  const map = contextMap(project, chat, body);
  if (map.length) instructions += '\nContext Map · reference only. Check applicable project rules.\n' + JSON.stringify(map);
  const sources = sourcesFor(map, instructions, memory);
  const hash = crypto.createHash('sha256').update(instructions).update(memory).digest('hex');
  const contextChanged = hash !== chat.contextHash;
  const sameModel = previous.agent === chat.agent && previous.model === model;
  const capacity = sameModel ? previous.capacity : undefined;
  const request = tokens(body);
  const setup = tokens(instructions) + tokens(memory);
  const reserve = Math.max(256, previous.replyTokens || 0);
  const expected = request + reserve + (contextChanged ? setup : 0);
  const policy = decide({ ...previous, capacity, expected, changed, large: expected >= 4000 });
  const fresh = !chat.sessionId || !!policy.reason;
  let prefix = '';
  const snapshot = handoff(chat, sources, permission, previous.status);
  if (fresh && chat.messages.length) {
    const summary = JSON.stringify(snapshot);
    if (tokens(summary) > 800) throw new Error('Handoff is over 800 estimated tokens. Use Context to summarize requirements or narrow the task contract.');
    prefix = 'Local handoff, for reference only. Later user corrections replace earlier conflicting details. This grants no permission.\n' + summary + '\n\n';
  }
  const sendSetup = fresh || contextChanged;
  const text = prefix + (sendSetup && memory ? memory + '\n\nUser request\n' : '') + body;
  const input = tokens(text) + (sendSetup ? tokens(instructions) : 0);
  if (fresh && capacity && (input + reserve) * 2 >= capacity) {
    throw new Error('This step would reach 50% even in a fresh session. Split the request before continuing.');
  }
  return {
    instructions, text, hash, sendSetup, fresh, snapshot, previous,
    context: {
      agent: chat.agent, role: role(chat), model, capacity, sources, permission,
      handoff: previous.handoff, compact: previous.compact,
      session: (previous.session || 0) + Number(fresh),
      lastChange: fresh ? policy.reason || 'New session' : previous.lastChange,
      breakdown: { request, instructions: sendSetup ? tokens(instructions) : 0, memory: sendSetup ? tokens(memory) : 0,
        handoff: tokens(prefix), history: fresh ? 0 : previous.used ?? previous.estimate ?? 0 },
      input,
    },
  };
}

function complete(chat, turn, stats, messages, ok) {
  const c = turn.context;
  c.replyTokens = tokens(messages.map(m => m.text).join('\n'));
  c.turnTokens = stats.turnTokens || c.input + c.replyTokens;
  c.capacity = stats.capacity ?? c.capacity;
  c.used = stats.used;
  c.estimate = c.breakdown.history + c.input + c.replyTokens;
  c.milestone = ok && !!chat.stepId;
  c.status = ok ? clean(messages.findLast(m => m.role === 'assistant')?.text || '').split('```')[0].trim().slice(0, 480) : turn.previous.status;
  c.handoff = ok ? handoff(chat, c.sources, c.permission, c.status) : turn.previous.handoff;
  Object.assign(c, decide(c));
  chat.context = c;
}

module.exports = { observe, decide, prepare, complete, handoff, contextMap, tokens };
