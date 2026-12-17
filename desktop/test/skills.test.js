'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const skills = require('../lib/skills');

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentide-skills-'));
  const libraryDir = path.join(root, 'library');
  const projectPath = path.join(root, 'projekt');
  const uploads = path.join(root, 'uploads');
  fs.mkdirSync(projectPath);
  fs.mkdirSync(uploads);
  const write = (name, text) => {
    const file = path.join(uploads, name);
    fs.writeFileSync(file, text);
    return file;
  };
  return { root, libraryDir, projectPath, write, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

const read = (file) => fs.readFileSync(file, 'utf8');

test('instructionFileFor picks a file per agent', () => {
  assert.equal(skills.instructionFileFor('claude'), 'CLAUDE.md');
  assert.equal(skills.instructionFileFor('gemini'), 'GEMINI.md');
  assert.equal(skills.instructionFileFor('codex'), 'AGENTS.md');
  assert.equal(skills.instructionFileFor('unknown'), 'AGENTS.md');
});

test('slugify gives safe ids', () => {
  assert.equal(skills.slugify('Kodgranskning på Svenska!'), 'kodgranskning-pa-svenska');
  assert.equal(skills.slugify('../../etc/passwd'), 'etc-passwd');
  assert.equal(skills.slugify('   '), 'skill');
  assert.match(skills.slugify('x'.repeat(200)), /^[a-z0-9-]{1,64}$/);
});

test('parseSkillText reads frontmatter or the heading and first paragraph', () => {
  assert.deepEqual(skills.parseSkillText('---\nname: Review\ndescription: "Review code carefully."\n---\n# Other\n', 'x'),
    { name: 'Review', description: 'Review code carefully' });
  assert.deepEqual(skills.parseSkillText('# Testing\n\nWrite tests first\nand run them.\n\nMore text.', 'x'),
    { name: 'Testing', description: 'Write tests first and run them' });
  assert.deepEqual(skills.parseSkillText('Bara text', 'filnamn'), { name: 'filnamn', description: 'Bara text' });
});

test('import saves to the library, copies to the project and writes a line in CLAUDE.md', () => {
  const t = setup();
  try {
    const file = t.write('review.md', '---\nname: Code review\ndescription: Reviews changes\n---\nContents\n');
    const result = skills.importSkillFiles({ libraryDir: t.libraryDir, projectPath: t.projectPath, agent: 'claude', files: [file] });
    assert.equal(result.added.length, 1);
    assert.equal(result.added[0].id, 'code-review');
    assert.equal(result.added[0].enabled, true);
    assert.match(result.notes[0], /CLAUDE\.md/);
    assert.ok(fs.existsSync(path.join(t.libraryDir, 'code-review.md')));
    assert.ok(fs.existsSync(path.join(t.projectPath, '.agents/skills/code-review.md')));
    const claude = read(path.join(t.projectPath, 'CLAUDE.md'));
    assert.equal(claude,
      '<!-- agentide:skills -->\n'
      + '- **Code review** – Read `.agents/skills/code-review.md`.\n'
      + '<!-- /agentide:skills -->\n');
    assert.ok(!fs.existsSync(path.join(t.projectPath, 'AGENTS.md')));

    // Importing the same file again replaces it instead of duplicating it.
    fs.writeFileSync(file, '---\nname: Code review\ndescription: New description\n---\n');
    skills.importSkillFiles({ libraryDir: t.libraryDir, projectPath: t.projectPath, agent: 'claude', files: [file, file] });
    const lines = read(path.join(t.projectPath, 'CLAUDE.md')).split('\n').filter((l) => l.startsWith('- '));
    assert.deepEqual(lines, ['- **Code review** – Read `.agents/skills/code-review.md`.']);
    assert.match(read(path.join(t.projectPath, '.agents/skills/code-review.md')), /New description/);
    assert.deepEqual(fs.readdirSync(t.libraryDir), ['code-review.md']);
  } finally { t.cleanup(); }
});

test('import rejects wrong file types and files that are too large', () => {
  const t = setup();
  try {
    const txt = t.write('notes.txt', 'hej');
    const big = t.write('stor.md', 'x'.repeat(skills.MAX_SKILL_BYTES + 1));
    const result = skills.importSkillFiles({ libraryDir: t.libraryDir, projectPath: t.projectPath, agent: 'codex', files: [txt, big, path.join(t.root, 'saknas.md')] });
    assert.equal(result.added.length, 0);
    assert.equal(result.notes.length, 3);
    for (const note of result.notes) assert.match(note, /^Skipped/);
  } finally { t.cleanup(); }
});

test('checking and unchecking is idempotent and keeps text outside the block', () => {
  const t = setup();
  try {
    const agents = path.join(t.projectPath, 'AGENTS.md');
    const original = '# My project\n\nOwn rules that must not be touched.\n';
    fs.writeFileSync(agents, original);
    fs.mkdirSync(t.libraryDir);
    fs.writeFileSync(path.join(t.libraryDir, 'testa.md'), '# Testing\n\nRun the tests.\n');
    fs.writeFileSync(path.join(t.libraryDir, 'bygga.md'), '# Bygga\n\nBygg appen.\n');
    const opts = { libraryDir: t.libraryDir, projectPath: t.projectPath, agent: 'codex' };

    assert.deepEqual(skills.listSkills(opts).map((s) => [s.id, s.enabled]), [['bygga', false], ['testa', false]]);
    skills.setSkillEnabled({ ...opts, id: 'testa', enabled: true });
    const once = read(agents);
    skills.setSkillEnabled({ ...opts, id: 'testa', enabled: true });
    assert.equal(read(agents), once, 'checking twice gives the same file');
    assert.ok(once.startsWith(original));
    skills.setSkillEnabled({ ...opts, id: 'bygga', enabled: true });
    const both = read(agents);
    skills.setSkillEnabled({ ...opts, id: 'testa', enabled: true });
    assert.equal(read(agents), both);
    assert.deepEqual(skills.listSkills(opts).map((s) => [s.id, s.enabled]), [['bygga', true], ['testa', true]]);
    assert.equal((read(agents).match(/agentide:skills -->/g) || []).length, 2, 'one start and one end marker');

    // The user adds text after the block; it must stay.
    fs.appendFileSync(agents, '\n## Afterwards\nMore own text.\n');
    skills.setSkillEnabled({ ...opts, id: 'testa', enabled: false });
    assert.match(read(agents), /bygga\.md/);
    assert.doesNotMatch(read(agents), /testa\.md/);
    assert.match(read(agents), /## Afterwards\nMore own text\.\n$/);
    const note = skills.setSkillEnabled({ ...opts, id: 'bygga', enabled: false }).note;
    assert.match(note, /AGENTS\.md/);
    assert.equal(read(agents), original + '\n## Afterwards\nMore own text.\n', 'an empty block is removed entirely');
    assert.ok(fs.existsSync(path.join(t.projectPath, '.agents/skills/testa.md')), 'the copy may stay');

    // Unchecking when nothing is checked changes nothing.
    const before = read(agents);
    assert.equal(skills.setSkillEnabled({ ...opts, id: 'testa', enabled: false }).ok, true);
    assert.equal(read(agents), before);
  } finally { t.cleanup(); }
});

test('the last uncheck removes a file that only held the block', () => {
  const t = setup();
  try {
    fs.mkdirSync(t.libraryDir);
    fs.writeFileSync(path.join(t.libraryDir, 'design.md'), '# Design\n');
    const opts = { libraryDir: t.libraryDir, projectPath: t.projectPath, agent: 'gemini', id: 'design' };
    skills.setSkillEnabled({ ...opts, enabled: true });
    assert.match(read(path.join(t.projectPath, 'GEMINI.md')), /- \*\*Design\*\* – Read `\.agents\/skills\/design\.md`/);
    assert.equal(skills.listSkills({ ...opts, agent: 'claude' })[0].enabled, false, 'right file per agent');
    skills.setSkillEnabled({ ...opts, enabled: false });
    assert.ok(!fs.existsSync(path.join(t.projectPath, 'GEMINI.md')));
  } finally { t.cleanup(); }
});

test('one upload creates one short reference for the selected agent only', () => {
  const t = setup();
  try {
    const file = t.write('notes.md', '# Notes\n\n' + 'Long instructions. '.repeat(300));
    const opts = { libraryDir: t.libraryDir, projectPath: t.projectPath };
    skills.importSkillFiles({ ...opts, agent: 'codex', files: [file, file] });
    const reference = ['- **Notes** – Read `.agents/skills/notes.md`.'];
    const lines = (name) => skills.readManagedBlock(path.join(t.projectPath, name), 'skills');
    assert.deepEqual(lines('AGENTS.md'), reference);
    assert.deepEqual(lines('CLAUDE.md'), []);
    assert.deepEqual(lines('GEMINI.md'), []);
    skills.setSkillEnabled({ ...opts, agent: 'gemini', id: 'notes', enabled: true });
    skills.setSkillEnabled({ ...opts, agent: 'codex', id: 'notes', enabled: false });
    assert.deepEqual(lines('AGENTS.md'), []);
    assert.deepEqual(lines('GEMINI.md'), reference);
    assert.equal(read(path.join(t.projectPath, '.agents/skills/notes.md')), read(file));
  } finally { t.cleanup(); }
});

test('skill activation never writes through a linked project directory', { skip: process.platform === 'win32' }, () => {
  const t = setup();
  try {
    const file = t.write('notes.md', '# Notes');
    const opts = { libraryDir: t.libraryDir, projectPath: t.projectPath, agent: 'codex' };
    skills.importSkillFiles({ libraryDir: t.libraryDir, files: [file] });
    fs.symlinkSync(t.root, path.join(t.projectPath, '.agents'));
    assert.throws(() => skills.setSkillEnabled({ ...opts, id: 'notes', enabled: true }), /symbolic link/);
    assert.equal(fs.existsSync(path.join(t.root, 'skills')), false);
    assert.equal(fs.existsSync(path.join(t.projectPath, 'AGENTS.md')), false);
  } finally { t.cleanup(); }
});

test('invalid ids and unknown skills are rejected', () => {
  const t = setup();
  try {
    const opts = { libraryDir: t.libraryDir, projectPath: t.projectPath, agent: 'claude', enabled: true };
    assert.throws(() => skills.setSkillEnabled({ ...opts, id: '../hack' }), /Invalid skill id/);
    assert.throws(() => skills.setSkillEnabled({ ...opts, id: 'missing' }), /not found in the library/);
    assert.throws(() => skills.deleteSkill({ libraryDir: t.libraryDir, id: '../../x' }), /Invalid skill id/);
    assert.throws(() => skills.setSkillEnabled({ ...opts, projectPath: 'relativ', id: 'x' }), /absolut/);
  } finally { t.cleanup(); }
});

test('deleteSkill and skillPromptFor', () => {
  const t = setup();
  try {
    fs.mkdirSync(t.libraryDir);
    fs.writeFileSync(path.join(t.libraryDir, 'triage.md'), '---\nname: Triage\ndescription: Sort issues\n---\n');
    const prompt = skills.skillPromptFor({ libraryDir: t.libraryDir, projectPath: t.projectPath, ids: ['triage', 'saknas', '../x'] });
    assert.equal(prompt, 'Skills for this step (read the file before doing this kind of work):\n- Triage – Sort issues: `.agents/skills/triage.md`');
    assert.ok(fs.existsSync(path.join(t.projectPath, '.agents/skills/triage.md')));
    assert.equal(skills.skillPromptFor({ libraryDir: t.libraryDir, projectPath: t.projectPath, ids: [] }), '');
    assert.deepEqual(skills.deleteSkill({ libraryDir: t.libraryDir, id: 'triage' }), { ok: true });
    assert.deepEqual(skills.listSkills({ libraryDir: t.libraryDir, projectPath: t.projectPath, agent: 'claude' }), []);
  } finally { t.cleanup(); }
});
