'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { canWrite } = require('./factory');

const editInstructions = [
  'Work read-only. The app alone applies changes after checking your contract. Never write files, run tests or modify Beads.',
  'End with exactly one fenced JSON block containing {"edits":[{"path":"relative/file","before":"unique exact text","after":"replacement text"}]}.',
  'For a new file use an empty before. Return an empty edits array if already satisfied. Do not output an edits block if blocked.',
].join('\n');

function readFile(root, name) {
  if (typeof name !== 'string' || /[\0\\:]/.test(name) ||
      name.split('/').some(s => !s || s === '.' || s === '..' || /^(\.git|\.beads|node_modules)$/i.test(s))) {
    throw new Error('Invalid project path.');
  }
  const file = path.join(root, name);
  let dir = root;
  for (const part of name.split('/').slice(0, -1)) {
    dir = path.join(dir, part);
    const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw new Error('Unsafe parent directory: ' + name);
  }
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 2 ** 20) throw new Error('Expected a small local text file: ' + name);
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
}

function applyEdits(project, contract, reply) {
  const match = /(?:^|\n)```json\s*\n([\s\S]*?)\n```\s*$/.exec(reply);
  if (!match) throw new Error('Build did not supply an edit proposal. Review its reply.');
  const { edits } = JSON.parse(match[1]);
  if (!Array.isArray(edits) || edits.length > 100) throw new Error('Invalid edit proposal.');
  const staged = new Map();
  const root = fs.realpathSync(project);
  for (const { path: name, before, after } of edits) {
    if (typeof name !== 'string' || !canWrite(contract, name)) throw new Error('Contract denied edit: ' + name);
    if (typeof before !== 'string' || typeof after !== 'string') throw new Error('Expected text edits.');
    const item = staged.get(name) || { original: readFile(root, name) };
    const source = item.value ?? item.original;
    if (before === '' ? source !== null : !source?.includes(before) || source.indexOf(before) !== source.lastIndexOf(before)) {
      throw new Error('Expected a unique match in ' + name);
    }
    item.value = source === null ? after : source.replace(before, () => after);
    staged.set(name, item);
  }
  for (const [name, { original, value }] of staged) {
    if (readFile(root, name) !== original) throw new Error('File changed during Build: ' + name);
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (original === null) fs.writeFileSync(file, value, { flag: 'wx' });
    else {
      const tmp = file + '.' + crypto.randomUUID() + '.tmp';
      fs.writeFileSync(tmp, value, { flag: 'wx', mode: fs.statSync(file).mode });
      try { fs.renameSync(tmp, file); }
      finally { fs.rmSync(tmp, { force: true }); }
    }
  }
  return [...staged].map(([file, change]) => ({ file, ...change }));
}

module.exports = { applyEdits, editInstructions };
