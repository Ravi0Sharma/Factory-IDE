'use strict';

// Smoke test for the chat app: starts the real Electron main process, preload and
// renderer with a temporary profile and project, then drives the UI through
// webContents.executeJavaScript. The agent is local and simulated. Beads and rtk are real.
//
// Run with: npm run smoke   (node launch.js smoke.js)

const { app, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { instructionFileFor } = require('./lib/skills');

const tmp = process.env.AGENTIDE_SMOKE_DIR;
if (!tmp) throw new Error('Start the test with npm run smoke.');
const userData = path.join(tmp, 'profile');
const project = path.join(tmp, 'smoke projekt');
let selectedProject = project;
process.env.AGENTIDE_USER_DATA = userData;

fs.mkdirSync(project);
fs.writeFileSync(path.join(project, 'AGENTS.md'), '# Own rules\n\nThis text must not change.\n');
fs.mkdirSync(path.join(userData, 'skills'), { recursive: true });
fs.writeFileSync(path.join(userData, 'skills', 'smoke-review.md'),
  '---\nname: Smoke review\ndescription: Review changes carefully\n---\n\n# Smoke review\n\nRead the diff.\n');
fs.writeFileSync(path.join(userData, 'ide.json'), JSON.stringify({
  projects: [],
  settings: { defaultAgent: 'codex', permissionMode: 'acceptEdits' },
}, null, 2));

const upload = path.join(tmp, 'notes.md');
fs.writeFileSync(upload, '# Project notes\n\nCheck documentation before making edits.\n');
dialog.showOpenDialog = async (_window, options) => ({
  canceled: false, filePaths: [options.properties.includes('openDirectory') ? selectedProject : upload],
});
dialog.showMessageBox = async () => ({ response: 0 });
const bin = path.join(tmp, 'bin');
fs.mkdirSync(bin);
const testEnv = { ...process.env, PATH: bin + path.delimiter + process.env.PATH };
require('./lib/agents').commandEnvironment = () => testEnv;
const beads = require('./lib/beads').createBeads(testEnv);
if (process.platform !== 'win32') {
  fs.writeFileSync(path.join(bin, 'codex'), `#!/bin/sh
/bin/cat >> prompts.txt
echo "$@" >> args.txt
echo '{"type":"thread.started","thread_id":"smoke-session"}'
if [ -f triage-test ]; then
  printf '%s\\n' '{"type":"item.completed","item":{"type":"agent_message","text":"Ready for implementation.\\n[[triage-ready]]"}}'
else
  echo '{"type":"item.completed","item":{"type":"agent_message","text":"Local **response**"}}'
fi
echo '{"type":"turn.completed"}'
`, { mode: 0o755 });
}

function finish(code) { app.exit(code); }

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };

async function exercise(win) {
  const js = (code) => win.webContents.executeJavaScript(code);
  const visible = (selector) => `(() => { const el = document.querySelector(${JSON.stringify(selector)});
    return !!el && !el.closest('[hidden]') && el.getClientRects().length > 0; })()`;
  async function wait(what, condition, timeout = 35000) {
    const until = Date.now() + timeout;
    for (;;) {
      const ok = typeof condition === 'function' ? await condition() : await js(condition);
      if (ok) return;
      if (Date.now() > until) {
        const toast = await js("document.querySelector('#toast')?.innerText || ''");
        throw new Error('Timed out waiting for: ' + what + (toast ? ' (toast: ' + toast + ')' : ''));
      }
      await sleep(100);
    }
  }
  const click = (selector) => js(`document.querySelector(${JSON.stringify(selector)}).click()`);

  // 1. Write a prompt before choosing the project.
  await wait('chattrutan #composer-input', visible('#composer-input'));
  await wait('agents', "document.querySelector('#agent-select').options.length > 0");
  await js("document.querySelector('#composer-input').value = 'Check the login flow'");
  await click('#choose-folder-big');
  await wait('project', visible('#messages'));
  for (const id of ['#open-folder', '#project-list', '#chat-list', '#new-chat', '#send', '#agent-select',
    '#step-select', '#permission-select', '#messages', '#toast']) {
    assert.ok(await js(`!!document.querySelector('${id}')`), id + ' saknas');
  }
  assert.match(await js("document.querySelector('#project-list').innerText"), /smoke projekt/);
  await wait('Beads setup', visible('#init-beads'));
  await click('#init-beads');
  await wait('Beads ready', `${visible('#new-bead-input')} && !document.querySelector('#new-bead-input').disabled`);
  assert.ok(fs.existsSync(path.join(project, '.beads/metadata.json')));
  assert.ok(fs.statSync(path.join(project, '.beads')).isDirectory());
  assert.equal(await js(visible('#init-beads')), false);

  await click('#panel-tab-memory');
  await wait('rtk detected', visible('[data-hook=codex]'));
  await click('[data-hook=codex]');
  await wait('rtk configured', () => read(path.join(project, '.codex/hooks.json')).includes('rtk hook codex'));
  await js("document.querySelector('#note-body').value = 'Remember smoke login.'");
  await click('#save-note');
  await wait('saved note', "document.querySelector('#note-count').innerText.startsWith('1 ')");

  await wait('memory review', visible('#lake [data-owner]'));
  await js("document.querySelector('#lake [data-owner]').value = 'Smoke'");
  await click('#lake [data-approve]');
  await wait('approved memory', visible('#lake [data-status=approved]'));

  // 2. Panel tabs switch panes; the steps tab lists the default steps.
  await click('#panel-tab-steps');
  await wait('stegfliken', visible('#step-list'));
  await wait('standardstegen', "/Triage/.test(document.querySelector('#step-list').innerText)");
  assert.match(await js("document.querySelector('#step-list').innerText"), /Review/);
  assert.ok(await js(visible('#add-step')), '#add-step is not visible');
  await click('#panel-tab-beads');
  await wait('the issues tab', `${visible('#panel-beads')} && !${visible('#step-list')}`);
  await click('#panel-tab-skills');
  await wait('skillsfliken', `${visible('#skill-list')} && !${visible('#panel-beads')}`);
  assert.ok(await js(visible('#upload-skills')), '#upload-skills is not visible');

  // 3. Tick a skill from the library: the line ends up in the agent's instruction file.
  const agent = await js("document.querySelector('#agent-select').value") || 'claude';
  const instructionFile = path.join(project, instructionFileFor(agent));
  const box = "#skill-list input[type=checkbox][data-skill-id='smoke-review']";
  await wait('skill-kryssrutan', `!!document.querySelector("${box}")`);
  assert.equal(await js(`document.querySelector("${box}").checked`), false);
  await click(box);
  await wait('raden i ' + path.basename(instructionFile),
    async () => read(instructionFile).includes('`.agents/skills/smoke-review.md`'));
  assert.ok(fs.existsSync(path.join(project, '.agents/skills/smoke-review.md')), 'the skill file was not copied');
  await wait('checked skill', `document.querySelector("${box}").checked && !document.querySelector("${box}").disabled`);
  assert.match(read(instructionFile), /<!-- agentide:skills -->\n- \*\*Smoke review\*\* – Read/);
  if (agent !== 'codex') {
    assert.ok(read(path.join(project, 'AGENTS.md')).startsWith('# Own rules\n\nThis text must not change.\n'));
  }

  // 4. Create an issue in Beads.
  await click('#panel-tab-beads');
  await wait('the new issue field', `${visible('#new-bead-input')} && !document.querySelector('#new-bead-input').disabled`);
  assert.match(read(path.join(project, 'AGENTS.md')), /^# Own rules\n\nThis text must not change\.\n[\s\S]*<!-- agentide:beads -->/);
  assert.match(read(path.join(project, 'CLAUDE.md')), /<!-- agentide:beads -->/);
  await js(`(() => {
    const input = document.querySelector('#new-bead-input');
    input.value = 'Smoke issue';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  })()`);
  await wait('the issue in the list', "/Smoke issue/.test(document.querySelector('#bead-list').innerText)");
  const [issue] = await beads.list(project);
  assert.equal(issue.title, 'Smoke issue');
  await click('.bead-row');
  await click('.link-bead');
  await wait('bead in composer', visible('#bead-link'));
  await click('#show-skills');
  await click('#upload-skills');
  await wait('inactive draft', visible('#skill-reviews [data-review=project-notes]'));
  assert.doesNotMatch(read(instructionFile), /project-notes/);
  await js(`(() => {
    const select = document.querySelector('#skill-reviews select[data-scope=project-notes]');
    select.value = 'project';
    select.dispatchEvent(new Event('change'));
    document.querySelector('#skill-reviews input[data-consent=project-notes]').click();
  })()`);
  await click('#skill-reviews [data-approve=project-notes]');
  await wait('uploaded skill', "document.querySelector('#skill-list input[data-skill-id=project-notes]')?.checked");
  assert.match(read(instructionFile), /\.agents\/skills\/project-notes\.md/);
  assert.match(read(instructionFile), /^# Own rules\n\nThis text must not change\./);
  await click('#panel-tab-steps');
  await click('[data-step-id=triage] .step-row');
  await wait('triage draft', "document.querySelector('#step-select').value === 'triage'");
  await click('#add-step');
  await js(`for (const [selector, value] of [['.step-name', 'Test login'], ['.step-prompt', 'Validate user sessions.']]) {
    const field = document.querySelector(selector);
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }`);
  await click('.step-skills input');
  await click('.editor-actions .primary');
  await wait('new step selected', "document.querySelector('.welcome .selected')?.innerText.includes('Test login')");
  assert.equal(await js("document.querySelector('#composer-input').value"), 'Check the login flow');
  assert.equal(await js("document.querySelectorAll('.chat-item').length"), 0);
  if (process.env.AGENTIDE_SCREENSHOT) {
    await js("document.getElementById('toast').replaceChildren()");
    await sleep(250);
    fs.writeFileSync(process.env.AGENTIDE_SCREENSHOT, (await win.webContents.capturePage()).resize({width: 1200}).toPNG());
  }
  if (process.platform !== 'win32') {
    await click('#send');
    await wait('chat response', "document.querySelector('.msg.assistant strong')?.innerText === 'response' && document.querySelector('#send').dataset.mode === 'send'");
    const prompt = read(path.join(project, 'prompts.txt'));
    assert.match(prompt, /Validate user sessions\./);
    assert.match(prompt, /Skills for this step/);
    assert.match(prompt, /\.agents\/skills\/smoke-review.md/);
    assert.match(prompt, /\.agents\/skills\/project-notes.md/);
    assert.ok(prompt.includes('bd show ' + issue.id));
    assert.match(prompt, /Remember smoke login/);
    assert.match(prompt, /rtk git status/);
    assert.ok(prompt.endsWith('Check the login flow'));
    await js("document.querySelector('#composer-input').value = 'Follow up'");
    await click('#new-chat');
    assert.equal(await js("document.querySelector('#composer-input').value"), '');
    await click('.chat-row');
    await wait('reopened chat', visible('.msg.assistant'));
    assert.equal(await js("document.querySelector('#composer-input').value"), 'Follow up');
    // The default model and effort add no flags; a new choice applies from the next message, also when resuming.
    assert.doesNotMatch(read(path.join(project, 'args.txt')), /-m |model_reasoning_effort/);
    assert.ok(await js(visible('#effort-pill')), 'Codex should offer effort');
    await js(`(() => {
      const input = document.querySelector('#model-input');
      input.value = 'smoke-model';
      input.dispatchEvent(new Event('change'));
      const effort = document.querySelector('#effort-select');
      effort.value = 'ultra';
      effort.dispatchEvent(new Event('change'));
    })()`);
    await wait('saved model and effort', "/smoke-model, effort ultra/.test(document.querySelector('#status-agent').innerText)");
    await js(`(() => {
      const input = document.querySelector('#model-input');
      input.value = '--yolo';
      input.dispatchEvent(new Event('change'));
    })()`);
    await wait('rejected model name', "document.querySelector('#model-input').value === 'smoke-model'");
    await click('#send');
    await wait('second response', "document.querySelectorAll('.msg.assistant').length === 2 && document.querySelector('#send').dataset.mode === 'send'");
    assert.match(read(path.join(project, 'args.txt')), /resume -m smoke-model -c model_reasoning_effort="ultra" smoke-session/);
    assert.ok(read(path.join(project, 'prompts.txt')).endsWith('Check the login flowFollow up'));
    await click('#show-skills');
    await wait('active project skill', `document.querySelector("${box}")?.checked`);
    await click(box);
    await wait('reference removed', () => !read(instructionFile).includes('smoke-review.md'));
    await js("document.querySelector('#composer-input').value = 'Check updated context'");
    const previous = read(path.join(project, 'prompts.txt'));
    await click('#send');
    await wait('updated chat', "document.querySelectorAll('.msg.assistant').length === 3 && document.querySelector('#send').dataset.mode === 'send'");
    const updated = read(path.join(project, 'prompts.txt')).slice(previous.length);
    assert.doesNotMatch(updated, /smoke-review\.md/);
    assert.match(updated, /project-notes\.md/);
    assert.match(updated, /Check updated context$/);
    await click('#panel-tab-steps');
    await click('[data-step-id=triage] .step-row');
    await wait('next step with same bead', `${visible('#bead-link')} && document.querySelector('#step-select').value === 'triage'`);
    assert.equal(await js("document.querySelectorAll('.msg').length"), 0);
  }
  // 5. Exercise the board against real files, including a project without Beads.
  await click('#show-board');
  await wait('project board', visible('[data-column=triage] .task-card'));
  selectedProject = path.join(tmp, 'Orchestrator');
  fs.mkdirSync(selectedProject);
  await click('#open-folder');
  await wait('setup from board', visible('#board-init'));
  await click('#board-init');
  await wait('empty board', `${visible('.empty-add')} && !document.querySelector('.task-card')`);
  assert.ok(fs.statSync(path.join(selectedProject, '.beads')).isDirectory());
  assert.ok(fs.existsSync(path.join(selectedProject, '.beads/metadata.json')));
  await click('#add-task');
  await js(`document.querySelector('.task-form input').value = 'Check sign-in on mobile';
    document.querySelector('.task-form textarea').value = 'Verify the redirect.';
    document.querySelector('.task-form').requestSubmit()`);
  await wait('new task', visible('[data-column=intake] .task-card'));
  await js(`(() => {
    const dataTransfer = new DataTransfer();
    const card = document.querySelector('.task-card');
    const target = document.querySelector('[data-column=review]');
    card.dispatchEvent(new DragEvent('dragstart', {dataTransfer}));
    target.dispatchEvent(new DragEvent('dragover', {dataTransfer}));
    target.dispatchEvent(new DragEvent('drop', {dataTransfer}));
    card.dispatchEvent(new DragEvent('dragend', {dataTransfer}));
  })()`);
  await wait('drag to review', visible('[data-column=review] .task-card'));
  await click('.task-main');
  assert.match(await js("document.querySelector('.task-body').innerText"), /Verify the redirect/);
  await js(`const stage = document.querySelector('#task-dialog .stage-select');
    stage.value = 'intake'; stage.dispatchEvent(new Event('change'))`);
  await wait('back in intake', visible('[data-column=intake] .task-card'));
  if (process.platform !== 'win32') {
    fs.writeFileSync(path.join(selectedProject, 'triage-test'), '');
    await click('.task-action');
    await wait('linked triage', `${visible('#bead-link')} && document.querySelector('#step-select').value === 'triage'`);
    await click('#send');
    await wait('approval question', visible('#build-request .primary'));
    assert.match(read(path.join(selectedProject, 'prompts.txt')), /\[\[triage-ready\]\]/);
    await click('#build-request .primary');
    await wait('new Build chat', "document.querySelector('#step-select').value === 'build' && document.querySelector('.msg.assistant')");
    await click('#show-board');
    await wait('in progress', visible('[data-column=working] .task-card'));
  }

  for (const [title, type, priority, column] of [
    ['Improve keyboard navigation', 'feature', 'normal', 'intake'],
    ['Restore unsent replies on restart', 'bug', 'high', 'triage'],
    ['Add filters for active sessions', 'feature', 'normal', 'triage'],
    ['Review stacked browser preview flow', 'task', 'high', 'review'],
    ['Update setup guide', 'task', 'low', 'ready'],
  ]) {
    const task = await beads.create(selectedProject, { title, type, priority });
    await beads.moveBead(selectedProject, task.id, task.column, column);
  }
  await click('#refresh-board');
  await wait('all columns loaded', 'document.querySelectorAll(".task-card").length === 6');
  if (process.env.AGENTIDE_BOARD_SCREENSHOT) {
    await js("document.getElementById('toast').replaceChildren()");
    await sleep(250);
    fs.writeFileSync(process.env.AGENTIDE_BOARD_SCREENSHOT, (await win.webContents.capturePage()).resize({width: 1400}).toPNG());
  }
  await js(`document.querySelector('#board-query').value = 'keyboard';
    document.querySelector('#board-query').dispatchEvent(new Event('input'))`);
  assert.equal(await js("document.querySelectorAll('.task-card').length"), 1);
  if (process.platform !== 'win32') {
    await click('.task-action');
    await wait('auto-build option', visible('#auto-build'));
    await click('#auto-build');
    assert.match(await js("document.querySelector('#composer-input').value"), /\n@build$/);
    await click('#send');
    await wait('automatic Build link', visible('#build-request button.ghost'));
    assert.equal(await js("document.querySelector('#build-request button.ghost').innerText"), 'Open Build');
    await click('#show-board');
    await wait('second task started', visible('[data-column=working] .task-card'));
    assert.equal(await js("document.querySelectorAll('[data-column=working] .task-card').length"), 1);
  }
  const config = path.join(project, '.beads/metadata.json');
  const existing = [config, instructionFile];
  const original = existing.map(read);
  await click('.project-item:not(.active) .project-row');
  await wait('project isolation', "document.querySelector('.task-card')?.innerText.includes('Smoke issue')");
  assert.deepEqual(existing.map(read), original);
  assert.equal(await js("document.querySelectorAll('.task-card').length"), 1);
  console.log('OK: composer, steps, skills, linked beads, project boards, drag and drop, triage and Build');
}

app.once('browser-window-created', (_event, win) => {
  win.webContents.on('console-message', (details) => {
    if (details.level === 'error') console.error('renderer:', details.message, details.sourceId, details.lineNumber);
  });
  win.webContents.once('did-finish-load', () => exercise(win).then(() => finish(0)).catch((error) => {
    console.error(error);
    finish(1);
  }));
});
setTimeout(() => {
  console.error('The smoke test took too long.');
  finish(1);
}, 150000);
require('./main.js');
