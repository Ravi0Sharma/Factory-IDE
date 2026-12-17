'use strict';

// Read-only import of Markdown issues written by earlier AgentIde versions.
const fs = require('node:fs');
const path = require('node:path');
const CONFIG_FILE = '.beans.yml';

function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === '\\' && quote === '"') { i++; continue; }
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      if (i === 0 || /[\s:[,{-]/.test(line[i - 1])) quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i).trimEnd();
    }
  }
  return line.trimEnd();
}

function splitFlow(inner) {
  const items = [];
  let current = '';
  let quote = null;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (quote) {
      current += c;
      if (c === '\\' && quote === '"' && i + 1 < inner.length) { current += inner[++i]; continue; }
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
      current += c;
    } else if (c === ',') {
      items.push(current);
      current = '';
    } else {
      current += c;
    }
  }
  if (current.trim()) items.push(current);
  return items.map((item) => parseScalar(item.trim()));
}

function parseScalar(raw) {
  const v = raw.trim();
  if (v === '' || v === '~' || v === 'null' || v === 'Null' || v === 'NULL') return null;
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    try { return JSON.parse(v); } catch { return v.slice(1, -1); }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'");
  if (v.startsWith('[') && v.endsWith(']')) return splitFlow(v.slice(1, -1));
  if (v === '{}') return {};
  if (/^(true|True|TRUE)$/.test(v)) return true;
  if (/^(false|False|FALSE)$/.test(v)) return false;
  if (/^-?\d+$/.test(v)) return Number(v);
  return v;
}

function parseYaml(text) {
  const raw = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  const lines = [];
  for (let i = 0; i < raw.length; i++) {
    const original = raw[i];
    const cleaned = stripComment(original);
    if (!cleaned.trim()) continue;
    const indent = cleaned.length - cleaned.trimStart().length;
    const entry = { indent, text: cleaned.trim(), raw: original, rawIndex: i };
    lines.push(entry);
  }

  function blockScalar(entry, style, parentIndent) {
    // Collect following raw lines that are more indented than the key.
    const collected = [];
    let j = entry.rawIndex + 1;
    for (; j < raw.length; j++) {
      const r = raw[j];
      if (r.trim() && r.length - r.trimStart().length <= parentIndent) break;
      collected.push(r);
    }
    while (collected.length && !collected[collected.length - 1].trim()) collected.pop();
    const minIndent = Math.min(...collected.filter((r) => r.trim()).map((r) => r.length - r.trimStart().length));
    const body = collected.map((r) => r.slice(Number.isFinite(minIndent) ? minIndent : 0));
    const value = style.startsWith('>') ? body.join(' ').replace(/\s+/g, ' ').trim() : body.join('\n');
    return { value: style.endsWith('-') ? value : value + '\n', lastRawIndex: j - 1 };
  }

  let pos = 0;
  function skipConsumed(lastRawIndex) {
    while (pos < lines.length && lines[pos].rawIndex <= lastRawIndex) pos++;
  }

  function parseNode(indent) {
    if (pos >= lines.length) return null;
    if (lines[pos].text.startsWith('- ') || lines[pos].text === '-') return parseList(lines[pos].indent);
    return parseMap(indent);
  }

  function parseList(indent) {
    const list = [];
    while (pos < lines.length && lines[pos].indent === indent && (lines[pos].text.startsWith('- ') || lines[pos].text === '-')) {
      const item = lines[pos].text.slice(1).trim();
      pos++;
      if (item === '') {
        list.push(pos < lines.length && lines[pos].indent > indent ? parseNode(lines[pos].indent) : null);
      } else {
        list.push(parseScalar(item));
      }
    }
    return list;
  }

  function parseMap(indent) {
    const map = {};
    while (pos < lines.length && lines[pos].indent === indent) {
      const entry = lines[pos];
      const m = /^("[^"]*"|'[^']*'|[^:]+?)\s*:(?:\s+(.*))?$/.exec(entry.text);
      if (!m) { pos++; continue; }
      const key = String(parseScalar(m[1]));
      const rest = (m[2] || '').trim();
      pos++;
      if (/^[|>][+-]?\d*$/.test(rest)) {
        const { value, lastRawIndex } = blockScalar(entry, rest.replace(/\d/g, ''), indent);
        map[key] = value;
        skipConsumed(lastRawIndex);
      } else if (rest === '') {
        if (pos < lines.length && (lines[pos].indent > indent
          || (lines[pos].indent === indent && (lines[pos].text.startsWith('- ') || lines[pos].text === '-')))) {
          map[key] = parseNode(lines[pos].indent);
        } else {
          map[key] = null;
        }
      } else {
        map[key] = parseScalar(rest);
      }
    }
    return map;
  }

  if (!lines.length) return {};
  const result = parseNode(lines[0].indent);
  return result && typeof result === 'object' ? result : {};
}

function splitFrontMatter(text) {
  const src = String(text).replace(/^\uFEFF/, '');
  const m = /^---[ \t]*\r?\n([\s\S]*?)(?:\r?\n)?^---[ \t]*(?:\r?\n|$)/m.exec(src);
  if (!m || m.index !== 0) return { front: '', body: src };
  let body = src.slice(m[0].length);
  if (body.startsWith('\r\n')) body = body.slice(2);
  else if (body.startsWith('\n')) body = body.slice(1);
  return { front: m[1], body };
}

function parseBeanFile(text, fileName) {
  const { front, body } = splitFrontMatter(text);
  const fm = front ? parseYaml(front) : {};
  const stem = path.basename(fileName, '.md');
  // A symbol-only title has no slug. Older file names use a dot or a single dash.
  const separator = stem.includes('--') ? '--' : stem.includes('.') ? '.' : '-';
  const id = front.split(/\r?\n/, 1)[0] === '# ' + stem ? stem : stem.split(separator, 1)[0];
  const list = (v) => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : []);
  const str = (v) => (v === null || v === undefined ? '' : String(v));
  return {
    id,
    title: str(fm.title),
    status: str(fm.status),
    type: str(fm.type) || 'task',
    priority: str(fm.priority) || 'normal',
    tags: list(fm.tags),
    parent: str(fm.parent),
    blocking: list(fm.blocking),
    blockedBy: list(fm.blocked_by),
    body: body.replace(/\n$/, ''),
  };
}

function readConfig(projectPath) {
  let parsed = {};
  try { parsed = parseYaml(fs.readFileSync(path.join(projectPath, CONFIG_FILE), 'utf8')); } catch { parsed = {}; }
  const beans = (parsed && typeof parsed.beans === 'object' && parsed.beans) || {};
  let dir = typeof beans.path === 'string' && beans.path.trim() ? beans.path.trim() : '.beans';
  const resolved = path.resolve(projectPath, dir);
  const rel = path.relative(projectPath, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) dir = '.beans';
  return {
    dir: path.resolve(projectPath, dir),
    prefix: typeof beans.prefix === 'string' ? beans.prefix : '',
  };
}

function walkBeanFiles(dir) {
  const files = [];
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return files; }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!entry.name.startsWith('.')) files.push(...walkBeanFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(full);
    }
  }
  return files;
}

function listBeans(projectPath, dir) {
  if (!fs.existsSync(dir)) return [];
  const rel = path.relative(fs.realpathSync(projectPath), fs.realpathSync(dir));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Invalid Beans folder.');
  return walkBeanFiles(dir).map((file) => ({
    ...parseBeanFile(fs.readFileSync(file, 'utf8'), file),
    archived: path.relative(dir, file).split(path.sep)[0] === 'archive',
  }));
}

module.exports = { readConfig, listBeans, parseYaml, parseBeanFile };
