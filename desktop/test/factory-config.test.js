'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { defaultConfig, loadConfig, saveConfig, templates, validateConfig, route } = require('../lib/factory-config');

function fixture(t) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-config-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  return project;
}

test('Factory suggests templates without touching the project or running scripts', (t) => {
  const p = fixture(t);
  fs.mkdirSync(path.join(p, 'backend'));
  assert.equal(loadConfig(p).template, 'backend');
  assert.deepEqual(fs.readdirSync(p), ['backend']);
  const app = path.join(p, 'desktop');
  fs.mkdirSync(app);
  fs.writeFileSync(path.join(app, 'main.js'), 'throw Error()');
  assert.equal(defaultConfig(p).cwd, 'desktop');
  assert.equal(defaultConfig(p).lines[0].paths[0], 'desktop/renderer/style.css');
  assert.equal(defaultConfig(app).cwd, '.');
  for (const template of Object.values(templates(p))) {
    assert.equal(validateConfig(template).mode, 'Factory');
    assert.equal(template.workflow.defaultView, 'list');
  }
});

test('one project definition preserves graph positions, conditional repairs and station settings', (t) => {
  const p = fixture(t);
  const c = defaultConfig(p);
  const build = c.workflow.nodes.find(({ id }) => id === 'build');
  Object.assign(build, { x: 97, y: 120, agent: 'codex', skills: ['tdd'] });
  const repair = c.workflow.edges.find(({ when }) => when === 'repair');
  repair.limit = 1;
  for (const mode of ['Factory', 'Assisted', 'Autonomous']) {
    c.mode = mode;
    saveConfig(p, c);
    assert.deepEqual(loadConfig(p), c);
    assert.deepEqual(route(c, 'low'), ['triage', 'plan', 'build', 'risk', 'verify', 'ready']);
    assert.deepEqual(route(c, 'high').slice(-4), ['verify', 'review', 'human', 'ready']);
    assert.equal(route(c, 'low', true).at(-2), 'review');
  }
});

test('no graph can bypass Verify or mandatory review, loop without limits or lose the exit', (t) => {
  const p = fixture(t);
  for (const change of [
    (c) => { c.workflow.edges.find((e) => e.from === 'build').to = 'ready'; },
    (c) => { c.workflow.edges.find((e) => e.when === 'repair').limit = 0; },
    (c) => { c.workflow.edges.find((e) => e.when === 'high').to = 'ready'; },
    (c) => { c.workflow.edges.find((e) => e.when === 'notHigh').to = 'build'; },
    (c) => { c.workflow.edges.pop(); },
    (c) => { c.workflow.edges.push(c.workflow.edges[0]); },
    (c) => { c.mode = 'other'; },
    (c) => { c.lines[0].paths = ['../**']; },
    (c) => { c.checks.unit = ['npm', 'run', 'trick']; },
    (c) => { c.checks.extra = ['npm', 'run', '-v']; },
    (c) => { c.highRequiresHuman = false; },
  ]) {
    const config = defaultConfig(p);
    change(config);
    assert.throws(() => saveConfig(p, config));
  }
  assert.deepEqual(fs.readdirSync(p), []);
});

test('refuse symlinks for rules directory and file', { skip: process.platform === 'win32' }, (t) => {
  const p = fixture(t);
  const other = fixture(t);
  const config = defaultConfig(p);
  const dir = path.join(p, '.agentide');
  fs.symlinkSync(other, dir);
  assert.throws(() => saveConfig(p, config));
  assert.throws(() => loadConfig(p));
  fs.unlinkSync(dir);
  fs.mkdirSync(dir);
  fs.symlinkSync(path.join(other, 'rules'), path.join(dir, 'factory.json'));
  assert.throws(() => saveConfig(p, config));
  assert.throws(() => loadConfig(p));
  assert.deepEqual(fs.readdirSync(other), []);
});
