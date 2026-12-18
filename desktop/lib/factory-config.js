'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { isAgent } = require('./agents');

const stages = ['triage', 'plan', 'build', 'risk', 'verify', 'review', 'human', 'ready'];
const risks = ['low', 'medium', 'high'];
const limit = 256 * 1024;
const context = {
  prepareAtPercent: 40, handoffAtPercent: 50, handoffTargetTokens: 800,
  unknownUsage: 'handoffAtMilestone', skillLoading: 'onDemand',
};
const policies = { sessionPolicy: 'hybrid', newSessionOnRoleChange: true, newSessionOnAgentChange: true };

function workflow() {
  const edges = [];
  function link(from, to, when = 'pass') { edges.push({ from, to, when }); }
  link('triage', 'plan');
  link('plan', 'build');
  link('build', 'risk');
  link('risk', 'verify');
  link('verify', 'review', 'review');
  for (const from of ['verify', 'review']) {
    link(from, 'human', 'high');
    link(from, 'ready', 'notHigh');
    edges.push({ from, to: 'build', when: 'repair', limit: 3 });
  }
  link('human', 'ready');
  return { ...policies, defaultView: 'list', nodes: stages.map((id) => ({ id })), edges };
}

function check(valid, error) {
  if (!valid) throw new Error(error);
}

function templates(project) {
  const has = (file) => fs.lstatSync(path.join(project, file), { throwIfNoEntry: false });
  const desktop = has('desktop')?.isDirectory() && has('desktop/main.js')?.isFile();
  const line = (name, risk, ...paths) => ({ name, risk, paths });
  function template(name, lines) {
    const electron = name === 'electron';
    const extra = electron ? 'smoke' : 'integration';
    const cwd = electron && desktop ? 'desktop' : '.';
    lines.push(line('Rules and scripts', 'high', '.agentide/**', 'package.json', 'package-lock.json'));
    if (cwd !== '.') {
      for (const rule of lines) rule.paths = rule.paths.map((file) => 'desktop/' + file);
      lines.at(-1).paths.push('.agentide/**', 'package.json', 'package-lock.json');
    }
    return {
      version: 1, template: name, cwd, mode: 'Factory', workflow: workflow(), context: { ...context },
      unmatched: 'high', checks: { unit: ['npm', 'test'], [extra]: ['npm', 'run', extra] },
      required: ['unit'], lines, fromMedium: [extra], review: 'medium', highRequiresHuman: true,
      maxRepairAttempts: 3, pauseAfterSameErrorWithoutProgress: 2, timeoutSeconds: 300,
      taskBudget: { maxMinutes: 30, maxTokens: 60000 }, autoMerge: false,
    };
  }
  return {
    electron: template('electron', [
      line('Style', 'low', 'renderer/style.css'), line('Interface', 'medium', 'renderer/board.js'),
      line('Agent runner', 'medium', 'lib/chat.js'), line('Electron', 'high', 'main.js', 'preload.js'),
    ]),
    backend: template('backend', [line('Backend', 'medium', 'backend/**', 'shared/api/**', 'server/**')]),
    frontend: template('frontend', [line('Frontend', 'medium', 'frontend/**', 'src/**', 'public/**')]),
    database: template('database', [line('Database', 'high', 'database/**', 'db/**', 'migrations/**')]),
    infrastructure: template('infrastructure', [line('Infrastructure', 'high', 'infra/**', '.github/workflows/**', 'Dockerfile')]),
  };
}

function defaultConfig(project) {
  const choices = templates(project);
  const names = new Set(fs.readdirSync(project));
  if (choices.electron.cwd === 'desktop' || names.has('main.js') || names.has('preload.js')) return choices.electron;
  for (const [name, files] of Object.entries({
    backend: ['backend', 'server'], frontend: ['frontend', 'src', 'public'],
    database: ['database', 'db', 'migrations'], infrastructure: ['infra', 'Dockerfile'],
  })) if (files.some((file) => names.has(file))) return choices[name];
  return choices.electron;
}

// Review takes precedence over risk routing. Repair edges are only followed on a failed check.
function route(config, risk, requiresReview = false) {
  const review = requiresReview || config.review === 'always' ||
    config.review === 'medium' && risk !== 'low' || config.review === 'high' && risk === 'high';
  const sequence = ['triage', 'plan', 'build', 'risk', 'verify'];
  if (review) sequence.push('review');
  if (risk === 'high') sequence.push('human');
  sequence.push('ready');
  const ids = ['triage'];
  while (ids.at(-1) !== 'ready') {
    const from = ids.at(-1);
    const outcome = from === 'verify' && review ? 'review' : risk === 'high' ? 'high' : 'notHigh';
    const candidates = config.workflow.edges.filter((edge) =>
      edge.from === from && (edge.when === 'pass' || edge.when === outcome));
    check(candidates.length === 1, 'Expected one ' + outcome + ' route from ' + from + '.');
    const to = candidates[0].to;
    check(to === sequence[ids.length], 'Invalid route from ' + from + '. Expected ' + sequence[ids.length] + ' before Ready.');
    ids.push(to);
  }
  return ids;
}

const numberIn = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const plain = (obj) => obj && typeof obj === 'object' && !Array.isArray(obj);
const label = (name) => typeof name === 'string' && name.trim() && name.length <= 160 && !/[\x00-\x1f]/.test(name);
const listOf = (list, test) => Array.isArray(list) && list.length <= 256 && list.every(test);

function validateWorkflow(config) {
  const { nodes, edges, defaultView } = config.workflow;
  check(['list', 'graph'].includes(defaultView), 'Unknown workflow view.');
  check(Array.isArray(nodes) && nodes.length === stages.length &&
    stages.every((id) => nodes.some((node) => node?.id === id)), 'Include every station exactly once.');
  for (const node of nodes) {
    check(node.agent == null || ['triage', 'plan', 'build', 'review'].includes(node.id) && isAgent(node.agent), 'Invalid station agent.');
    check(node.skills == null || listOf(node.skills, label), 'Invalid station skills.');
    for (const key of ['x', 'y']) check(node[key] == null || numberIn(node[key], 0, 2000), 'Invalid graph position.');
  }
  const seen = new Set();
  check(Array.isArray(edges) && edges.length <= 32, 'Invalid workflow connections.');
  for (const edge of edges) {
    const { from, to, when } = edge;
    check(stages.includes(from) && stages.includes(to) && from !== 'ready', 'Unknown connection or exit from Ready.');
    const key = from + '/' + when;
    check(!seen.has(key), 'Duplicate connection for ' + key + '.');
    seen.add(key);
    if (when === 'repair') {
      check(['verify', 'review'].includes(from) && to === 'build' && numberIn(edge.limit, 1, 3),
        'A repair must return from Verify or Review to Build with a limit of 1–3.');
    } else {
      const allowed = from === 'verify' ? ['review', 'high', 'notHigh'] :
        from === 'review' ? ['high', 'notHigh'] : ['pass'];
      check(allowed.includes(when), 'Invalid outcome for ' + from + '.');
    }
  }
  // Check all branches, including ones hidden by the current review policy.
  for (const risk of risks) for (const review of [false, true]) route({ ...config, review: 'never' }, risk, review);
}

function validateConfig(config) {
  check(plain(config) && config.version === 1 && plain(config.workflow), 'Expected Factory version 1.');
  check(['Factory', 'Assisted', 'Autonomous'].includes(config.mode), 'Unknown Factory mode.');
  check(['electron', 'backend', 'frontend', 'database', 'infrastructure'].includes(config.template), 'Unknown template.');
  check(['.', 'desktop'].includes(config.cwd), 'Choose the project root or desktop as the working directory.');
  check(['always', 'medium', 'high', 'never'].includes(config.review), 'Invalid review policy.');
  check(config.highRequiresHuman === true && config.unmatched === 'high' && config.autoMerge === false &&
    config.pauseAfterSameErrorWithoutProgress === 2, 'Locked safety settings have changed.');
  for (const [source, locked] of [[config.context, context], [config.workflow, policies]]) {
    for (const [key, value] of Object.entries(locked)) check(source?.[key] === value, 'Locked policy changed: ' + key);
  }
  check(numberIn(config.maxRepairAttempts, 0, 3) && numberIn(config.taskBudget?.maxMinutes, 1, 1440) &&
    numberIn(config.taskBudget?.maxTokens, 1, 10000000) && numberIn(config.timeoutSeconds, 1, 86400),
  'Check the timeout, repair limit and task budget.');
  check(plain(config.checks) && Object.keys(config.checks).length <= 64, 'Invalid checks.');
  for (const [id, args] of Object.entries(config.checks)) {
    check(/^[a-zA-Z][\w-]{0,63}$/.test(id) && !Object.hasOwn(Object.prototype, id), 'Invalid check name.');
    check(Array.isArray(args) && args[0] === 'npm' &&
      (args.length === 2 && args[1] === 'test' || args.length === 3 && args[1] === 'run' &&
      typeof args[2] === 'string' && /^[a-zA-Z0-9][\w:.-]{0,99}$/.test(args[2])),
    'Use npm test or npm run <script> for ' + id + '.');
  }
  const known = (id) => typeof id === 'string' && Object.hasOwn(config.checks, id);
  check(listOf(config.required, known) && config.required.length && listOf(config.fromMedium, known),
    'Choose at least one base check and use only defined check names.');
  if (config.template === 'electron' || config.cwd === 'desktop') {
    check(config.required.includes('unit') && config.fromMedium.includes('smoke') &&
      config.checks.unit.join(' ') === 'npm test' && config.checks.smoke.join(' ') === 'npm run smoke',
    'Electron requires npm test and, from Medium, npm run smoke.');
  }
  const names = new Set();
  check(Array.isArray(config.lines) && config.lines.length > 0 && config.lines.length <= 256, 'Define 1–256 lines.');
  for (const line of config.lines) {
    check(label(line?.name) && !names.has(line.name) && risks.includes(line.risk), 'Choose unique line names and valid risk levels.');
    names.add(line.name);
    check(listOf(line.paths, (p) => label(p) && !/[\\:]/.test(p) && !p.split('/').some((s) => ['', '.', '..'].includes(s))) &&
      line.paths.length, 'Use project-relative paths for ' + line.name + '.');
    check(listOf(line.required ?? [], known), 'Unknown check on ' + line.name + '.');
    for (const key of ['enabled', 'review']) check(line[key] === undefined || typeof line[key] === 'boolean', 'Invalid ' + key + '.');
  }
  validateWorkflow(config);
  check(Buffer.byteLength(JSON.stringify(config, null, 2)) < limit, 'Factory configuration exceeds 256 KiB.');
  return config;
}

function location(project, create) {
  const dir = path.join(project, '.agentide');
  if (create) fs.mkdirSync(dir, { recursive: true });
  const parent = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!parent) return null;
  check(parent.isDirectory(), '.agentide must be a local directory.');
  const file = path.join(dir, 'factory.json');
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  check(!stat || stat.isFile() && stat.size <= limit, 'Expected a local factory.json under 256 KiB.');
  return stat || create ? file : null;
}

function loadConfig(project) {
  const file = location(project, false);
  if (!file) return defaultConfig(project);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  // Accept the original v1 sketch, which did not include explicit graph nodes.
  check(plain(data) && data.version === 1 && plain(data.workflow), 'Expected Factory version 1.');
  const base = templates(project).electron;
  const config = { ...base, ...data, workflow: { ...base.workflow, ...data.workflow } };
  if (!data.cwd && base.cwd === 'desktop' && data.lines) {
    config.lines = data.lines.map((line) => ({ ...line, paths: line.paths.map((p) =>
      p.startsWith('desktop/') || p.startsWith('.agentide/') ? p : 'desktop/' + p) }));
  }
  return validateConfig(config);
}

function saveConfig(project, config) {
  validateConfig(config);
  const file = location(project, true);
  const tmp = file + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  try { fs.renameSync(tmp, file); }
  catch (error) { fs.unlinkSync(tmp); throw error; }
  return config;
}

module.exports = { defaultConfig, templates, validateConfig, loadConfig, saveConfig, route };
