'use strict';

const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const execFile = require('node:util').promisify(require('node:child_process').execFile);

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

// Defaults may be merged into a different key order when the app reloads a line.
function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
}

async function hashFile(file, stat) {
  const handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const hash = createHash('sha256');
    const before = await handle.stat();
    if (!before.isFile() || before.ino !== stat.ino || before.dev !== stat.dev) throw new Error('File replaced');
    for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk);
    const after = await handle.stat();
    if (after.ctimeMs !== stat.ctimeMs || after.size !== stat.size) throw new Error('File changed during scan');
    return hash.digest('hex');
  } finally {
    await handle.close();
  }
}

async function optionalStat(file) {
  try { return await fs.lstat(file); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

// Include inputs to npm's script selection. Local approval is separate from factory.json.
async function fingerprint(project, config) {
  const root = await fs.realpath(project);
  const cwd = config.cwd || '.';
  if (!['.', 'desktop'].includes(cwd)) throw new Error('Invalid Factory working directory.');
  const inputs = [];
  for (const dir of new Set(['.', cwd, '.agentide'])) {
    const absolute = path.join(root, dir);
    const stat = await optionalStat(absolute);
    if (!stat && dir === '.agentide') continue;
    if (!stat?.isDirectory() || await fs.realpath(absolute) !== absolute) throw new Error('Unsafe or missing directory: ' + dir);
    const names = dir === '.agentide' ? ['factory.json'] : ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', '.npmrc'];
    for (const name of names) {
      const file = path.join(absolute, name);
      const entry = await optionalStat(file);
      if (!entry) continue;
      if (!entry.isFile()) throw new Error('Expected regular file: ' + name);
      inputs.push([dir, name, await hashFile(file, entry)]);
    }
  }
  return digest([ordered(config), inputs]);
}

async function inRepository(root) {
  for (let dir = root; ; dir = path.dirname(dir)) {
    if (await optionalStat(path.join(dir, '.git'))) return true;
    if (dir === path.dirname(dir)) return false;
  }
}

// A staged edit may be invisible in the worktree. Read the index independently
// without asking Git to refresh it, recurse into submodules or invoke a monitor.
async function gitIndex(root) {
  const { stdout } = await execFile('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false',
    'ls-files', '--stage', '-z', '--', '.'], { cwd: root, timeout: 15000, maxBuffer: 32 * 1024 * 1024 });
  const result = new Map();
  for (const line of stdout.split('\0')) {
    if (!line) continue;
    const tab = line.indexOf('\t');
    const file = line.slice(tab + 1);
    const value = line.slice(0, tab);
    if (tab < 0 || !value.endsWith(' 0') || file.includes('\ufffd')) throw new Error('Unreadable or unmerged Git index');
    result.set(file, value);
  }
  return Object.fromEntries([...result].sort(byName));
}

function byName([a], [b]) {
  return a < b ? -1 : a > b ? 1 : 0;
}

async function inventory(project) {
  const records = [];
  const reasons = [];
  let git = false, index = {};
  function failed(file, error) {
    if (reasons.length < 12) reasons.push(`${file}: ${error.code || error.message}`);
  }
  async function walk(dir, prefix) {
    if (await fs.realpath(dir) !== dir) throw new Error('Directory changed during inventory');
    for (const name of await fs.readdir(dir)) {
      const file = prefix + name;
      const absolute = path.join(dir, name);
      if (name.toLowerCase() === '.git') {
        if (prefix) failed(file, new Error('Nested Git repository'));
        continue;
      }
      try {
        if (name.includes('\ufffd') || /[\\\x00-\x1f]/.test(name)) throw new Error('Ambiguous filename');
        const stat = await fs.lstat(absolute);
        if (stat.isDirectory()) {
          // Exclude installed packages and the Board database. The Git index
          // remains authoritative for staged changes under these paths.
          if (name === 'node_modules' || name === '.beads') continue;
          await walk(absolute, file + '/');
        } else if (stat.isSymbolicLink()) {
          records.push([file, 'link:' + digest(await fs.readlink(absolute))]);
        } else if (stat.isFile()) {
          records.push([file, (stat.mode & 0o7777) + ':' + await hashFile(absolute, stat)]);
        } else {
          throw new Error('Unsupported file type');
        }
      } catch (error) { failed(file, error); }
    }
  }

  try {
    const root = await fs.realpath(project);
    git = await inRepository(root);
    if (git) {
      try { index = await gitIndex(root); }
      catch (error) { failed('Git index', error); }
    }
    await walk(root, '');
  } catch (error) { failed('Project', error); }

  const files = Object.fromEntries(records.sort(byName));
  const filesVersion = digest(files);
  return { files, filesVersion, git, index, reasons, incomplete: reasons.length > 0, version: digest([git, index, filesVersion]) };
}

function compare(before, after) {
  const reasons = [...(before?.reasons || []), ...(after?.reasons || [])];
  if (!before?.files || !after?.files) reasons.push('Missing inventory.');
  if (before?.git !== after?.git) reasons.push('Repository state changed.');
  const changes = new Set(), permissionChanges = new Set(), linkChanges = new Set();
  for (const key of ['files', 'index']) {
    const a = before?.[key] || {}, b = after?.[key] || {};
    for (const file of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const old = Object.hasOwn(a, file) ? a[file] : '';
      const next = Object.hasOwn(b, file) ? b[file] : '';
      if (old === next) continue;
      changes.add(file);
      const separator = key === 'index' ? ' ' : ':';
      const previousMode = old.split(separator)[0], mode = next.split(separator)[0];
      if (['link', '120000'].some((type) => mode === type || previousMode === type)) linkChanges.add(file);
      if (old && next && mode !== previousMode) permissionChanges.add(file);
    }
  }
  return { changes: [...changes].sort(), incomplete: Boolean(before?.incomplete || after?.incomplete || reasons.length),
    reasons, version: after?.version, permissionChanges: [...permissionChanges], linkChanges: [...linkChanges] };
}

module.exports = { inventory, compare, fingerprint };
