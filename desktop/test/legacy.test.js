'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const beans = require('../lib/legacy');

const REAL_BEAN = `---
# beans-9rix
title: Add Content Security Policy headers
status: scrapped
type: task
priority: normal
parent: beans-oe8n
---

The server sends no headers.

## Changes

- Restrict resource loading to same-origin by default
`;

const REAL_CONFIG = `beans:
  # Issue IDs
  prefix: beans-
  id_length: 4
worktree:
  setup: mise trust && mise setup
agent:
  enabled: true
`;

test('parseYaml handles beans config and lists', () => {
  const config = beans.parseYaml(REAL_CONFIG);
  assert.equal(config.beans.prefix, 'beans-');
  assert.equal(config.beans.id_length, 4);
  assert.equal(config.worktree.setup, 'mise trust && mise setup');
  assert.equal(config.agent.enabled, true);
  const fm = beans.parseYaml('title: "Citat: med kolon"\ntags:\n    - ui\n    - backend\nblocking: [beans-a1b2, beans-c3d4]\nnote: |\n  rad 1\n  rad 2\nempty:\n# kommentar\n');
  assert.equal(fm.title, 'Citat: med kolon');
  assert.deepEqual(fm.tags, ['ui', 'backend']);
  assert.deepEqual(fm.blocking, ['beans-a1b2', 'beans-c3d4']);
  assert.equal(fm.note, 'rad 1\nrad 2\n');
  assert.equal(fm.empty, null);
});

test('reads the issue fields used by the Beans importer', () => {
  const bean = beans.parseBeanFile(REAL_BEAN, 'beans-9rix--add-content-security-policy-headers.md');
  assert.equal(bean.id, 'beans-9rix');
  assert.equal(bean.title, 'Add Content Security Policy headers');
  assert.equal(bean.status, 'scrapped');
  assert.equal(bean.type, 'task');
  assert.equal(bean.priority, 'normal');
  assert.equal(bean.parent, 'beans-oe8n');
  assert.match(bean.body, /^The server sends/);
  assert.match(bean.body, /same-origin by default$/);
});

test('legacy filenames retain issue IDs across slug formats', () => {
  for (const [file, id] of [
    ['beans-9rix--test.md', 'beans-9rix'], ['beans-9rix.md', 'beans-9rix'],
    ['beans-9rix.test.md', 'beans-9rix'], ['9rix-test.md', '9rix'],
  ]) assert.equal(beans.parseBeanFile(REAL_BEAN, file).id, id);
});
