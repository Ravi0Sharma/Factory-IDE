'use strict';

// Plain JSON owned by the main process. A chat session is deliberately not a unit of accounting.
const { permissions } = require('./factory');
const { runChecks } = require('./factory-verify');

function limits(contract, config) {
  const budget = contract.budget || {};
  for (const [key, min] of [['max_minutes', 1], ['max_tokens', 1], ['max_retries', 0]]) {
    if (budget[key] != null && (!Number.isSafeInteger(budget[key]) || budget[key] < min)) {
      throw new Error('Invalid task budget: ' + key);
    }
  }
  return {
    minutes: Math.min(config.taskBudget?.maxMinutes ?? 30, budget.max_minutes ?? Infinity),
    tokens: Math.min(config.taskBudget?.maxTokens ?? 60000, budget.max_tokens ?? Infinity),
    attempts: Math.min(3, config.maxRepairAttempts ?? 3, budget.max_retries ?? Infinity),
    repeat: Math.min(2, config.pauseAfterSameErrorWithoutProgress ?? 2),
  };
}

function createRun(contract, config) {
  return {
    contract: structuredClone(contract), mode: config.mode, limits: limits(contract, config),
    startedAt: Date.now(), attempts: 0, tokens: 0, station: 'plan', reason: '',
    results: [], history: [], errors: [], changes: [], buildOK: false,
  };
}

function record(run, station, detail = {}) {
  run.station = station;
  run.history.push({ at: Date.now(), station, version: run.version, fingerprint: run.fingerprint, ...detail });
}

function invalidate(run) {
  run.results = [];
  run.review = run.approval = null;
  run.riskPending = false;
  run.reason = '';
  run.buildOK = false;
}

function renewContract(run, contract, config) {
  if (run.busy) throw new Error('Wait for the current station.');
  const updated = limits(contract, config);
  invalidate(run);
  Object.assign(run, { contract: structuredClone(contract), mode: config.mode, limits: updated,
    assessment: null, version: null, fingerprint: null });
  record(run, 'plan', { contract: run.contract });
}

function budgetStop(run) {
  if (Date.now() >= run.startedAt + run.limits.minutes * 60000) return 'Task time budget exhausted.';
  if (run.tokens >= run.limits.tokens) return 'Task token budget exhausted.';
  return '';
}

function transition(config, from, to, { approved, plan } = {}) {
  let reason = '';
  if (plan && !['triage', 'plan'].includes(to)) reason = 'Leave Plan mode before continuing.';
  else if (config.mode === 'Assisted' && from !== to && approved !== true) reason = 'Confirm transition to ' + to + '.';
  else if ((to === 'human' || from === 'human') && !approved) reason = 'Human approval required.';
  return { allowed: !reason, reason };
}

function repairStop(run) {
  if (!run.repairFrom) return '';
  const count = run.errors.slice(-run.limits.repeat);
  if (count.length >= run.limits.repeat && count.every(e => e.key === count[0].key)) {
    return 'Repeated failure without progress. Inspect the error history.';
  }
  if (run.attempts >= run.limits.attempts) return 'Repair budget exhausted.';
  if (run.attempts >= run.repairLimit) return 'The workflow allows no more automatic repairs.';
  return '';
}

function beginBuild(run, config, options = {}) {
  const { allowed, reason } = permissions('build', options);
  const pending = { ...run, limits: limits(run.contract, config) };
  const stop = budgetStop(pending) || repairStop(pending) || (!allowed && reason)
    || transition(run, run.repairFrom || run.station, 'build', options).reason;
  if (stop) throw new Error(stop);
  if (run.busy) throw new Error('A station is already running.');
  if (run.repairFrom) run.attempts++;
  else run.feedback = '';
  invalidate(run);
  run.repairFrom = null;
  run.busy = 'build';
  run.mode = config.mode;
  run.limits = pending.limits;
  run.repairEdges = config.workflow?.edges?.filter(e => e.to === 'build' && e.when === 'repair');
  record(run, 'build', { attempts: run.attempts, contract: run.contract });
}

function finishBuild(run, { ok, tokens, assessment, version, fingerprint, changes }) {
  if (Number.isFinite(tokens) && tokens > 0) run.tokens += Math.ceil(tokens);
  invalidate(run);
  Object.assign(run, { busy: null, assessment, version, fingerprint, changes, buildOK: ok === true,
    riskPending: run.mode === 'Assisted' });
  if (!run.buildOK) run.reason = 'Build stopped or failed. Complete a new Build before Verify.';
  record(run, 'risk', { ok: run.buildOK, changes, assessment, tokens: run.tokens });
  return readyGate(run, { version, fingerprint });
}

function acceptRisk(run) {
  run.riskPending = false;
  record(run, 'risk', { approved: true });
}

function decision(next, reason) {
  return { ready: next === 'ready', next, reason };
}

function current(run, evidence) {
  return Boolean(run.version && run.fingerprint && evidence?.version === run.version &&
    evidence.fingerprint === run.fingerprint);
}

function readyGate(run, evidence = {}) {
  if (!run) return decision('paused', 'Missing Factory verification.');
  if (run.busy) return decision('paused', run.busy + ' is still running.');
  const assessment = run.assessment;
  if (assessment?.violations?.length) {
    return decision('paused', 'Protected or outside approved scope: ' + assessment.violations.join(', '));
  }
  if (assessment?.uncertain) return decision('paused', assessment.reasons?.join(' ') || 'Resolve uncertain risk.');
  if (evidence.plan) return decision('paused', 'Leave Plan mode before continuing.');
  const exhausted = budgetStop(run);
  if (exhausted && run.station !== 'ready') return decision('paused', exhausted);
  if (!run.buildOK) return decision('build', run.reason || 'Start Build.');
  if (!current(run, evidence)) return decision('paused', 'Files or approved rules changed. Reassess and verify again.');
  if (!assessment?.checks?.length) return decision('paused', 'No required checks configured.');
  if (run.riskPending) return decision('risk', 'Confirm the risk assessment.');
  if (run.repairFrom) {
    const stop = repairStop(run);
    return stop ? decision('paused', stop) : decision('build', run.feedback || 'Repair in Build.');
  }
  for (const id of assessment.checks) {
    const result = run.results.find(r => r.id === id);
    if (!result || result.status !== 'passed' || result.exitCode !== 0 || !current(run, result)) {
      return decision('verify', run.reason || (id + ': ' + (result?.status || 'verification required')));
    }
  }
  if (assessment.requiresReview && !(run.review?.ok && current(run, run.review))) {
    return decision('review', 'Independent review required.');
  }
  const human = run.approval?.ok && current(run, run.approval);
  const manual = [];
  for (const criterion of run.contract.done_when || []) {
    if (criterion?.check) {
      const id = assessment.checkAliases?.[criterion.check] || criterion.check;
      if (!assessment.checks.includes(id)) return decision('paused', 'Missing check for ' + criterion.check);
    } else manual.push(criterion?.name || criterion);
  }
  if (!human && manual.length) return decision('human', 'Confirm acceptance criteria: ' + manual.join(' · '));
  if (!human && (run.mode === 'Assisted' || assessment.requiresHuman || assessment.risk === 'high')) {
    return decision('human', 'Human approval of the verified change required.');
  }
  return decision('ready', 'All requirements satisfied.');
}

function failed(run, from, key, feedback) {
  run.repairFrom = from;
  run.repairLimit = run.repairEdges ? (run.repairEdges.find(e => e.from === from)?.limit ?? 0) : run.limits.attempts;
  run.errors.push({ key, feedback, attempt: run.attempts, version: run.version });
  run.feedback = feedback;
}

function updateStation(run, evidence) {
  const gate = readyGate(run, evidence);
  run.reason = gate.ready ? '' : gate.reason;
  record(run, gate.next, { reason: gate.reason });
  return gate;
}

async function verify(project, run, config, options = {}) {
  const policy = permissions('verify', options);
  if (!policy.allowed) throw new Error(policy.reason);
  const evidence = { version: run.version, fingerprint: options.approvedFingerprint, plan: options.plan };
  const gate = readyGate(run, evidence);
  if (gate.next !== 'verify') throw new Error(gate.reason);
  const { reason } = transition(run, 'risk', 'verify', options);
  if (reason) throw new Error(reason);
  run.busy = 'verify';
  run.results = [];
  run.review = run.approval = null;
  run.reason = '';
  record(run, 'verify', { checks: run.assessment.checks });
  try {
    run.results = await runChecks(project, run, config, options);
    const failure = run.results.find(r => r.status !== 'passed');
    if (failure?.status === 'failed') {
      failed(run, 'verify', failure.id + ' ' + failure.errorKey,
        failure.id + ' (' + failure.command.join(' ') + ')\n' + failure.summary);
    } else if (failure) run.reason = failure.id + ' ' + failure.status + ': ' + failure.summary;
    else run.feedback = '';
  } catch (error) {
    run.reason = error.message;
    const id = run.assessment.checks[0];
    run.results = [{ id, version: run.version, fingerprint: run.fingerprint, command: config.checks[id],
      status: options.signal?.aborted ? 'aborted' : 'environment', exitCode: null, summary: error.message }];
  } finally {
    run.busy = null;
    record(run, 'verify', { results: run.results, reason: run.reason });
  }
  evidence.plan ||= options.isPlan?.();
  return updateStation(run, evidence);
}

function review(run, evidence) {
  const gate = readyGate(run, evidence);
  if (gate.next !== 'review') throw new Error(gate.reason);
  const { reason } = transition(run, 'verify', 'review', evidence);
  if (reason) throw new Error(reason);
  const feedback = String(evidence.feedback || '').trim().slice(0, 1000);
  run.review = { ok: evidence.ok === true, feedback, version: run.version, fingerprint: run.fingerprint };
  record(run, 'review', run.review);
  if (!run.review.ok) failed(run, 'review', 'review ' + feedback, feedback || 'Review requested a change.');
  return updateStation(run, evidence);
}

function approve(run, evidence) {
  const gate = readyGate(run, evidence);
  if (gate.next !== 'human') throw new Error(gate.reason);
  run.approval = { ok: true, at: Date.now(), version: run.version, fingerprint: run.fingerprint };
  record(run, 'human', run.approval);
  return updateStation(run, evidence);
}

function nextTask(queue, tasks) {
  if (queue?.mode !== 'Autonomous' || queue.active !== true || queue.paused || queue.plan || queue.busy ||
      queue.environmentError || !(queue.tokens < queue.maxTokens) ||
      !(Date.now() < queue.startedAt + queue.maxMinutes * 60000)) return null;
  return tasks.find(t => t.approved === true && !t.archived && !t.blockedBy?.length && !t.blocked &&
    !t.paused && !t.running && !t.completed && (!t.column || ['intake', 'triage'].includes(t.column))) || null;
}

module.exports = {
  createRun, renewContract, beginBuild, finishBuild, acceptRisk, transition,
  verify, readyGate, review, approve, nextTask,
};
