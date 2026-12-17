'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { assess, permissions, canWrite, inventory, compare, fingerprint } = require('../lib/factory');

function rules() {
  return {
    checks: { unit: ['npm', 'test'], smoke: ['npm', 'run', 'smoke'], duplicate: ['npm', 'test'], lint: ['npm', 'run', 'lint'] },
    required: ['unit'], fromMedium: ['smoke'], review: 'medium',
    lines: [
      { name: 'Style', paths: ['renderer/style.css'], risk: 'low' },
      { name: 'Agent', paths: ['lib/chat.js'], risk: 'medium', required: ['duplicate'] },
      { name: 'Core', paths: ['preload.js', 'main.js'], risk: 'high' },
    ],
  };
}

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-inventory-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('risk and check requirements accumulate across lines; duplicate commands run once', () => {
  const config = rules();
  const low = assess(config, ['renderer/style.css']);
  assert.equal(low.risk, 'low');
  assert.equal(low.requiresHuman || low.uncertain || low.requiresReview, false);
  assert.deepEqual(low.checks, ['unit']);
  assert.ok(low.reasons.some(r => r.includes('visual')));
  const medium = assess(config, ['renderer/style.css', 'lib/chat.js']);
  assert.equal(medium.risk, 'medium');
  assert.equal(medium.requiresReview, true);
  assert.deepEqual(medium.checks, ['unit', 'smoke']);
  assert.deepEqual(medium.lines, ['Style', 'Agent']);
  assert.equal(medium.checkAliases.duplicate, 'unit');
  config.lines.push({ name: 'UI', paths: ['renderer/**'], risk: 'medium', required: ['lint'] });
  const result = assess(config, ['renderer/style.css']);
  assert.deepEqual(result.lines, ['Style', 'UI']);
  assert.deepEqual(result.checks, ['unit', 'lint', 'smoke']);
  assert.ok(result.reasons.includes('UI requires lint.'));
});

test('disabled and weakened lines cannot disable locked checks or human review', () => {
  const config = rules();
  config.lines = [{ name: 'All', risk: 'low', paths: ['**'] }];
  config.required = config.fromMedium = [];
  config.highRequiresHuman = false;
  for (const mode of ['Factory', 'Assisted', 'Autonomous']) {
    const result = assess({ ...config, mode }, [{ oldPath: 'desktop/preload.js', newPath: 'desktop/renderer/style.css' }]);
    assert.equal(result.risk, 'high');
    assert.equal(result.requiresHuman, true);
    assert.deepEqual(result.checks, ['unit', 'smoke']);
  }
  for (const name of ['main.js', 'package.json', '.agentide/factory.json', 'desktop/.npmrc', 'release.zip']) {
    assert.equal(assess(config, [name]).risk, 'high');
  }
  assert.equal(assess(config, ['desktop/renderer/board.js']).risk, 'medium');
  config.lines[0].enabled = false;
  assert.equal(assess(config, ['renderer/style.css']).uncertain, true);
});

test('missing evidence, invalid paths and unknown files are never automatic', () => {
  for (const changes of [[], ['../main.js'], ['/a'], ['new-file'], [{}]]) {
    const result = assess(rules(), changes);
    assert.equal(result.risk, 'high');
    assert.equal(result.uncertain, true);
    assert.equal(result.requiresHuman, true);
  }
  const config = rules();
  delete config.checks.unit;
  assert.equal(assess(config, ['renderer/style.css']).uncertain, true);
  assert.equal(assess(rules(), ['renderer/style.css'], { incomplete: true }).uncertain, true);
});

test('a contract narrows paths and binds the extra checks to its acceptance criteria', () => {
  const contract = { scope: ['renderer/**/*.css', 'test/?.js'], protected: ['renderer/private/**'], done_when: [{ check: 'lint' }] };
  for (const file of ['renderer/style.css', 'renderer/nested/dir/other.css', 'test/a.js']) {
    assert.equal(canWrite(contract, file), true);
  }
  for (const file of ['renderer/style.js', 'renderer/../app.css', 'renderer/PRIVATE/x.css', 'test/aa.js', 'preload.js']) {
    assert.equal(canWrite(contract, file), false);
  }
  assert.equal(canWrite({ scope: ['**'] }, '.git/config'), false);
  assert.equal(canWrite(null, 'main.js'), false);
  const assessment = assess(rules(), ['renderer/style.css', 'lib/chat.js'], { contract });
  assert.equal(assessment.violations.length, 1);
  assert.match(assessment.violations[0], /lib\/chat\.js/);
  assert.ok(assessment.checks.includes('lint'));
});

test('plan mode and enforcement gate command and write permissions', () => {
  for (const stage of ['triage', 'plan', 'risk', 'review', 'human']) {
    const result = permissions(stage);
    assert.equal(result.allowed, true);
    assert.equal(result.canRun || result.canWrite, false);
  }
  for (const stage of ['build', 'verify']) {
    assert.equal(permissions(stage, { plan: true }).allowed, false);
    assert.equal(permissions(stage, { unattended: true }).allowed, false);
    assert.equal(permissions(stage, { unattended: true, enforced: true }).canRun, true);
  }
  assert.equal(permissions('verify').canWrite, false);
  assert.equal(permissions('build').canWrite, true);
  assert.equal(permissions('other').allowed, false);
});

test('manifest ignores pre-existing edits, notices both ends of a move, deletions and same-size edits', async t => {
  const dir = fixture(t);
  const file = (name) => path.join(dir, name);
  for (const name of ['untouched', 'remove', 'main.js', 'style.css']) fs.writeFileSync(file(name), 'before');
  const before = await inventory(dir);
  assert.equal(before.incomplete, false);
  assert.equal(before.git, false);
  assert.deepEqual(compare(before, await inventory(dir)).changes, []);
  fs.renameSync(file('main.js'), file('new'));
  fs.unlinkSync(file('remove'));
  fs.writeFileSync(file('style.css'), 'change');
  const after = await inventory(dir);
  assert.notEqual(after.version, before.version);
  assert.deepEqual(compare(before, after).changes, ['main.js', 'new', 'remove', 'style.css']);
  const missing = await inventory(file('absent'));
  assert.equal(compare(before, missing).incomplete, true);
});

test('links are recorded without reading outside, and permissions are versioned', { skip: process.platform === 'win32' }, async t => {
  const dir = fixture(t), outside = fixture(t);
  fs.mkdirSync(path.join(dir, 'renderer'));
  const name = path.join(dir, 'renderer', 'style.css');
  fs.writeFileSync(name, 'x');
  fs.chmodSync(name, 0o644);
  const first = await inventory(dir);
  fs.chmodSync(name, 0o755);
  const delta = compare(first, await inventory(dir));
  assert.deepEqual(delta.permissionChanges, ['renderer/style.css']);
  assert.equal(assess(rules(), delta.changes, delta).risk, 'high');
  fs.symlinkSync(outside, path.join(dir, 'link'));
  const linked = await inventory(dir);
  fs.writeFileSync(path.join(outside, 'outside.txt'), 'content');
  assert.equal(linked.version, (await inventory(dir)).version);
  assert.deepEqual(compare(first, linked).linkChanges, ['link']);
});

test('Git index-only changes are visible alongside unstaged and untracked files', async t => {
  const dir = fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
  try { git('init', '-q'); } catch (error) {
    if (error.code === 'ENOENT') return t.skip('Git unavailable');
    throw error;
  }
  const write = (file, value) => fs.writeFileSync(path.join(dir, file), value);
  write('staged', 'base'); write('dirty', 'prior work');
  git('add', 'staged', 'dirty');
  const before = await inventory(dir);
  assert.equal(before.git, true);
  write('staged', 'changed');
  git('add', 'staged');
  write('staged', 'base');
  const indexOnly = await inventory(dir);
  assert.equal(indexOnly.filesVersion, before.filesVersion);
  assert.notEqual(indexOnly.version, before.version);
  write('dirty', 'later work'); write('a file', 'new');
  const diff = compare(before, await inventory(dir));
  assert.equal(diff.incomplete, false);
  assert.deepEqual(diff.changes, ['a file', 'dirty', 'staged']);
});

test('approval binds the saved rules, approved command, npm manifests and both working directories', async t => {
  const dir = fixture(t), config = { ...rules(), cwd: 'desktop' };
  fs.mkdirSync(path.join(dir, 'desktop'));
  fs.mkdirSync(path.join(dir, '.agentide'));
  let expected = await fingerprint(dir, config);
  assert.equal(await fingerprint(dir, Object.fromEntries(Object.entries(config).reverse())), expected);
  config.checks.unit = ['npm', 'run', 'test'];
  assert.notEqual(await fingerprint(dir, config), expected);
  expected = await fingerprint(dir, config);
  for (const file of ['.agentide/factory.json', '.npmrc', 'desktop/.npmrc', 'desktop/package.json', 'package-lock.json']) {
    fs.writeFileSync(path.join(dir, file), '{}');
    const changed = await fingerprint(dir, config);
    assert.notEqual(changed, expected, file);
    expected = changed;
  }
  await assert.rejects(fingerprint(dir, { cwd: '..' }), /working directory/);
});

test('a symlink cannot stand in for local Factory rules or package scripts', { skip: process.platform === 'win32' }, async t => {
  const dir = fixture(t), outside = fixture(t);
  fs.writeFileSync(path.join(outside, 'scripts'), '{}');
  fs.symlinkSync(path.join(outside, 'scripts'), path.join(dir, 'package.json'));
  await assert.rejects(fingerprint(dir, rules()), /regular file/);
  fs.unlinkSync(path.join(dir, 'package.json'));
  fs.symlinkSync(outside, path.join(dir, '.agentide'));
  await assert.rejects(fingerprint(dir, rules()), /directory/);
});
