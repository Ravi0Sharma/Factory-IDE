'use strict';

// One Settings view: App applies everywhere, Project to the open folder.
window.createSettings = ({ state, $, h, icon, call, toast, armConfirm, permissions, agentLabel, currentAgent, agentOptionsFor, saveSettings, saveAgentOption, initBeads, reloadSkills }) => {
  const nav = $('settings-nav');
  const APP = { general: 'General', agents: 'Agents' };
  const PROJECT = { skills: 'Skills', memory: 'Memory', tasks: 'Tasks', shell: 'Shell output' };
  let section = 'general';
  let agent = null;
  let skills = [];

  const visible = () => state.view === 'settings';
  const field = (label, hint, input) => h('label', { class: 'setting' },
    h('span', { class: 'setting-text' }, h('strong', { text: label }), hint ? h('small', { text: hint }) : null), input);
  function select(options, value, onchange, label) {
    const node = h('select', { class: 'text-input', 'aria-label': label, onchange: () => onchange(node.value) },
      options.map(([id, text, disabled]) => h('option', { value: id, text, disabled })));
    node.value = value;
    return node;
  }

  function open(next, forAgent) {
    if (next) section = next;
    if (forAgent) agent = forAgent;
    render();
  }

  function render() {
    if (!visible()) return;
    if (!state.project && PROJECT[section]) section = 'general';
    const item = ([id, text]) => h('button', {
      type: 'button', class: 'chat-new' + (id === section ? ' active' : ''), 'aria-current': id === section ? 'page' : null,
      dataset: { section: id }, disabled: !!PROJECT[id] && !state.project, text, onclick: () => open(id),
    });
    nav.replaceChildren(h('h2', { text: 'App' }), ...Object.entries(APP).map(item), h('h2', { text: 'Project' }), ...Object.entries(PROJECT).map(item));
    document.querySelectorAll('[data-settings]').forEach((pane) => { pane.hidden = pane.dataset.settings !== section; });
    if (section === 'general') renderGeneral();
    else if (section === 'agents') renderAgents();
    else if (section === 'skills') loadSkills();
    else if (section === 'tasks') renderTasks();
    else loadIntegrations();
  }

  // ---------- app ----------
  function renderGeneral() {
    const agents = state.agents.map((a) => [a.id, a.available ? a.label : `${a.label} (not installed)`, !a.available]);
    $('settings-general').replaceChildren(
      field('Default agent', 'Used for new chats. Follows the last agent you pick in a new chat.',
        select(agents, state.settings.defaultAgent, (value) => saveSettings({ defaultAgent: value }), 'Default agent')),
      field('Permission mode', 'What agents may do without asking. Same setting as in the message box.',
        select(Object.entries(permissions), state.settings.permissionMode, (value) => saveSettings({ permissionMode: value }), 'Permission mode')));
  }

  function renderAgents() {
    $('settings-agents').replaceChildren(...state.agents.map((info) => {
      const { model, effort } = agentOptionsFor(info.id);
      const list = h('datalist', { id: 'models-' + info.id }, (info.models || []).map((name) => h('option', { value: name })));
      const input = h('input', { class: 'text-input', value: model, list: list.id, placeholder: 'Default model', maxlength: 100, spellcheck: 'false', 'aria-label': `Model for ${info.label}`,
        onchange: async () => { if (!await saveAgentOption(info.id, { model: input.value.trim() })) input.value = agentOptionsFor(info.id).model; } });
      const efforts = info.efforts || [];
      return h('section', { class: 'setting-group', dataset: { agent: info.id } },
        h('h3', {}, info.label, h('span', { class: 'chip subtle', text: info.available ? 'Installed' : 'Not installed' })),
        field('Model', "Empty uses the CLI's own default.", h('span', {}, input, list)),
        efforts.length ? field('Effort', '', select([['', 'Default effort'], ...efforts.map((level) => [level, level])], efforts.includes(effort) ? effort : '',
          (value) => saveAgentOption(info.id, { effort: value }), `Effort for ${info.label}`)) : null);
    }));
  }

  // ---------- skills ----------
  async function loadSkills() {
    const project = state.project;
    if (!project) return;
    agent = agent || currentAgent() || state.settings.defaultAgent;
    const wanted = agent;
    const found = await call('listSkills', project, wanted);
    if (project !== state.project || wanted !== agent) return;
    skills = Array.isArray(found) ? found : [];
    renderSkills();
  }
  const skillsChanged = () => Promise.all([loadSkills(), reloadSkills()]);

  function renderSkills() {
    $('skills-agent').replaceChildren(field('Agent', 'Each agent has its own choice of skills.',
      select(state.agents.map((a) => [a.id, a.label]), agent, (value) => { agent = value; loadSkills(); }, 'Agent')));
    window.renderSkillReviews($('skill-reviews'), { state, agent, call, loadSkills: skillsChanged });
    const file = state.agents.find((a) => a.id === agent)?.instructionFile || 'AGENTS.md';
    $('skills-instruction').replaceChildren('Checked skills get a short line in ', h('code', { text: file }), ` (${agentLabel(agent)}).`);
    renderStarters();
    const list = $('skill-list');
    if (!skills.length) {
      list.replaceChildren(h('li', { class: 'panel-empty', text: 'No saved skills. Upload .md files to add some.' }));
      return;
    }
    list.replaceChildren(...skills.map((skill) => {
      const name = skill.name || skill.id;
      const box = h('input', { type: 'checkbox', checked: !!skill.enabled, 'aria-label': `Use ${name}`, dataset: { skillId: skill.id }, onchange: () => toggleSkill(skill, box) });
      const del = h('button', { class: 'icon-button hover-action', type: 'button', title: 'Remove from library', 'aria-label': `Remove ${name}`,
        onclick: (e) => { e.preventDefault(); armConfirm(del, 'Remove?', () => removeSkill(skill)); } }, icon('trash'));
      const steps = state.steps.filter((s) => (s.skills || []).includes(skill.id)).map((s) => s.name);
      return h('li', { class: 'skill-item' + (skill.enabled ? ' enabled' : ''), dataset: { skillId: skill.id, testid: 'skill-item' } },
        h('label', { class: 'skill-label' }, box, h('span', { class: 'skill-text' },
          h('strong', { text: name }),
          steps.length ? h('small', { text: `Always included in ${steps.join(', ')}` }) : null,
          skill.description ? h('small', { text: skill.description }) : null,
          h('span', { class: 'skill-file mono', text: `.agents/skills/${skill.id}.md`, title: skill.file }))),
        del);
    }));
  }

  async function toggleSkill(skill, box) {
    const enabled = box.checked;
    box.disabled = true;
    const result = await call('setSkillEnabled', state.project, agent, skill.id, enabled);
    box.disabled = false;
    if (!result) { box.checked = !enabled; return; }
    await skillsChanged();
    toast(result.note || (enabled ? 'Skill checked.' : 'Skill unchecked.'));
  }

  async function uploadSkills() {
    const result = await call('uploadSkills', state.project, agent);
    if (!result) return;
    const notes = result.notes || [];
    const added = result.added || [];
    if (notes.length) notes.forEach((n) => toast(n, n.startsWith('Skipped ') ? 'error' : ''));
    else if (added.length) toast(`Added ${added.length} skill${added.length === 1 ? '' : 's'}.`);
    await skillsChanged();
  }

  async function renderStarters(add) {
    const project = state.project;
    const wanted = agent;
    const rows = await call('starterSkills', project, wanted, add);
    if (!rows || project !== state.project || wanted !== agent) return false;
    const label = { active: 'Added', draft: 'In review' };
    $('starter-skills').replaceChildren(...rows.map((skill) => {
      const button = h('button', { type: 'button', class: 'ghost small', text: label[skill.state] || 'Add', disabled: !!skill.state,
        'aria-label': `${label[skill.state] || 'Add'} ${skill.name}`,
        onclick: async () => {
          button.disabled = true;
          if (!await renderStarters(skill.id)) { button.disabled = false; return; }
          toast(`Review ${skill.name} before activation.`);
          await skillsChanged();
        } });
      const step = state.steps.find((s) => s.id === skill.station)?.name || 'Chat';
      return h('div', { class: 'setting', dataset: { starter: skill.id } },
        h('span', { class: 'setting-text' }, h('strong', { text: `${skill.name} · ${step}` }), h('small', { text: skill.description })), button);
    }));
    return true;
  }

  async function removeSkill(skill) {
    if (skill.enabled && !await call('setSkillEnabled', state.project, agent, skill.id, false)) return;
    if (!await call('deleteSkill', state.project, agent, skill.id)) return;
    toast(`Removed "${skill.name || skill.id}" from the library.`);
    await skillsChanged();
  }

  // ---------- memory and rtk ----------
  async function loadIntegrations() {
    const project = state.project;
    if (!project) return;
    $('use-reply').hidden = !lastReply();
    const info = await call('integrations', project);
    if (!info || state.project !== project) return;
    if (section === 'memory') window.renderLake($('lake'), project, call);
    $('memory-path').textContent = info.memoryError || info.folder;
    $('auto-memory').checked = info.auto;
    $('note-count').textContent = info.notes.length + ' recent notes';
    $('note-list').replaceChildren(...info.notes.map((name) => h('li', { text: name })));
    $('rtk-status').textContent = (info.rtk
      ? 'rtk is available. Add a project hook to compact shell output automatically. The CLI may ask you to trust the hook.'
      : 'Install or update rtk with brew install rtk, then reopen this page.') + (info.savings
      ? ` rtk recorded ${info.savings.commands.toLocaleString()} commands, ${info.savings.saved.toLocaleString()} tokens saved (estimated).` : '');
    $('code-search').textContent = {
      ready: 'Agents search for names and text, and use the Graphify graph for how code is connected. The graph is kept up to date as the code changes. See it on the Dependencies page.',
      built: 'Agents search for names and text. This project has a Graphify graph, but graphify is not installed. Install it with uv tool install graphifyy, then reopen this page.',
      available: 'Agents search for names and text. A graph of how code is connected is built on this computer, without a model, when a project with code is opened.',
      none: 'Agents search for names and text. To add a graph of how code is connected, install Graphify with uv tool install graphifyy, then reopen this page.',
    }[info.graph];
    $('build-graph').hidden = !['ready', 'available'].includes(info.graph);
    $('build-graph').textContent = info.graph === 'ready' ? 'Update now' : 'Build graph';
    $('rtk-hooks').replaceChildren(...(info.rtk ? Object.entries(info.hooks) : []).map(([id, status]) => {
      const button = h('button', { type: 'button', class: 'ghost small', text: status === 'Available' ? 'Add hook' : status,
        disabled: status !== 'Available', dataset: { hook: id },
        onclick: async () => {
          if (state.project !== project) return;
          button.disabled = true;
          if (await call('installHook', project, id)) toast('Project hook configured for ' + agentLabel(id));
          await loadIntegrations();
        } });
      return h('div', { class: 'integration-actions' }, h('span', { text: agentLabel(id) }), button);
    }));
  }

  const lastReply = () => state.chat?.messages?.findLast((msg) => msg.role === 'assistant');

  function renderTasks() {
    const status = state.beadsStatus;
    $('beads-note').textContent = !status ? 'Loading tasks…'
      : status.initialized ? `Tasks are stored with Beads in this project. ${state.beads.length} tasks.`
      : status.cli ? 'Set up local Beads and agent instructions. Creates a Git repository if needed.' + (status.legacy ? ' Imports existing Beans issues.' : '')
      : 'Install Beads (bd) with brew install beads, then refresh the Board.';
    $('init-beads').hidden = !status?.cli || status.initialized;
    $('import-beans').hidden = !status?.initialized || !status.legacy;
  }

  function reset() {
    agent = null;
    skills = [];
    $('note-body').value = '';
    $('memory-path').textContent = '';
    $('note-list').replaceChildren();
    $('rtk-hooks').replaceChildren();
    $('lake').replaceChildren();
    $('skill-reviews').replaceChildren();
    $('skill-list').replaceChildren();
  }

  $('upload-skills').onclick = uploadSkills;
  $('build-graph').onclick = async () => {
    const project = state.project;
    const button = $('build-graph');
    button.disabled = true;
    button.textContent = 'Reading the code…';
    if (await call('buildGraph', project)) toast('The code graph is up to date.');
    button.disabled = false;
    if (project === state.project) await loadIntegrations();
  };
  $('init-beads').onclick = $('import-beans').onclick = initBeads;
  for (const id of ['choose-vault', 'default-vault']) $(id).onclick = async () => {
    await call('chooseVault', state.project, id === 'default-vault');
    await loadIntegrations();
  };
  $('open-memory').onclick = () => call('openMemory', state.project);
  $('auto-memory').onchange = async (e) => {
    await call('autoMemory', state.project, e.target.checked);
    await loadIntegrations();
  };
  $('use-reply').onclick = () => {
    $('note-body').value = (lastReply()?.text || '').slice(0, 20000);
    $('note-body').focus();
  };
  $('memory-form').onsubmit = async (e) => {
    e.preventDefault();
    const project = state.project;
    $('save-note').disabled = true;
    const saved = await call('saveMemory', project, $('note-kind').value, $('note-body').value, state.chatId);
    $('save-note').disabled = false;
    if (!saved || project !== state.project) return;
    $('note-body').value = '';
    toast('Note saved to project memory.');
    await loadIntegrations();
  };

  return { open, render, reset, renderTasks: () => { if (visible() && section === 'tasks') renderTasks(); },
    memoryChanged: () => { if (visible() && section === 'memory') loadIntegrations(); } };
};
