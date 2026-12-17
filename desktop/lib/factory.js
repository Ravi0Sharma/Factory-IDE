'use strict';

const { inventory, compare, fingerprint } = require('./factory-inventory');

const RISK = ['low', 'medium', 'high'];

function relative(value) {
  if (typeof value !== 'string' || /[\0-\x1f:]/.test(value)) return null;
  const normalized = value.replaceAll('\\', '/');
  return normalized.split('/').every((part) => part && part !== '.' && part !== '..') ? normalized : null;
}

// Match * within a component, ** across components, including hidden files.
// Remember just the latest wildcard so a project pattern cannot cause exponential backtracking.
function wildcard(parts, pattern, star, test) {
  let i = 0, j = 0, fallback = -1, start = 0;
  while (i < parts.length) {
    if (pattern[j] === star) {
      fallback = j++;
      start = i;
    } else if (j < pattern.length && test(parts[i], pattern[j])) {
      i++;
      j++;
    } else if (fallback !== -1) {
      j = fallback + 1;
      i = ++start;
    } else return false;
  }
  while (pattern[j] === star) j++;
  return j === pattern.length;
}

function matches(file, patterns) {
  return Array.isArray(patterns) && patterns.some((pattern) => {
    const glob = relative(pattern);
    return glob && wildcard(file.split('/'), glob.split('/'), '**', (part, segment) =>
      wildcard(part, segment, '*', (char, expected) => expected === '?' || expected === char));
  });
}

function canWrite(contract, name) {
  const file = relative(name);
  if (!file || !contract || !matches(file, contract.scope)) return false;
  const protectedPaths = contract.protected ?? [];
  if (!Array.isArray(protectedPaths) || protectedPaths.some((p) => !relative(p))) return false;
  // A differently cased alias may name the same file on macOS and Windows.
  const fold = (text) => text.normalize('NFC').toLowerCase();
  return !matches(fold(file), protectedPaths.map(fold)) &&
    !/(^|\/)(\.git|\.beads|node_modules)(\/|$)/i.test(file) &&
    !file.split('/').some(part => /[. ]$/.test(part));
}

// Policy only. A CLI adapter must independently attest to enforcement for unattended runs.
function permissions(station, { plan = false, unattended = false, enforced = false } = {}) {
  const id = String(station).toLowerCase().replace(/[ _-]/g, '');
  const build = id === 'build', verify = id === 'verify';
  let reason = '';
  if (!['intake', 'triage', 'plan', 'build', 'blastradius', 'blast', 'risk', 'verify', 'review', 'human', 'ready'].includes(id)) {
    reason = 'Unknown station.';
  } else if ((build || verify) && plan) {
    reason = 'Plan mode prevents writes and project commands.';
  } else if (unattended && !enforced && (build || verify)) {
    reason = 'Unattended work requires enforced command and write restrictions.';
  }
  return { allowed: !reason, canWrite: !reason && build, canRun: !reason && (build || verify), reason };
}

function assess(config, changes, options = {}) {
  const lines = new Set(), reasons = new Set(), violations = new Set(), checks = new Set();
  const commands = new Map(), aliases = new Map();
  const electron = !config.template || config.template === 'electron' || config.cwd === 'desktop';
  let level = 0, uncertain = false, requiresReview = false;
  function raise(risk, reason) {
    level = Math.max(level, RISK.indexOf(risk));
    reasons.add(reason);
  }
  function unknown(reason) {
    uncertain = true;
    raise('high', reason);
  }
  function requireChecks(ids, cause) {
    if (!Array.isArray(ids)) return;
    for (const id of ids) {
      const command = Object.hasOwn(config.checks || {}, id) ? config.checks[id] : null;
      if (!Array.isArray(command) || !command.length || !command.every((arg) => typeof arg === 'string')) {
        unknown(`Missing command for required check: ${id}.`);
        checks.add(id);
        continue;
      }
      const key = JSON.stringify(command);
      if (!commands.has(key)) {
        checks.add(id);
        commands.set(key, id);
      } else if (commands.get(key) !== id) aliases.set(id, commands.get(key));
      reasons.add(`${cause} requires ${id}.`);
    }
  }

  if (options.incomplete) unknown('File inventory is incomplete.');
  for (const reason of options.reasons || []) unknown(reason);
  for (const path of options.permissionChanges || []) raise('high', `${path}: file permissions changed.`);
  for (const path of options.linkChanges || []) unknown(`${path}: inspect changed symbolic link.`);
  requireChecks(config.required, 'Project');
  if (electron) requireChecks(['unit'], 'Electron');
  for (const criterion of options.contract?.done_when || []) {
    if (criterion?.check) requireChecks([criterion.check], 'Task contract');
  }
  const files = new Set();
  for (const change of changes || []) {
    const names = typeof change === 'string' ? [change] :
      [change?.oldPath, change?.newPath, change?.path, change?.old, change?.new].filter((p) => p != null);
    if (!names.length) unknown('Missing changed file path.');
    for (const name of names) {
      const file = relative(name);
      if (!file) unknown('Invalid project-relative path: ' + String(name));
      else files.add(file);
    }
  }
  if (!files.size) unknown('No changed paths to assess.');
  for (const file of files) {
    let matched = false;
    for (const line of config.lines || []) {
      if (line.enabled === false || !matches(file, line.paths)) continue;
      matched = true;
      lines.add(line.name);
      if (RISK.includes(line.risk)) raise(line.risk, `${file}: ${line.name} (${line.risk}).`);
      else unknown(`${line.name}: missing or invalid risk.`);
      requireChecks(line.required, line.name);
      if (line.review === true) requiresReview = true;
    }
    if (!matched) unknown(`${file}: no active line covers this file.`);
    if (matches(file, config.protected) || (options.contract && !canWrite(options.contract, file))) {
      violations.add(`${file}: protected or outside approved scope.`);
      raise('high', `${file}: protected or outside approved scope.`);
    }
    if (/(^|\/)(\.agentide\/|\.github\/workflows\/|\.npmrc$|package(-lock)?\.json$|npm-shrinkwrap\.json$)/i.test(file)) {
      raise('high', `${file}: rules, dependencies or commands changed.`);
    }
    if (electron) {
      const local = file.replace(/^desktop\//i, '').toLowerCase();
      if (['main.js', 'preload.js'].includes(local) || /^lib\/factory(-[\w-]+)?\.js$/.test(local)) {
        raise('high', `${file}: locked Electron or Factory rule.`);
      }
      if (['renderer/board.js', 'lib/chat.js'].includes(local)) raise('medium', `${file}: at least medium for UI or chat.`);
      if (local === 'renderer/style.css') reasons.add('Unit tests do not establish visual correctness.');
    }
    if (/(^|\/)(dist|build|coverage)\/|\.(zip|tar|gz|dmg|asar|safetensors|gguf|onnx|cpuprofile|heapsnapshot)$/i.test(file)
        && !matches(file, config.allowedArtifacts)) {
      raise('high', `${file}: inspect possible generated artifact.`);
    }
  }
  if (level >= 1) {
    requireChecks(config.fromMedium, 'Medium and high risk');
    if (electron) requireChecks(['smoke'], 'Electron at medium or high risk');
  }
  const risk = RISK[level];
  requiresReview ||= config.review === 'always' || (config.review === 'medium' && level >= 1)
    || (config.review === 'high' && risk === 'high');
  return { risk, lines: [...lines], reasons: [...reasons], checks: [...checks], violations: [...violations],
    checkAliases: Object.fromEntries(aliases), requiresHuman: risk === 'high', requiresReview, uncertain };
}

module.exports = { assess, permissions, canWrite, inventory, compare, fingerprint };
