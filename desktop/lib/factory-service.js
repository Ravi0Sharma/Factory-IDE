'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const { writeJson } = require('./store');
const { checkId } = require('./beads');
const configFile = require('./factory-config');
const policy = require('./factory');
const engine = require('./factory-run');
const { editInstructions, applyEdits } = require('./factory-edits');

const digest = value => crypto.createHash('sha256').update(value).digest('hex');
function load(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function createFactory({ store, beads, env, confirm, send, changed }) {
  const running = new Map();
  const root = p => fs.realpathSync(p);
  const dir = p => path.join(store.dir, 'factory', digest(root(p)));
  const approval = p => path.join(dir(p), 'approval.json');
  const current = p => load(approval(p));
  const plan = () => store.getSettings().permissionMode === 'plan';
  const key = chat => chat.beadId ? 'bead-' + checkId(chat.beadId) : 'chat-' + chat.id;
  const file = (p, chat) => path.join(dir(p), key(chat) + '.json');
  const read = (p, chat) => load(file(p, chat));
  const save = (p, task) => writeJson(file(p, task), task);
  const busy = p => running.has(root(p));
  function quiet(p) {
    if (busy(p)) throw new Error('Another Factory operation is in progress in this workspace.');
  }
  async function exclusive(p, fn) {
    quiet(p);
    const id = root(p);
    const controller = new AbortController();
    running.set(id, controller);
    try { return await fn(controller.signal); }
    finally { running.delete(id); }
  }
  async function get(p) {
    const config = configFile.loadConfig(p);
    const approved = current(p);
    return { config, templates: configFile.templates(p), active: !!approved &&
      approved.fingerprint === await policy.fingerprint(p, config) };
  }
  function simulate(p, config, paths) {
    configFile.validateConfig(config);
    if (!Array.isArray(paths) || paths.length > 10000 || paths.some(item => typeof item !== 'string')) throw new Error('Expected file names.');
    const result = policy.assess(config, paths);
    return { ...result, route: configFile.route(config, result.risk, result.requiresReview) };
  }
  function configure(p, config, activate) {
    return exclusive(p, async () => {
      if (plan()) throw new Error('Leave Plan mode before saving Factory rules.');
      config = configFile.saveConfig(p, config);
      if (!activate) return get(p);
      const fingerprint = await policy.fingerprint(p, config);
      const manifest = load(path.join(p, config.cwd, 'package.json'));
      const detail = Object.entries(config.checks).map(([id, argv]) => {
        const name = argv.at(-1);
        return id + ' · ' + argv.join(' ') + '\n' + ['pre' + name, name, 'post' + name]
          .map(k => manifest?.scripts?.[k] ? k + ' = ' + manifest.scripts[k] : '').filter(Boolean).join('\n');
      }).join('\n\n');
      if (!await confirm('Approve ' + config.mode + ' checks locally?', p + ' · ' + config.cwd + '\n\n' + detail +
          '\n\nOnly approve trusted code. Checks run in a temporary copy with your OS permissions and network access.')) {
        throw new Error('Rules saved. Command approval cancelled.');
      }
      if (plan() || fingerprint !== await policy.fingerprint(p, config)) throw new Error('Rules or scripts changed. Review again.');
      writeJson(approval(p), { fingerprint, config, approvedAt: Date.now() });
      return get(p);
    });
  }

  async function live(p, approved = current(p)) {
    const [snapshot, fingerprint] = await Promise.all([policy.inventory(p), policy.fingerprint(p, approved.config)]);
    if (snapshot.incomplete) throw new Error('Incomplete file inventory. ' + snapshot.reasons.join(' '));
    if (fingerprint !== approved.fingerprint) throw new Error('Factory rules or npm scripts changed. Review and activate again.');
    return { version: snapshot.version, fingerprint, snapshot, plan: plan() };
  }
  function gate(task, state) {
    if (!task) return { ready: false, reason: 'Approve a task contract and run Build first.' };
    if (task.pending) return { ready: false, reason: 'Interrupted ' + task.pending + '. Inspect the workspace and resume.' };
    if (task.block) return { ready: false, reason: task.block };
    return engine.readyGate(task.run, state);
  }
  async function assertReady(p, id) {
    if (!current(p)) return;
    quiet(p);
    const result = gate(read(p, { beadId: id }), await live(p));
    if (!result.ready) throw new Error(result.reason || 'Factory verification is required.');
  }
  async function list(p) {
    const rows = await beads.list(p);
    if (!current(p)) return rows;
    let state, reason;
    if (rows.some(row => row.column === 'ready')) {
      try { state = await live(p); } catch (error) { reason = error.message; }
    }
    for (const row of rows) {
      const task = read(p, { beadId: row.id });
      if (task) {
        const { run } = task;
        row.factory = [task.pending || run.station, run.assessment?.risk, task.block || run.reason].filter(Boolean).join(' · ');
      }
      if (row.column !== 'ready') continue;
      const decision = reason ? { reason } : gate(task, state);
      if (!decision.ready) {
        row.column = 'review';
        row.status = 'in-progress';
        row.factory = 'Closed outside verification · ' + decision.reason;
        row.diverged = true;
      }
    }
    return rows;
  }
  const lookup = (p, id) => {
    const chat = store.getChat(p, id);
    if (!chat) throw new Error('Chat not found.');
    return chat;
  };
  async function inspect(p, id) {
    const approved = current(p);
    if (!approved) return null;
    const task = id && read(p, lookup(p, id));
    const { config } = approved;
    const info = { mode: config.mode, queue: queues.get(p)?.active, defaults: config.taskBudget };
    if (!task) return info;
    let decision;
    try { decision = gate(task, await live(p, approved)); }
    catch (error) { decision = { reason: error.message, ready: false }; }
    return { ...info, decision, run: task.run, pending: task.pending, next: task.next, edits: task.edits,
      chatId: task.id, queued: task.queued, busy: busy(p) };
  }
  function prompt(p, chat) {
    if (!current(p)) return null;
    const task = read(p, chat);
    const base = 'Factory manages the board. Stay read-only. Never change task status, write files or execute project scripts.';
    if (!task) return base + ' Clarify the task and suggest scope and acceptance criteria for a contract.';
    const run = task.run;
    const policyText = task.pending === 'build' ? editInstructions :
      task.pending === 'review' ? 'Assess the contract against the edits and checks. End with [[approved]] or [[changes-needed]] on a separate line.' :
      'Propose a short implementation plan with testable milestones.';
    return [base, policyText, 'Approved task contract: ' + JSON.stringify(run.contract),
      task.plan && 'Plan: ' + task.plan, run.feedback && 'Previous failure: ' + run.feedback,
      task.pending === 'review' && JSON.stringify({ changes: run.changes, results: run.results.map(r => [r.id, r.status, r.summary]) }),
    ].filter(Boolean).join('\n');
  }
  function contract(p, chat, input, approved) {
    if (!input || typeof input.goal !== 'string' || !input.goal.trim() || input.goal.length > 4000 ||
        !Array.isArray(input.scope) || !input.scope.length || !Array.isArray(input.protected) ||
        [...input.scope, ...input.protected].some(s => typeof s !== 'string' || !s.trim() || s.includes('..') || s.startsWith('/')) ||
        !Array.isArray(input.done_when) || !input.done_when.length ||
        input.done_when.some(x => typeof x === 'string' ? !x.trim() : !Object.hasOwn(approved.config.checks, x?.check))) {
      throw new Error('Specify goal, allowed project paths and evidence for each acceptance criterion.');
    }
    const task = read(p, chat) || { id: chat.id, beadId: chat.beadId, edits: [] };
    const { config } = approved;
    if (task.run) engine.renewContract(task.run, input, config);
    else task.run = engine.createRun(input, config);
    task.id = chat.id;
    task.approval = approved.fingerprint;
    task.pending = task.block = task.plan = null;
    task.queued = config.mode === 'Autonomous';
    task.next = configFile.route(config, 'low').includes('plan') ? 'plan' : 'build';
    save(p, task);
  }

  const queues = new Map();
  async function agentTurn(p, task, config, stage, signal) {
    const chat = lookup(p, task.id);
    const node = config.workflow.nodes.find(n => n.id === stage);
    task.agent ??= chat.agent;
    const agent = node.agent || task.agent;
    if (config.mode === 'Autonomous' && agent !== 'codex') throw new Error('Queue paused. This CLI has no enforced read-only adapter.');
    if (chat.agent !== agent || chat.stepId !== stage) chat.sessionId = null;
    chat.agent = agent;
    chat.stepId = stage;
    chat.factory = { station: stage, skills: node.skills || [], goal: task.run.contract.goal,
      scope: task.run.contract.scope, protected: task.run.contract.protected, done_when: task.run.contract.done_when,
      limits: task.run.limits, lines: task.run.assessment?.lines || [], risk: task.run.assessment?.risk, attempts: task.run.attempts,
      tokens: task.run.tokens, next: task.next, changes: task.run.changes, results: task.run.results.map(r => [r.id, r.status]) };
    store.saveChat(p, chat);
    const start = chat.messages.length;
    const text = stage === 'review' ? 'Review the verified change independently.' :
      stage === 'plan' ? 'Plan the approved task.' : task.run.feedback ? 'Repair the reported failure.' : 'Implement the approved plan.';
    const result = await send(p, chat.id, text, signal);
    const saved = lookup(p, chat.id);
    const messages = saved.messages.slice(start);
    const tokens = saved.context?.turnTokens || Math.ceil((prompt(p, saved).length + messages.reduce((n, m) => n + m.text.length, 0)) / 3);
    task.run.tokens += tokens;
    const queue = queues.get(p);
    if (queue?.active) queue.tokens += tokens;
    if (!result.ok || !messages.some(m => m.role === 'assistant') || signal.aborted) {
      throw new Error(result.error || 'Agent stopped or failed.');
    }
    return messages.findLast(m => m.role === 'assistant').text;
  }

  async function build(p, task, approved, before, signal) {
    const { run } = task;
    const { config } = approved;
    task.baseline ??= before.snapshot;
    engine.beginBuild(run, config, { approved: true, plan: plan(), unattended: config.mode === 'Autonomous',
      enforced: (config.workflow.nodes.find(n => n.id === 'build').agent || task.agent || lookup(p, task.id).agent) === 'codex' });
    save(p, task);
    let ok = false;
    try {
      const reply = await agentTurn(p, task, config, 'build', signal);
      const now = await live(p, approved);
      if (now.version !== before.version || signal.aborted || plan()) throw new Error('Workspace or permission changed during Build.');
      if (run.tokens >= run.limits.tokens || Date.now() >= run.startedAt + run.limits.minutes * 60000) throw new Error('Task budget exhausted.');
      const protectedPaths = [...run.contract.protected, ...(config.protected || [])];
      task.edits.push(...applyEdits(p, { ...run.contract, protected: protectedPaths }, reply));
      ok = true;
    } finally {
      const after = await policy.inventory(p);
      const delta = policy.compare(task.baseline, after);
      const assessment = policy.assess(config, delta.changes, { ...delta, contract: run.contract });
      engine.finishBuild(run, { ok, changes: delta.changes, version: after.version, fingerprint: approved.fingerprint, assessment });
    }
  }

  async function runStage(p, task, approved, stage, state, signal) {
    const { config, fingerprint } = approved;
    const { run } = task;
    if (state.plan || plan()) throw new Error('Leave Plan mode before running Factory.');
    if (signal.aborted) throw new Error('Factory stopped.');
    if (task.approval !== fingerprint) throw new Error('Review your contract against the new rules before continuing.');
    if (task.beadId) {
      const bead = await beads.findBead(p, task.beadId);
      if (bead.blockedBy?.length || bead.archived || !bead.column) throw new Error('Resolve task dependencies or restore the task first.');
      if (stage === 'build' && bead.column !== 'working') await beads.moveBead(p, bead.id, bead.column, 'working');
      if (stage === 'review' && bead.column === 'working') await beads.moveBead(p, bead.id, 'working', 'review');
    }
    task.pending = stage;
    task.block = '';
    save(p, task);
    changed(task.id);
    try {
      if (stage === 'build') await build(p, task, approved, state, signal);
      else if (stage === 'plan' || stage === 'review') {
        const reply = await agentTurn(p, task, config, stage, signal);
        const after = await live(p, approved);
        if (state.version !== after.version) throw new Error('Read-only station changed the workspace. Review changes.');
        if (stage === 'plan') task.plan = reply.slice(0, 3000);
        else engine.review(run, { ...after, approved: true, ok: /(?:^|\n)\[\[approved\]\]\s*$/.test(reply), feedback: reply });
      } else if (stage === 'risk') engine.acceptRisk(run);
      else if (stage === 'verify') {
        await engine.verify(p, run, config, { env, isPlan: plan, plan: plan(), approved: true, approvedFingerprint: fingerprint, signal,
          logDir: path.join(dir(p), 'logs', key(task)) });
      } else if (stage === 'human') engine.approve(run, { ...state, approved: true });
      else throw new Error('Unknown Factory station.');
      task.next = engine.readyGate(run, await live(p, approved)).next;
    } catch (error) {
      task.block = error.message;
      throw error;
    } finally {
      task.pending = null;
      save(p, task);
    }
  }
  async function advance(p, task, approved, signal, action, version) {
    const { run } = task;
    const assisted = approved.config.mode === 'Assisted';
    const queue = queues.get(p);
    while (true) {
      const state = await live(p, approved);
      const next = task.next;
      if (plan() || signal.aborted) throw new Error('Factory paused.');
      if (next === 'ready') {
        const decision = gate(task, state);
        if (!decision.ready) throw new Error(decision.reason);
        if (task.beadId) {
          const row = await beads.findBead(p, task.beadId);
          if (!row.blockedBy?.length && row.column !== 'ready') await beads.moveBead(p, row.id, row.column, 'ready');
        }
        break;
      }
      if (!next || next === 'paused' || (next === 'human' && action !== 'human') || (assisted && !action)) break;
      if (next === 'human' && state.version !== version) throw new Error('The reviewed change has expired.');
      if (next !== 'plan' && next !== 'build' && engine.readyGate(run, state).next !== next) throw new Error('Review the latest Factory report first.');
      if (run.tokens >= run.limits.tokens || Date.now() >= run.startedAt + run.limits.minutes * 60000) throw new Error('Task budget exhausted.');
      if (queue?.active && (queue.tokens >= queue.maxTokens || Date.now() >= queue.startedAt + queue.maxMinutes * 60000)) {
        queue.paused = true;
        throw new Error('Queue budget exhausted.');
      }
      await runStage(p, task, approved, next, state, signal);
      action = null;
      if (task.next === next || queue?.paused) break;
    }
  }
  async function execute(p, chat, action, data = {}) {
    const approved = current(p);
    if (!approved) throw new Error('Activate Factory first.');
    try {
      await exclusive(p, async signal => {
        if (plan()) throw new Error('Leave Plan mode before starting Factory.');
        await live(p, approved);
        if (action === 'contract') {
          const previous = read(p, chat);
          if (previous?.pending) {
            previous.run.busy = null;
            previous.run.buildOK = false;
            previous.pending = null;
            save(p, previous);
          }
          contract(p, chat, data, approved);
          if (approved.config.mode !== 'Factory') return;
        }
        const task = read(p, chat);
        if (!task || task.id !== chat.id || task.pending) throw new Error('Open the task chat and review its contract.');
        if (action !== 'contract' && (action !== task.next || task.block)) throw new Error(task.block || 'Refresh the Factory report.');
        task.queued = false;
        save(p, task);
        await advance(p, task, approved, signal, action, data.version);
      });
    } finally { changed(chat.id); }
    return { ok: true };
  }

  async function queue(p, enable) {
    if (!enable) {
      const existing = queues.get(p);
      if (existing) { existing.active = false; existing.paused = true; }
      return { ok: true };
    }
    quiet(p);
    const approved = current(p);
    if (approved?.config.mode !== 'Autonomous' || plan()) throw new Error('Activate Autonomous and leave Plan mode.');
    const q = { mode: 'Autonomous', active: true, tokens: 0, startedAt: Date.now(), ...approved.config.taskBudget };
    queues.set(p, q);
    try {
      while (q.active && !q.paused && !plan()) {
        const tasks = store.listChats(p).filter(c => read(p, c)?.queued && read(p, c).id === c.id);
        const rows = tasks.some(t => t.beadId) ? await beads.list(p) : [];
        const candidates = tasks.map(chat => {
          const row = rows.find(b => b.id === chat.beadId);
          return { ...row, chat, approved: !chat.beadId || !!row?.column };
        });
        const candidate = engine.nextTask(q, candidates);
        if (!candidate) break;
        await execute(p, candidate.chat, 'plan');
        const result = read(p, candidate.chat).run;
        if (result.results.some(r => ['environment', 'timeout', 'missing'].includes(r.status))) q.paused = true;
      }
    } finally { q.active = false; }
    return { ok: true };
  }

  return { current, get, simulate, configure, assertReady, list, inspect, prompt, busy, queue,
    stop(p) { running.get(root(p))?.abort(); },
    action: (p, id, action, data) => execute(p, lookup(p, id), action, data) };
}

module.exports = { createFactory };
