'use strict';

// Skill library and per-project skill toggles.
//
// Existing flat library files remain available. New imports are held privately
// as immutable, project- and agent-scoped revisions until approved. Enabling a skill
// for a project copies it to `<project>/.agents/skills/<slug>.md` and adds one
// line to a managed block in the agent's instruction file (CLAUDE.md,
// GEMINI.md or AGENTS.md). Text outside the managed block is never touched.
//
// Pure Node module: no Electron imports.

const fs = require('node:fs');
const path = require('node:path');
const { reviewStore, digest, metadata, inspectMarkdown, changes } = require('./skill-review');

const MAX_SKILL_BYTES = 256 * 1024;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PROJECT_SKILL_DIR = path.join('.agents', 'skills');

function instructionFileFor(agent) {
  if (agent === 'claude') return 'CLAUDE.md';
  if (agent === 'gemini') return 'GEMINI.md';
  return 'AGENTS.md';
}

function slugify(text) {
  const slug = String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
  return slug || 'skill';
}

function assertSlug(id) {
  if (typeof id !== 'string' || !SLUG_RE.test(id) || id.length > 64) {
    throw new Error('Invalid skill id: ' + String(id));
  }
  return id;
}

function assertProject(projectPath) {
  if (typeof projectPath !== 'string' || !path.isAbsolute(projectPath)) {
    throw new Error('The project folder must be an absolute path.');
  }
  let stat;
  try { stat = fs.statSync(projectPath); } catch { stat = null; }
  if (!stat || !stat.isDirectory()) throw new Error('Project folder not found: ' + projectPath);
  return projectPath;
}

// ---------------------------------------------------------------------------
// Managed blocks: <!-- agentide:<tag> --> ... <!-- /agentide:<tag> -->

function markers(tag) {
  return { start: `<!-- agentide:${tag} -->`, end: `<!-- /agentide:${tag} -->` };
}

function findBlock(text, tag) {
  const { start, end } = markers(tag);
  const s = text.indexOf(start);
  if (s < 0) return null;
  const e = text.indexOf(end, s + start.length);
  if (e < 0) return null;
  return { start: s, innerStart: s + start.length, innerEnd: e, end: e + end.length };
}

function readFileOr(file, fallback) {
  try { return fs.readFileSync(file, 'utf8'); } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

function readManagedBlock(file, tag) {
  const text = readFileOr(file, '');
  const block = findBlock(text, tag);
  if (!block) return [];
  return text.slice(block.innerStart, block.innerEnd).split(/\r?\n/).filter((line) => line.trim() !== '');
}

// Replace the managed block's lines. An empty `lines` removes the block. The
// file is created when needed and removed again if nothing else is left in it.
function writeManagedBlock(file, tag, lines) {
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error('Cannot update a linked instruction file: ' + file);
  }
  const original = readFileOr(file, null);
  const text = original ?? '';
  const { start, end } = markers(tag);
  const block = findBlock(text, tag);
  let next;
  if (lines.length) {
    const body = start + '\n' + lines.join('\n') + '\n' + end;
    if (block) {
      next = text.slice(0, block.start) + body + text.slice(block.end);
    } else {
      let prefix = text;
      if (prefix && !prefix.endsWith('\n')) prefix += '\n';
      if (prefix) prefix += '\n';
      next = prefix + body + '\n';
    }
  } else {
    if (!block) return false;
    let before = text.slice(0, block.start);
    let after = text.slice(block.end);
    if (after.startsWith('\r\n')) after = after.slice(2);
    else if (after.startsWith('\n')) after = after.slice(1);
    if (before.endsWith('\n\n')) before = before.slice(0, -1);
    next = before + after;
  }
  if (next === text && original !== null) return false;
  if (!next.trim()) {
    if (original !== null) fs.rmSync(file, { force: true });
    return true;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, next);
  return true;
}

// ---------------------------------------------------------------------------
// Parsing skill files

function cleanInline(text) {
  return String(text || '')
    .replace(/<!--|-->/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function unquote(value) {
  const v = value.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    try { return JSON.parse(v); } catch { return v.slice(1, -1); }
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

function parseSkillText(text, fallbackName) {
  let rest = text.replace(/^\uFEFF/, '');
  const meta = {};
  const fm = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(rest);
  if (fm) {
    const lines = fm[1].split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(lines[i]);
      if (!m) continue;
      let value = m[2].trim();
      if (/^[|>][+-]?$/.test(value)) {
        const folded = [];
        while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) {
          folded.push(lines[++i].trim());
        }
        value = folded.join(' ');
      } else {
        value = unquote(value);
      }
      meta[m[1].toLowerCase()] = value;
    }
    rest = rest.slice(fm[0].length);
  }
  let name = cleanInline(meta.name);
  let description = cleanInline(meta.description);
  const lines = rest.split(/\r?\n/);
  let headingIndex = -1;
  if (!name) {
    headingIndex = lines.findIndex((line) => /^#\s+\S/.test(line));
    if (headingIndex >= 0) name = cleanInline(lines[headingIndex].replace(/^#\s+/, '').replace(/\s+#+\s*$/, ''));
  }
  if (!description) {
    const paragraph = [];
    let inFence = false;
    for (let i = headingIndex + 1; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; if (paragraph.length) break; continue; }
      if (inFence) continue;
      if (!line.trim()) { if (paragraph.length) break; continue; }
      if (/^\s*#/.test(line)) { if (paragraph.length) break; continue; }
      paragraph.push(line.trim());
    }
    description = cleanInline(paragraph.join(' '));
  }
  name = (name || cleanInline(fallbackName) || 'Skill').slice(0, 80);
  description = description.replace(/[.\s]+$/, '');
  if (description.length > 200) description = description.slice(0, 199).trimEnd() + '…';
  return { name, description };
}

function libraryFile(libraryDir, id) {
  return path.join(libraryDir, assertSlug(id) + '.md');
}

function readSkill(libraryDir, id) {
  const file = libraryFile(libraryDir, id);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.size > MAX_SKILL_BYTES)) throw new Error('Invalid skill file.');
  const text = readFileOr(file, null);
  if (text === null) return null;
  return { id, ...parseSkillText(text, id), file };
}

function readLibrary(libraryDir) {
  let entries = [];
  try { entries = fs.readdirSync(libraryDir, { withFileTypes: true }); } catch { return []; }
  const skills = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const id = entry.name.slice(0, -3);
    if (!SLUG_RE.test(id)) continue;
    const skill = readSkill(libraryDir, id);
    if (skill) skills.push(skill);
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------------------
// Public API

function relativeSkillPath(id) {
  return '.agents/skills/' + id + '.md';
}

function skillLine(skill) {
  const name = skill.name.replace(/[`*]/g, '').slice(0, 48).trim() || skill.id;
  return '- **' + name + '** – Read `' + relativeSkillPath(skill.id) + '`.';
}

function lineMatches(line, id) {
  return line.includes('`' + relativeSkillPath(id) + '`');
}

function instructionPath(projectPath, agent) {
  return path.join(projectPath, instructionFileFor(agent));
}

function enabledIds(projectPath, agent) {
  const lines = readManagedBlock(instructionPath(projectPath, agent), 'skills');
  const ids = new Set();
  for (const line of lines) {
    const m = /`\.agents\/skills\/([a-z0-9-]+)\.md`/.exec(line);
    if (m) ids.add(m[1]);
  }
  return ids;
}

function approvedSkill(store, id) {
  return store?.approvals.find(item => item.id === id);
}

function listSkills({ libraryDir, projectPath, agent }) {
  const enabled = projectPath ? enabledIds(projectPath, agent) : new Set();
  const store = projectPath && reviewStore(libraryDir, projectPath, agent);
  const skills = readLibrary(libraryDir).filter(skill => !approvedSkill(store, skill.id));
  for (const item of store?.approvals || []) {
    if (item.station !== 'project') continue;
    const { id, name, description, hash } = item;
    skills.push({ id, name, description, file: store.source(hash), hash });
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name, 'en')).map(skill => ({ ...skill, enabled: enabled.has(skill.id) }));
}

function checkedTarget(projectPath, id) {
  const dir = path.join(projectPath, PROJECT_SKILL_DIR);
  const target = path.join(dir, assertSlug(id) + '.md');
  for (const part of [path.join(projectPath, '.agents'), dir, target]) {
    const stat = fs.lstatSync(part, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) throw new Error('Cannot copy a skill through a symbolic link: ' + part);
    if (stat && (part === target ? !stat.isFile() || stat.nlink !== 1 || stat.size > MAX_SKILL_BYTES : !stat.isDirectory())) {
      throw new Error('Invalid skill destination: ' + part);
    }
  }
  return target;
}

function updateReference(projectPath, agent, id, skill, content, replaceHash) {
  const fileName = instructionFileFor(agent);
  const file = instructionPath(projectPath, agent);
  const current = readManagedBlock(file, 'skills');
  const others = current.filter(line => !lineMatches(line, id));
  if (skill) {
    const target = checkedTarget(projectPath, id);
    const previous = readFileOr(target, null);
    if (previous !== content) {
      if (previous !== null && (!replaceHash || digest(previous) !== replaceHash)) {
        throw new Error('A different project skill already exists. Review the file before replacing it.');
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content, { flag: previous === null ? 'wx' : 'w' });
    }
    const index = current.findIndex(line => lineMatches(line, id));
    others.splice(index >= 0 ? index : others.length, 0, skillLine(skill));
    writeManagedBlock(file, 'skills', others);
    return { ok: true, note: (index >= 0 ? 'Updated the line for ' : 'Added a line for ') + skill.name + ' to ' + fileName };
  }
  if (others.length !== current.length) writeManagedBlock(file, 'skills', others);
  return { ok: true, note: 'Removed the line for ' + id + ' from ' + fileName };
}

function setSkillEnabled({ libraryDir, projectPath, agent, id, enabled }) {
  assertProject(projectPath);
  assertSlug(id);
  if (!enabled) return updateReference(projectPath, agent, id);
  const store = reviewStore(libraryDir, projectPath, agent);
  const item = approvedSkill(store, id);
  if (item && item.station !== 'project') throw new Error('Review this skill again before changing its scope.');
  const skill = item || readSkill(libraryDir, id);
  if (!skill) throw new Error('Skill not found in the library: ' + id);
  return updateReference(projectPath, agent, id, skill, item ? store.text(item.hash) : fs.readFileSync(skill.file, 'utf8'));
}

function importSkillFiles({ libraryDir, projectPath, agent, files }) {
  const added = [];
  const notes = [];
  const store = reviewStore(libraryDir, assertProject(projectPath), agent);
  for (const file of files || []) {
    const base = path.basename(String(file));
    try {
      if (!/\.md$/i.test(base)) throw new Error('only .md files can be uploaded');
      const stat = fs.lstatSync(file);
      if (!stat.isFile()) throw new Error('not a file');
      if (stat.size > MAX_SKILL_BYTES) throw new Error('the file is larger than 256 KB');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file));
      if (text.includes('\u0000') || !text.trim()) throw new Error('expected non-empty text');
      const parsed = parseSkillText(text, base.slice(0, -3));
      const id = slugify(parsed.name);
      const hash = store.put(text);
      if (store.drafts.some(item => item.id === id && item.hash === hash)) continue;
      const item = { id, ...parsed, hash, source: file, ...metadata(text) };
      store.drafts.push(item);
      added.push({ ...item, enabled: false });
      notes.push('Review ' + parsed.name + ' before activation.');
    } catch (error) {
      notes.push('Skipped ' + base + ': ' + error.message);
    }
  }
  if (added.length) store.save();
  return { added, notes };
}

function previousSkill(store, libraryDir, id) {
  const active = approvedSkill(store, id);
  if (active) return active;
  const legacy = readSkill(libraryDir, id);
  if (!legacy) return null;
  const text = fs.readFileSync(legacy.file, 'utf8');
  return { ...legacy, ...metadata(text), hash: digest(text), source: legacy.file, station: 'project', legacy: true };
}

function skillReviews({ libraryDir, projectPath, agent }) {
  const store = reviewStore(libraryDir, assertProject(projectPath), agent);
  return {
    drafts: store.drafts.map(item => {
      const current = previousSkill(store, libraryDir, item.id);
      const text = store.text(item.hash);
      const prior = current?.legacy ? fs.readFileSync(current.source, 'utf8') : current ? store.text(current.hash) : null;
      return { ...item, previous: current?.hash || null, text, findings: inspectMarkdown(text), diff: changes(prior, text),
        conflict: !!current || store.drafts.some(other => other !== item && other.id === item.id) };
    }),
    approvals: store.approvals.map(({ history, ...item }) => ({ ...item, versions: history.length })),
  };
}

function reviewSkill({ libraryDir, projectPath, agent, request }) {
  const store = reviewStore(libraryDir, assertProject(projectPath), agent);
  const { action, hash, station, line = '' } = request;
  const id = assertSlug(request.id);
  const active = approvedSkill(store, id);
  if (action === 'restore' || action === 'edit' || action === 'remove') {
    if (!active || active.hash !== hash) throw new Error('Refresh the active revision.');
    if (action === 'remove') {
      updateReference(projectPath, agent, id);
      store.approvals.splice(store.approvals.indexOf(active), 1);
    } else {
      const { history, ...revision } = active;
      const draft = action === 'edit' ? revision : history.at(-1);
      if (!draft) throw new Error('No previous version.');
      if (!store.drafts.some(d => d.id === id && d.hash === draft.hash)) store.drafts.push(draft);
    }
  } else {
    const draft = store.drafts.find(d => d.id === id && d.hash === hash);
    if (!draft) throw new Error('Draft no longer available.');
    if (action === 'approve') {
      const prior = previousSkill(store, libraryDir, id);
      if ((prior?.hash || null) !== request.previous || request.consent !== true) throw new Error('Review the current changes first.');
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(station) || typeof station !== 'string' ||
          typeof line !== 'string' || line.length > 160 || (station === 'project' && line)) throw new Error('Invalid activation scope.');
      const text = store.text(hash);
      const history = active?.history || [];
      if (prior && prior.hash !== hash) {
        const { history: ignored, legacy, ...record } = prior;
        if (legacy) store.put(fs.readFileSync(prior.file, 'utf8'));
        history.push(record);
      }
      if (station === 'project') {
        const otherAgent = ['claude', 'gemini', 'codex'].some(a => a !== agent && enabledIds(projectPath, a).has(id));
        updateReference(projectPath, agent, id, draft, text, otherAgent ? null : prior?.hash);
      } else if (enabledIds(projectPath, agent).has(id)) updateReference(projectPath, agent, id);
      if (active) store.approvals.splice(store.approvals.indexOf(active), 1);
      store.approvals.push({ ...draft, station, line, history, approvedAt: Date.now() });
    } else if (action !== 'discard') throw new Error('Unknown review action.');
    store.drafts.splice(store.drafts.indexOf(draft), 1);
  }
  store.save();
  return { ok: true };
}

function deleteSkill({ libraryDir, projectPath, agent, id }) {
  assertSlug(id);
  const active = projectPath && approvedSkill(reviewStore(libraryDir, projectPath, agent), id);
  if (active) return reviewSkill({ libraryDir, projectPath, agent, request: { action: 'remove', id, hash: active.hash } });
  fs.rmSync(libraryFile(libraryDir, id), { force: true });
  return { ok: true };
}

function skillPromptFor({ libraryDir, projectPath, agent, station = 'chat', ids, lines = [], risk }) {
  const references = [];
  const store = agent && projectPath && reviewStore(libraryDir, projectPath, agent);
  const enabled = store ? enabledIds(projectPath, agent) : new Set();
  const selected = new Set([...enabled, ...(ids || [])]);
  for (const item of store?.approvals || []) {
    if (item.station === station && item.station !== 'project') selected.add(item.id);
  }
  for (const id of selected) {
    if (typeof id !== 'string' || !SLUG_RE.test(id) || id.length > 64) continue;
    const item = approvedSkill(store, id);
    if (item?.station && item.station !== 'project' && (item.station !== station || (item.line && !lines.includes(item.line)))) continue;
    if (id === 'blast-radius' && (station !== 'review' || !['medium', 'high'].includes(risk))) continue;
    if (id === 'create-verification-skill' && station !== 'configure') continue;
    if (id === 'tdd' && station !== 'build') continue;
    const skill = item || readSkill(libraryDir, id);
    if (!skill) continue;
    const text = item ? store.text(item.hash) : fs.readFileSync(skill.file, 'utf8');
    let location = item ? store.source(item.hash) : skill.file;
    if (enabled.has(id)) {
      if (readFileOr(checkedTarget(projectPath, id), null) !== text) throw new Error('Review changed project skill: ' + id);
      location = relativeSkillPath(id);
    }
    const version = item ? ' [' + item.hash.slice(0, 12) + ']' : '';
    references.push('- ' + skill.name + version + (skill.description ? ' – ' + skill.description : '') + ': `' + location + '`');
  }
  return references.length ? 'Skills for this step (read the file before doing this kind of work):\n' + references.join('\n') : '';
}

module.exports = {
  MAX_SKILL_BYTES, instructionFileFor, listSkills, setSkillEnabled, importSkillFiles, skillReviews, reviewSkill,
  deleteSkill, skillPromptFor, slugify, parseSkillText, readManagedBlock, writeManagedBlock,
};
