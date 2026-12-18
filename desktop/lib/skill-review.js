'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const { writeJson } = require('./store');
const { isAgent } = require('./agents');

const digest = text => crypto.createHash('sha256').update(text).digest('hex');

function reviewStore(libraryDir, projectPath, agent) {
  if (!isAgent(agent)) throw new Error('Choose an agent.');
  const project = fs.realpathSync(projectPath);
  const dir = path.join(libraryDir, '.reviews', digest(project), agent);
  const file = path.join(dir, 'index.json');
  const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { drafts: [], approvals: [] };
  function source(hash) {
    if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('Invalid skill revision.');
    return path.join(dir, hash + '.md');
  }
  function text(hash) {
    const file = source(hash);
    if (!fs.lstatSync(file).isFile()) throw new Error('Expected a local skill revision.');
    const body = fs.readFileSync(file, 'utf8');
    if (digest(body) !== hash) throw new Error('Skill revision changed. Import it again.');
    return body;
  }
  function put(content) {
    fs.mkdirSync(dir, { recursive: true });
    const hash = digest(content);
    if (!fs.existsSync(source(hash))) fs.writeFileSync(source(hash), content, { flag: 'wx', mode: 0o600 });
    text(hash);
    return hash;
  }
  return { ...data, text, source, put, save: () => writeJson(file, data) };
}

function metadata(text) {
  const block = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1] || '';
  const pick = key => block.match(new RegExp('^' + key + ':[ \\t]*(.+)$', 'im'))?.[1].slice(0, 100).trim();
  return { version: pick('version'), license: pick('license') };
}

// Only the selected Markdown is imported. Detect references without opening
// paths or contacting services named inside untrusted instructions.
function inspectMarkdown(text) {
  const findings = [];
  function find(label, regex) {
    const matches = new Set();
    for (const match of text.matchAll(regex)) {
      matches.add(match[1].slice(0, 120));
      if (matches.size >= 12) break;
    }
    if (matches.size) findings.push(label + ' · ' + [...matches].join(', '));
  }
  find('Files not bundled', /(?:\]\(|`|\s)((?!https?:)[\w./-]+\.(?:md|py|js|ts|sh|json|yaml|yml|txt|toml))\b/gi);
  find('Check tools locally', /\b(npm|npx|python3?|pip|uvx?|curl|wget|git|gh|bash|node|docker|bd|tmux|rtk|graphify)\b/gi);
  find('Check agent requirements', /\b(Claude|Codex|Gemini|Cursor|sub[- ]?agents?|spawn_agent|Task tool)\b/gi);
  find('Check external destinations', /\b(https?:\/\/[^/\s)`]+)/gi);
  find('Review instructions carefully', /\b(sudo|eval|chmod|rm\s+-rf|ignore\s+previous|bypass\s+permissions|\.env|private key|API[_ -]key)\b/gi);
  return findings;
}

function changes(previous, updated) {
  if (previous === null) return '';
  if (previous === updated) return 'No content changes.';
  const a = previous.split('\n'), b = updated.split('\n');
  let i = 0, endA = a.length, endB = b.length;
  while (i < endA && i < endB && a[i] === b[i]) i++;
  while (endA > i && endB > i && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  return ['From line ' + (i + 1), ...a.slice(i, endA).map(s => '- ' + s), ...b.slice(i, endB).map(s => '+ ' + s)].join('\n');
}

module.exports = { reviewStore, digest, metadata, inspectMarkdown, changes };
