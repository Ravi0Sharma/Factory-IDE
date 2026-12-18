'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { inventory, fingerprint } = require('./factory');
const { validateConfig } = require('./factory-config');

// Test the approved source tree in a disposable copy. This isolates ordinary writes,
// not arbitrary code or network access. Only locally approved scripts may run.
async function copyProject(project, dest, signal) {
  const root = await fs.promises.realpath(project);
  await fs.promises.cp(root, dest, {
    recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE,
    async filter(src) {
      signal?.throwIfAborted();
      if (['.git', '.beads'].includes(path.basename(src))) return false;
      const stat = await fs.promises.lstat(src);
      if (stat.isSymbolicLink()) {
        const link = await fs.promises.readlink(src);
        const target = await fs.promises.realpath(src);
        if (path.isAbsolute(link) || !target.startsWith(root + path.sep)) {
          throw new Error('Unsafe verification link: ' + path.relative(root, src));
        }
      } else if (!stat.isFile() && !stat.isDirectory()) {
        throw new Error('Unsupported verification file: ' + path.relative(root, src));
      }
      return true;
    },
  });
}

function clean(text) {
  return text.replace(/\x1b\[[\d;]*m/g, '')
    .replace(/((?:password|secret|token|api[_-]?key)\s*[=:]\s*|bearer\s+)\S+/ig, '$1[redacted]')
    .replace(/\b(?:sk-|ghp_|github_pat_)[a-zA-Z0-9_-]{12,}/g, '[redacted]');
}

function errorKey(text) {
  const useful = text.split(/\r?\n/).filter(s => /not ok|error|fail|expected|actual|✖|×/i.test(s));
  return (useful.join('\n') || text).replace(/agentide-check-[\w-]+|\d+(?:\.\d+)?\s*(?:ms|seconds?|s)\b/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, 500);
}

function environment(source, home) {
  const env = {
    HOME: home, TMPDIR: home, TEMP: home, TMP: home, USERPROFILE: home, CI: 'true',
    npm_config_offline: 'true', npm_config_update_notifier: 'false',
    npm_config_userconfig: path.join(home, '.npmrc'),
    PATH: source.PATH.split(path.delimiter).filter(p => path.isAbsolute(p)).join(path.delimiter),
  };
  for (const key of ['LANG', 'LC_ALL', 'DISPLAY', 'WAYLAND_DISPLAY', 'SystemRoot', 'ComSpec', 'PATHEXT']) {
    if (source[key]) env[key] = source[key];
  }
  return env;
}

async function execute(command, cwd, env, timeout, { logDir, signal }) {
  const name = command[2] || 'test';
  const manifest = JSON.parse(await fs.promises.readFile(path.join(cwd, 'package.json'), 'utf8'));
  if (!Object.hasOwn(manifest.scripts || {}, name) || !manifest.scripts[name]?.trim()) {
    return { status: 'missing', summary: 'Missing npm script: ' + name };
  }
  if (signal?.aborted) return { status: 'aborted', summary: 'Verification cancelled.' };
  const logPath = logDir && path.join(logDir, randomUUID() + '.log');
  if (logDir) await fs.promises.mkdir(logDir, { recursive: true });
  const fd = logPath && fs.openSync(logPath, 'wx', 0o600);
  try {
    return await new Promise((resolve) => {
      const child = spawn('npm', command.slice(1), {
        cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32',
      });
      let tail = '', status, problem;
      function stop(why) {
        if (status) return;
        status = why;
        try {
          if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
          else child.kill('SIGKILL');
        } catch { /* Already exited. */ }
      }
      const timer = setTimeout(() => stop('timeout'), timeout);
      const abort = () => stop('aborted');
      signal?.addEventListener('abort', abort, { once: true });
      child.on('error', error => { problem = error.message; status = 'environment'; });
      for (const stream of [child.stdout, child.stderr]) {
        stream.setEncoding('utf8');
        stream.on('data', chunk => {
          tail = (tail + chunk).slice(-16000);
          if (fd != null && !problem) {
            try { fs.writeSync(fd, chunk); }
            catch (error) { problem = error.message; stop('environment'); }
          }
        });
      }
      child.once('close', (exitCode, sig) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        const output = clean(tail).trim();
        if (!status && (sig || exitCode === null)) status = 'aborted';
        if (!status && exitCode && (/command not found|: not found|ENOENT|Cannot find module|EACCES|ENOSPC/.test(output) ||
          [126, 127].includes(exitCode))) status = 'environment';
        status ||= exitCode === 0 ? 'passed' : 'failed';
        resolve({
          status, exitCode, logPath, summary: problem || output.slice(-1200) || status,
          ...(status === 'failed' ? { errorKey: errorKey(output) } : {}),
        });
      });
    });
  } finally {
    if (fd != null) fs.closeSync(fd);
  }
}

async function runChecks(project, run, config, options) {
  validateConfig(config);
  const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'agentide-check-'));
  const dest = path.join(tmp, 'project');
  const home = path.join(tmp, 'home');
  const env = environment(options.env || process.env, home);
  const results = [];
  const { version, fingerprint: approved } = run;
  async function checkSource() {
    const source = await inventory(project);
    if (source.incomplete || source.version !== version || await fingerprint(project, config) !== approved) {
      throw new Error('Files or rules changed. Reassess and verify again.');
    }
    return source;
  }
  try {
    await fs.promises.mkdir(home);
    const source = await checkSource();
    await copyProject(project, dest, options.signal);
    for (const id of run.assessment.checks) {
      const command = config.checks[id];
      const result = { id, version, fingerprint: approved, command, startedAt: Date.now(), exitCode: null };
      results.push(result);
      try {
        if (!command) throw new Error('Missing check: ' + id);
        await checkSource();
        const copy = await inventory(dest);
        if (copy.incomplete || copy.filesVersion !== source.filesVersion || await fingerprint(dest, config) !== approved) {
          throw new Error('Verification copy differs from approved source.');
        }
        const remaining = run.startedAt + run.limits.minutes * 60000 - Date.now();
        if (remaining <= 0) throw new Error('Task time budget exhausted.');
        if (options.plan || options.isPlan?.()) throw new Error('Plan mode prevents verification.');
        const timeout = Math.min(config.timeoutSeconds * 1000, remaining);
        Object.assign(result, await execute(command, path.join(dest, config.cwd), env, timeout, options));
        await checkSource();
      } catch (error) {
        result.status = options.signal?.aborted ? 'aborted' : 'environment';
        result.summary = error.message;
      }
      result.durationMs = Date.now() - result.startedAt;
      if (result.status !== 'passed') break;
    }
  } finally {
    await fs.promises.rm(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
  return results;
}

module.exports = { runChecks };
