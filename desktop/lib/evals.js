'use strict';

// Each pair has one immutable setup so the two variants cannot silently diverge.
function label(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 200) throw new Error('Enter all experiment labels.');
  return value.trim();
}

function integer(n, min = 0, max = 1e9) {
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error('Invalid experiment count or threshold.');
  return n;
}

function createExperiment(data) {
  return {
    skill: label(data.skill), model: label(data.model), budget: integer(data.budget, 1),
    minPass: integer(data.minPass, 0, 100), maxCost: integer(data.maxCost, 1, 1000),
    pairs: [], created: new Date().toISOString(),
  };
}

function observation(row, budget) {
  if (typeof row?.passed !== 'boolean') throw new Error('Record whether each variant passed.');
  return {
    passed: row.passed, tokens: integer(row.tokens, 1, budget), seconds: integer(row.seconds),
    repairs: integer(row.repairs), missed: integer(row.missed), alarms: integer(row.alarms),
  };
}

function recordPair(experiment, data) {
  const task = label(data.task), baseline = label(data.baseline);
  const holdout = data.holdout === true;
  if (experiment.pairs.some(pair => pair.task === task && pair.holdout !== holdout)) {
    throw new Error('Use different tasks for development and held-out evaluation.');
  }
  experiment.pairs.push({ task, baseline, holdout, recorded: new Date().toISOString(),
    without: observation(data.without, experiment.budget), with: observation(data.with, experiment.budget) });
}

function compare(experiment, holdout) {
  const pairs = experiment.pairs.filter(pair => pair.holdout === holdout);
  if (!pairs.length) return null;
  const sets = new Map();
  for (const pair of pairs) {
    const key = JSON.stringify([pair.task, pair.baseline]);
    sets.set(key, (sets.get(key) || 0) + 1);
  }
  function summarize(variant) {
    const samples = pairs.map(pair => pair[variant]);
    const sum = key => samples.reduce((n, sample) => n + Number(sample[key]), 0);
    return { passRate: 100 * sum('passed') / samples.length, misses: sum('missed'), falseAlarms: sum('alarms'),
      repairs: sum('repairs'), seconds: sum('seconds'), tokens: sum('tokens') };
  }
  const control = summarize('without'), trial = summarize('with');
  const repeated = [...sets.values()].every(count => count >= 2);
  const acceptable = trial.passRate >= experiment.minPass && trial.passRate >= control.passRate &&
    trial.misses <= control.misses && trial.falseAlarms <= control.falseAlarms &&
    trial.tokens * 100 <= control.tokens * experiment.maxCost;
  const improvement = trial.passRate > control.passRate || trial.misses < control.misses ||
    trial.falseAlarms < control.falseAlarms || trial.tokens < control.tokens;
  return { count: pairs.length, control, trial, repeated, acceptable, improvement };
}

function report(experiment) {
  const development = compare(experiment, false), holdout = compare(experiment, true);
  const candidate = [development, holdout].every(group => group?.repeated && group.acceptable && group.improvement);
  return { ...experiment, development, holdout, candidate };
}

module.exports = { createExperiment, recordPair, report };
