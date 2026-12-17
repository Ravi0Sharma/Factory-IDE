'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const { findBinary, AGENTS } = require('./agents');
const { writeManagedBlock } = require('./skills');
const legacy = require('./legacy');

const BEADS_NOTE = 'Track issues in Beads with bd. Use bd ready --json, bd list --all --json and bd show ID --json. '
  + 'Use bd create, bd update ID --status in_progress, bd dep add CHILD BLOCKER and bd close ID. '
  + 'Never edit .beads database files directly. Leave blocked or deferred work alone unless explicitly requested.';
const priorities = ['critical', 'high', 'normal', 'low', 'deferred'];
const columns = { intake: 'draft', triage: 'todo', working: 'in-progress', review: 'in-progress', ready: 'completed' };
const statuses = { draft: 'open', todo: 'open', 'in-progress': 'in_progress', completed: 'closed',
  scrapped: 'closed', blocked: 'blocked', deferred: 'deferred' };
const markers = ['agentide-intake', 'agentide-review', 'agentide-scrapped'];

function checkId(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(id)) throw new Error('Invalid Beads ID.');
  return id;
}

function fromIssue(row) {
  const tags = row.labels || [];
  let status = row.status;
  if (status === 'open') status = tags.includes(markers[0]) ? 'draft' : 'todo';
  else if (status === 'in_progress') status = 'in-progress';
  else if (status === 'closed') status = tags.includes(markers[2]) ? 'scrapped' : 'completed';
  const review = status === 'in-progress' && tags.includes(markers[1]);
  return {
    id: checkId(row.id), title: row.title, body: [row.description, row.acceptance_criteria, row.notes].filter(Boolean).join('\n\n'),
    type: row.issue_type, priority: priorities[row.priority], status, tags, revision: row.revision,
    updatedAt: row.updated_at,
    blockedBy: (row.dependencies || []).filter((d) => (d.type || d.dependency_type) === 'blocks' && d.status !== 'closed')
      .map((d) => d.depends_on_id || d.id),
    archived: tags.includes('agentide-archived'),
    column: review ? 'review' : Object.keys(columns).find((key) => columns[key] === status) || null,
  };
}

function marker(status, review) {
  if (review) return markers[1];
  return status === 'draft' ? markers[0] : status === 'scrapped' ? markers[2] : null;
}

function createBeads(env) {
  const queues = new Map();
  // Keep reads and writes in order per embedded database, without blocking Electron.
  function serial(project, fn) {
    const next = (queues.get(project) || Promise.resolve()).catch(() => {}).then(fn);
    queues.set(project, next);
    return next.finally(() => { if (queues.get(project) === next) queues.delete(project); });
  }

  function status(project) {
    const root = path.join(project, '.beads');
    const cli = !!findBinary('bd', env);
    const dir = fs.lstatSync(root, { throwIfNoEntry: false });
    if (dir && !dir.isDirectory()) throw new Error('Expected a local .beads directory.');
    const initialized = cli && fs.existsSync(path.join(root, 'metadata.json'));
    return { cli, initialized, legacy: fs.existsSync(path.join(project, '.beans.yml')) || fs.existsSync(path.join(project, '.beans')) };
  }

  async function run(project, args, json = true) {
    const binary = findBinary('bd', env);
    if (!binary) throw new Error('Install Beads (bd) first. On macOS run brew install beads.');
    if (args[0] !== 'init' && !status(project).initialized) throw new Error('Enable Beads for this project first.');
    const local = { ...env, BD_NON_INTERACTIVE: '1' };
    for (const key of ['BEADS_DIR', 'BEADS_DB', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete local[key];
    try {
      const { stdout } = await exec(binary, json ? [...args, '--json'] : args,
        { cwd: project, env: local, timeout: 60000, maxBuffer: 32 * 1024 * 1024, windowsHide: true });
      return json ? JSON.parse(stdout) : stdout;
    } catch (error) {
      const detail = error.stderr || error.stdout || error.message;
      throw new Error('bd ' + args[0] + ' failed. ' + detail.trim().slice(0, 600));
    }
  }

  async function find(project, id) {
    const rows = await run(project, ['show', checkId(id)]);
    const row = rows.find((item) => item.id === id);
    if (!row) throw new Error('Task no longer exists.');
    return fromIssue(row);
  }

  async function create(project, fields, imported = false) {
    const { type = 'task', priority = 'normal', status = 'todo', body = '' } = fields;
    const title = String(fields.title || '').trim().replace(/\s+/g, ' ');
    if (!title || (!imported && title.length > 200)) throw new Error('Enter a title of 1–200 characters.');
    if (!Object.hasOwn(statuses, status) || !priorities.includes(priority) ||
      !['task', 'bug', 'feature', 'epic', 'chore', 'milestone'].includes(type)) throw new Error('Invalid task fields.');
    const args = ['create', '--title=' + title, '--type', type === 'milestone' ? 'epic' : type,
      '--priority', String(priorities.indexOf(priority)), '--status', statuses[status]];
    const labels = new Set();
    if (imported) {
      args.push('--id', checkId(fields.id));
      for (const tag of fields.tags) if (!markers.includes(tag)) labels.add(tag);
      if (fields.archived) labels.add('agentide-archived');
      if (type === 'milestone') labels.add('milestone');
    }
    const label = marker(status, imported && status === 'in-progress' && fields.tags.includes(markers[1]));
    if (label) labels.add(label);
    if (labels.size) args.push('--labels=' + [...labels].map((tag) => '"' + tag.replaceAll('"', '""') + '"').join(','));
    if (body) args.push('--description=' + body);
    return fromIssue(await run(project, args));
  }

  async function change(project, id, status, from, review = false) {
    if (!Object.hasOwn(statuses, status)) throw new Error('Invalid status.');
    const task = await find(project, id);
    if (from !== undefined && (task.column !== from || task.archived)) throw new Error('The task changed. Refresh the board.');
    const args = ['update', id, '--status', statuses[status]];
    if (task.revision != null) args.push('--if-revision', String(task.revision));
    const wanted = marker(status, review);
    for (const tag of markers) {
      if (tag === wanted && !task.tags.includes(tag)) args.push('--add-label', tag);
      if (tag !== wanted && task.tags.includes(tag)) args.push('--remove-label', tag);
    }
    const rows = await run(project, args);
    return fromIssue(rows[0]);
  }

  async function list(project) {
    const rows = await run(project, ['list', '--all', '--limit', '0']);
    const closed = new Set(rows.filter((item) => item.status === 'closed').map((item) => item.id));
    return rows.map(fromIssue).map((item) => ({ ...item, blockedBy: item.blockedBy.filter((id) => !closed.has(id)) }));
  }

  async function init(project) {
    const current = status(project);
    const config = current.legacy ? legacy.readConfig(project) : null;
    if (!current.initialized) {
      const prefix = config?.prefix.replace(/-$/, '') || path.basename(project).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30) || 'task';
      await run(project, ['init', '--non-interactive', '--stealth', '--skip-hooks', '--skip-agents', '--prefix', prefix], false);
    }
    let imported = 0;
    if (config) {
      const known = new Set((await list(project)).map((task) => task.id));
      const tasks = legacy.listBeans(project, config.dir);
      const created = new Set();
      for (const task of tasks) {
        if (known.has(task.id)) continue;
        await create(project, task, true);
        known.add(task.id);
        created.add(task.id);
        imported++;
      }
      // Resolve edges only after every endpoint exists. Leave existing issues alone.
      const edges = new Set();
      function link(from, to, type) {
        if (created.has(from) && known.has(to)) edges.add(JSON.stringify([from, to, type]));
      }
      for (const task of tasks) {
        if (task.parent) link(task.id, task.parent, 'parent-child');
        for (const blocker of task.blockedBy) link(task.id, blocker, 'blocks');
        for (const child of task.blocking) link(child, task.id, 'blocks');
      }
      for (const edge of edges) {
        const [from, to, type] = JSON.parse(edge);
        await run(project, ['dep', 'add', checkId(from), checkId(to), '--type', type], false);
      }
    }
    for (const { instructionFile } of AGENTS) {
      const file = path.join(project, instructionFile);
      writeManagedBlock(file, 'beads', [BEADS_NOTE]);
      writeManagedBlock(file, 'beans', []);
    }
    return { imported };
  }

  return {
    status,
    init: (p) => serial(p, () => init(p)),
    list: (p) => serial(p, () => list(p)),
    findBead: (p, id) => serial(p, () => find(p, id)),
    create: (p, fields) => serial(p, () => create(p, fields)),
    update: (p, id, patch) => serial(p, () => change(p, id, patch.status)),
    moveBead(p, id, from, to) {
      if (!Object.hasOwn(columns, to) || !Object.hasOwn(columns, from)) throw new Error('Invalid column.');
      return serial(p, () => change(p, id, columns[to], from, to === 'review'));
    },
  };
}

module.exports = { createBeads, BEADS_NOTE, checkId };
