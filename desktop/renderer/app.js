/* AgentIde renderer – chat-first, Orca-style shell.
   Talks to the Rust core only through window.agentIde (see tauri.js). */
(() => {
  'use strict';

  const api = window.agentIde;
  const md = window.AgentIdeMarkdown;
  const $ = (id) => document.getElementById(id);

  // ---------- icons (static, trusted markup) ----------
  const svg = (body) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const ICONS = {
    logo: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><mask id="logo-cut"><rect width="24" height="24" fill="#fff"/><circle cx="16.25" cy="12" r="6.8"/></mask><circle cx="8.75" cy="12" r="6.1" fill="none" stroke="currentColor" stroke-width="1.35" mask="url(#logo-cut)"/><circle cx="16.25" cy="12" r="5.7" fill="currentColor"/></svg>',
    board: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16M15 4v16"/>'),
    intake: svg('<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="M8 12h8m-4-4 4 4-4 4" stroke="#171717"/>'),
    triage: svg('<path d="M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3" stroke-width="2.4"/>'),
    working: svg('<circle cx="12" cy="12" r="9"/><path d="M12 6a6 6 0 0 1 0 12Z" fill="currentColor"/>'),
    review: svg('<path d="M2 12q10-16 20 0-10 16-20 0Z"/><circle cx="12" cy="12" r="3"/>'),
    ready: svg('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'),
    refresh: svg('<path d="M20 6v5h-5M20 11a8 8 0 1 0-2 7"/>'),
    sidebar: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>'),
    panel: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>'),
    folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    'folder-plus': svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5h5"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    chat: svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>'),
    bot: svg('<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>'),
    steps: svg('<path d="M4 6h10M4 12h16M4 18h7"/>'),
    shield: svg('<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/>'),
    cpu: svg('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/>'),
    gauge: svg('<path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 18 4-6"/>'),
    send: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
    stop: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>',
    upload: svg('<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>'),
    trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    pencil: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
    x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    image: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'),
    tool: svg('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>'),
    terminal: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>'),
    file: svg('<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>'),
    search: svg('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>'),
    globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    alert: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/>'),
    play: svg('<path d="M7 5l12 7-12 7z"/>'),
    check: svg('<path d="M5 12l5 5 9-10"/>'),
    chevron: svg('<path d="M9 6l6 6-6 6"/>'),
    list: svg('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'),
    home: svg('<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>'),
    chart: svg('<path d="M4 20V4M4 20h16M9 16v-5M13.5 16V7M18 16v-3"/>'),
    settings: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
    plan: svg('<path d="M9 5h10M9 12h10M9 19h10"/><path d="M4 5h.01M4 12h.01M4 19h.01" stroke-width="3"/>'),
    graph: svg('<rect x="3" y="4" width="6" height="6" rx="1"/><rect x="3" y="14" width="6" height="6" rx="1"/><rect x="15" y="9" width="6" height="6" rx="1"/><path d="M9 7h3v10H9M12 12h3"/>'),
    factory: svg('<path d="M3 20V10l5 3V10l5 3V6h3l1-3h2l1 3v14Z"/><path d="M7 17h2m3 0h2"/>'),
  };

  function hydrateIcons(root) {
    (root || document).querySelectorAll('[data-icon]').forEach((node) => {
      if (!node.firstElementChild && ICONS[node.dataset.icon]) node.innerHTML = ICONS[node.dataset.icon];
    });
  }

  function icon(name, cls) {
    const span = document.createElement('span');
    span.dataset.icon = name;
    if (cls) span.className = cls;
    span.innerHTML = ICONS[name] || '';
    return span;
  }

  /** h('div', {class:'x', onclick: fn, dataset:{a:1}}, child, 'text') */
  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value == null || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key === 'dataset') Object.assign(node.dataset, value);
        else if (key === 'text') node.textContent = value;
        else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
        else if (key in node && typeof value !== 'string') node[key] = value;
        else node.setAttribute(key, value === true ? '' : String(value));
      }
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  // ---------- constants ----------
  const PERMISSIONS = {
    acceptEdits: 'Accept edits',
    plan: 'Plan mode',
    bypassPermissions: 'Full access',
  };
  const AGENT_BADGE = { claude: 'C', codex: 'X', gemini: 'G' };

  // ---------- state ----------
  const state = {
    settings: { lastProject: null, defaultAgent: 'claude', permissionMode: 'acceptEdits', agentOptions: {} },
    agents: [],
    projects: [],
    project: null,
    assistant: null, // the folder behind Ask AgentIde, which is opened like a project
    projectToken: 0,
    view: 'chat', // 'chat', 'board', 'page' (the frame with Home, Runs, Dependencies, Metrics and Factory) or 'settings'
    page: '/home', // the frame's route
    runs: { active: false, runs: [] },
    replies: [], // what agents said that the user has not read or answered
    draftKey: null,
    chats: [],
    chatId: null,
    chat: null,
    steps: [],
    skills: [],
    skillsAgent: null,
    beads: [],
    beadsStatus: null,
    running: new Set(),
    streams: new Map(), // chatId -> streaming assistant text
    costs: new Map(), // chatId -> last costUsd
    transientErrors: new Map(), // chatId -> [text] errors that may not be persisted
    provisional: null, // { chatId, text, node } assistant text frozen by a tool call
    draft: { agent: null, stepId: '', beadId: '' },
    drafts: new Map(),
    attachments: [], // { name, path, url } images saved for the next message
    attaching: 0,
    renamingChat: null,
    stick: true,
    sending: false,
  };

  const factoryTask = window.createFactoryTask({ state, h, $, call, refreshOpenChat, openChat, loadBeads, loadChats });
  const board = window.createProjectBoard({ state, $, h, icon, ago, call, md, agentLabel, loadBeads, openChat, openRun, draftTask, linkTask });
  const settings = window.createSettings({ state, $, h, icon, call, toast, armConfirm, permissions: PERMISSIONS, agentLabel, currentAgent,
    agentOptionsFor, saveSettings, saveAgentOption, initBeads, reloadSkills: loadSkills });

  const asking = () => !!state.project && state.project === state.assistant;

  // ---------- navigation ----------
  const PAGES = ['home', 'runs', 'dependencies', 'metrics', 'factory'];

  function setView(view) {
    state.view = state.project || view === 'settings' ? view : 'chat';
    document.body.classList.toggle('wide', state.view !== 'chat');
    for (const name of ['chat', 'board', 'page', 'settings']) $(name + '-view').hidden = state.view !== name;
    $('task-dialog').close();
    renderNav();
    renderChats();
  }

  function renderNav() {
    const current = state.view === 'page' ? state.page.split('/')[1] : state.view;
    document.querySelectorAll('[data-nav]').forEach((button) => {
      const active = button.dataset.nav === current;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    const waiting = state.runs.runs.filter((run) => run.state === 'needs_you').length + state.replies.length;
    $('home-count').hidden = !waiting;
    $('home-count').textContent = String(waiting);
  }

  function navigate(name) {
    if (name === 'board') showBoard();
    else if (name === 'settings' && state.view === 'settings' && !state.project) setView('chat');
    else if (name === 'settings') showSettings();
    else showPage('/' + name);
  }

  function showBoard() {
    setView('board');
    return loadBeads();
  }

  function showSettings(section, agent) {
    setView('settings');
    settings.open(section, agent);
  }

  // The frame's hash is its route. It reports its own navigation through agentIdeHost.pageChanged.
  function showPage(path) {
    if (!state.project) return;
    state.page = path;
    setView('page');
    const view = $('page-view');
    let frame = view.firstElementChild;
    if (!frame) {
      frame = h('iframe', { src: 'factory-overview/index.html#' + path, title: 'Project page' });
      frame.addEventListener('load', () => {
        goTo(frame, state.page);
        frame.contentWindow.addEventListener('keydown', shortcuts); // keys pressed in the frame stay there otherwise
        if (state.view === 'page') frame.contentWindow.focus();
      });
      view.appendChild(frame);
    } else {
      goTo(frame, path);
      frame.contentWindow.focus(); // Home answers decisions by key
    }
  }

  function goTo(frame, path) {
    const { location } = frame.contentWindow;
    if (location.pathname.endsWith('/factory-overview/index.html') && location.hash !== '#' + path) location.hash = path;
  }

  function openRun(id) {
    showPage('/runs/' + encodeURIComponent(id));
  }

  // What the pages in the frame may ask of this window (factory-overview/src/api/host.ts).
  window.agentIdeHost = Object.freeze({
    project: () => state.project,
    pageChanged(path) {
      if (!PAGES.includes(path.split('/')[1])) return;
      state.page = path;
      renderNav();
    },
    openChat,
    openBoard: showBoard,
    async newTask() {
      await showBoard();
      if (state.view === 'board' && state.beadsStatus?.initialized) board.createTask();
    },
    askAbout(text) {
      newChat(JSON.stringify([state.project, 'ask', text]));
      const input = $('composer-input');
      if (!input.value) input.value = text;
      autoGrow();
      focusComposer();
    },
    settingsChanged() {
      loadSteps();
      loadSkills();
      loadBeads();
      factoryTask.refresh();
    },
    markdown: md.renderMarkdown,
  });

  const announce = () => window.dispatchEvent(new Event('agentide-change'));

  // Chats, tasks and the factory all change runs, and often several do at once.
  let runsTimer = 0;
  function scheduleRuns() {
    clearTimeout(runsTimer);
    runsTimer = setTimeout(loadRuns, 150);
  }

  async function loadRuns() {
    const project = state.project;
    const token = state.projectToken;
    if (!project) return;
    const [runs, inbox] = await Promise.all([call('listRuns', project), call('listReplies', project)]);
    if (token !== state.projectToken) return;
    if (runs) state.runs = runs;
    if (inbox) state.replies = inbox.replies;
    await readOpenChat();
    if (token !== state.projectToken) return;
    renderNav();
    renderRunPanel();
    board.render();
    announce();
  }

  // A reply is read once its chat is on screen. A question stays until it is answered.
  async function readOpenChat() {
    const reply = state.replies.find((item) => item.chatId === state.chatId && (item.kind === 'reply' || item.kind === 'error'));
    if (!reply || !state.chat || state.view !== 'chat' || !document.hasFocus()) return;
    state.replies = state.replies.filter((item) => item !== reply);
    renderNav();
    await call('readReply', state.project, reply.chatId, reply.messageId, false);
  }

  const runOf = (chatId) => state.runs.runs.find((run) => run.chatId === chatId || run.chats.some((chat) => chat.id === chatId));

  function linkTask(task) {
    if (state.chatId) newChat();
    state.draft.beadId = task.id;
    renderContext();
    focusComposer();
  }

  function draftTask(task, stepId) {
    if (!state.beads.some((b) => b.id === task.id)) return;
    newChat(JSON.stringify([state.project, task.id, stepId]));
    state.draft.beadId = task.id;
    setDraftStep(stepId);
    const input = $('composer-input');
    if (!input.value) input.value = stepId ? `${stepById(stepId).name} the linked task.` : '';
    renderMessages();
    autoGrow();
    focusComposer();
  }

  // ---------- helpers ----------
  function toast(text, kind) {
    if (!text) return;
    const stack = $('toast');
    const item = h('div', { class: 'toast' + (kind ? ' ' + kind : ''), role: kind === 'error' ? 'alert' : 'status' },
      icon(kind === 'error' ? 'alert' : 'check'), h('span', { text: String(text) }));
    stack.appendChild(item);
    while (stack.children.length > 4) stack.firstElementChild.remove();
    setTimeout(() => {
      item.classList.add('leaving');
      setTimeout(() => item.remove(), 250);
    }, kind === 'error' ? 6500 : 4000);
  }

  async function call(method, ...args) {
    if (!api || typeof api[method] !== 'function') {
      toast(`The app does not support "${method}" yet.`, 'error');
      return null;
    }
    try {
      const result = await api[method](...args);
      if (result && typeof result === 'object' && !Array.isArray(result) && result.error) {
        toast(result.error, 'error');
        return null;
      }
      return result;
    } catch (err) {
      toast((err && err.message) || String(err), 'error');
      return null;
    }
  }

  function shortPath(p) {
    if (!p) return '';
    return String(p).replace(/^\/Users\/[^/]+/, '~').replace(/^\/home\/[^/]+/, '~').replace(/^[A-Z]:\\Users\\[^\\]+/i, '~');
  }

  function baseName(p) {
    const parts = String(p || '').split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || String(p || '');
  }

  function toTime(value) {
    if (value == null) return 0;
    const t = typeof value === 'number' ? value : Date.parse(value);
    return Number.isFinite(t) ? t : 0;
  }

  function ago(value) {
    const t = toTime(value);
    if (!t) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return 'now';
    if (s < 3600) return `${Math.floor(s / 60)} min`;
    if (s < 86400) return `${Math.floor(s / 3600)} h`;
    if (s < 86400 * 30) return `${Math.floor(s / 86400)} d`;
    return new Date(t).toLocaleDateString('en-US');
  }

  function agentById(id) {
    return state.agents.find((a) => a.id === id) || null;
  }

  function agentLabel(id) {
    const agent = agentById(id);
    return agent ? agent.label : (id || 'unknown agent');
  }

  function stepById(id) {
    return id ? state.steps.find((s) => s.id === id) || null : null;
  }

  function currentProject() {
    if (asking()) return { path: state.project, name: 'Ask AgentIde' };
    return state.projects.find((p) => p.path === state.project) || (state.project ? { path: state.project, name: baseName(state.project) } : null);
  }

  function currentAgent() {
    if (state.chat && state.chat.agent) return state.chat.agent;
    return state.draft.agent;
  }

  function currentPermissionMode() {
    const mode = state.settings.permissionMode;
    if (mode === 'bypassPermissions' && currentAgent() === 'codex') return 'acceptEdits';
    return PERMISSIONS[mode] ? mode : 'acceptEdits';
  }

  /** The saved model and effort for an agent; empty strings mean the CLI's default. */
  function agentOptionsFor(agent) {
    const saved = (state.settings.agentOptions || {})[agent] || {};
    return { model: saved.model || '', effort: saved.effort || '' };
  }

  async function saveSettings(change) {
    const saved = await call('saveSettings', change);
    if (saved && typeof saved === 'object') state.settings = { ...state.settings, ...saved };
    if (!state.chat && change.defaultAgent && state.project && !$('composer-input').value) state.draft.agent = pickDefaultAgent();
    renderComposer();
    renderStatus();
    return Boolean(saved);
  }

  function saveAgentOption(agent, change) {
    return saveSettings({ agentOptions: { [agent]: change } });
  }

  function renderModelControls() {
    const agent = currentAgent();
    const info = agentById(agent);
    const { model, effort } = agentOptionsFor(agent);
    const label = agentLabel(agent);

    const input = $('model-input');
    if (document.activeElement !== input) input.value = model;
    const list = $('model-options');
    list.textContent = '';
    for (const name of (info && info.models) || []) list.appendChild(h('option', { value: name }));
    $('model-pill').title = `Model for ${label}. Leave empty for the CLI's default. Applies from the next message.`;

    const efforts = (info && info.efforts) || [];
    const select = $('effort-select');
    select.textContent = '';
    select.appendChild(h('option', { value: '', text: 'Default effort' }));
    for (const level of efforts) select.appendChild(h('option', { value: level, text: `Effort: ${level}` }));
    select.value = efforts.includes(effort) ? effort : '';
    $('effort-pill').hidden = !efforts.length;
    $('effort-pill').title = `Effort for ${label}. Applies from the next message.`;
  }

  function isRunning(chatId) {
    return !!chatId && state.running.has(chatId);
  }

  function pickDefaultAgent() {
    const preferred = agentById(state.settings.defaultAgent);
    if (preferred && preferred.available) return preferred.id;
    const firstAvailable = state.agents.find((a) => a.available);
    return firstAvailable ? firstAvailable.id : (state.settings.defaultAgent || 'claude');
  }

  /** Two-click confirmation on a button: first click arms, second click runs. */
  function armConfirm(button, label, action) {
    if (button.dataset.armed === '1') {
      clearTimeout(Number(button.dataset.armTimer));
      action();
      return;
    }
    const original = Array.from(button.childNodes).map((n) => n.cloneNode(true));
    button.dataset.armed = '1';
    button.classList.add('armed');
    button.textContent = label;
    const timer = setTimeout(() => {
      button.dataset.armed = '';
      button.classList.remove('armed');
      button.textContent = '';
      original.forEach((n) => button.appendChild(n));
    }, 3000);
    button.dataset.armTimer = String(timer);
  }

  async function copyText(text, note) {
    try {
      await navigator.clipboard.writeText(text);
      toast(note || 'Copied');
    } catch {
      toast('Could not copy to the clipboard.', 'error');
    }
  }

  function loadUiPrefs() {
    try {
      const prefs = JSON.parse(localStorage.getItem('agentide.ui') || '{}');
      if (prefs.leftCollapsed) document.body.classList.add('left-collapsed');
      if (prefs.rightCollapsed) document.body.classList.add('right-collapsed');
    } catch { /* ignore */ }
  }

  function saveUiPrefs() {
    try {
      localStorage.setItem('agentide.ui', JSON.stringify({
        leftCollapsed: document.body.classList.contains('left-collapsed'),
        rightCollapsed: document.body.classList.contains('right-collapsed'),
      }));
    } catch { /* ignore */ }
  }

  // ---------- projects ----------
  async function loadProjects() {
    state.projects = (await call('listProjects')) || [];
    renderProjects();
  }

  async function openFolder() {
    const result = await call('chooseFolder');
    if (!result || !result.path) return;
    await loadProjects();
    await openProject(result.path);
  }

  // Keep unsent replies separate from the new-chat draft for each project.
  function switchComposer(project, chatId = null, draftKey = null) {
    const input = $('composer-input');
    const oldKey = state.chatId || state.draftKey || state.project;
    const key = chatId || draftKey || project;
    if (key === oldKey) return;
    if (oldKey) {
      state.drafts.set(oldKey, { text: input.value, options: state.chatId ? null : state.draft });
    }
    const saved = state.drafts.get(key);
    state.draftKey = draftKey;
    if (!chatId) {
      state.draft = saved?.options || { agent: state.project ? pickDefaultAgent() : state.draft.agent, stepId: '', beadId: '' };
    }
    if (oldKey || saved) input.value = saved?.text || '';
    state.provisional = null;
  }

  async function openProject(path) {
    if (!path) return;
    const keepPrompt = !state.project && !!$('composer-input').value.trim();
    board.reset();
    factoryTask.reset();
    const token = ++state.projectToken;
    switchComposer(path);
    if (state.project !== path) { state.attachments = []; renderAttachments(); }
    state.project = path;
    state.chatId = null;
    state.chat = null;
    state.chats = [];
    state.steps = [];
    state.skills = [];
    state.beads = [];
    state.beadsStatus = null;
    state.runs = { active: false, runs: [] };
    state.replies = [];
    settings.reset();
    state.renamingChat = null;
    if (keepPrompt || asking()) setView('chat');
    else showPage('/home');
    announce();
    renderAll();
    if (asking()) { await loadChats(); focusComposer(); return; }
    const saved = await call('saveSettings', { lastProject: path });
    if (saved && typeof saved === 'object') state.settings = { ...state.settings, ...saved };
    if (token !== state.projectToken) return;
    window.agentIde.buildGraph(path); // in the background; the Dependencies page says why if it cannot be built
    await Promise.all([loadChats(), loadSteps(), loadSkills(), loadBeads()]);
    if (token !== state.projectToken) return;
    renderAll();
    focusComposer();
  }

  async function removeProject(path) {
    const result = await call('removeProject', path);
    if (!result) return;
    if (state.project === path) {
      switchComposer(null);
      state.drafts.delete(path);
      state.project = null;
      state.runs = { active: false, runs: [] };
      state.replies = [];
      board.reset();
      settings.reset();
      setView('chat');
      state.projectToken += 1;
      state.chat = null;
      state.chatId = null;
      state.chats = [];
      state.steps = [];
      state.skills = [];
      state.beads = [];
      announce();
      call('saveSettings', { lastProject: null });
    }
    await loadProjects();
    renderAll();
  }

  // ---------- chats ----------
  async function loadChats() {
    const project = state.project;
    if (!project) { state.chats = []; renderChats(); return; }
    const chats = await call('listChats', project);
    if (project !== state.project) return;
    state.chats = Array.isArray(chats) ? chats : [];
    for (const chat of state.chats) {
      if (chat.running) state.running.add(chat.id);
      else if (!state.streams.has(chat.id)) state.running.delete(chat.id);
    }
    renderChats();
    renderTitle();
    if (state.chat?.stepId === 'triage') renderContext();
    scheduleRuns();
  }

  function newChat(draftKey = null) {
    if (!state.project) { toast('Choose a folder first.'); return; }
    setView('chat');
    switchComposer(state.project, null, draftKey);
    state.chatId = null;
    state.chat = null;
    state.stick = true;
    renderChats();
    renderChatView();
    ensureSkillsForAgent();
    focusComposer();
  }

  async function openChat(chatId) {
    if (!state.project || !chatId) return;
    setView('chat');
    switchComposer(state.project, chatId);
    state.chatId = chatId;
    state.chat = null;
    state.stick = true;
    state.provisional = null;
    renderChats();
    const chat = await call('getChat', state.project, chatId);
    if (state.chatId !== chatId) return;
    if (!chat) { newChat(); return; }
    applyLoadedChat(chat);
    if (chat.running) state.running.add(chatId);
    renderChatView();
    ensureSkillsForAgent();
    focusComposer();
    readOpenChat().then(announce);
  }

  function applyLoadedChat(chat) {
    const messages = Array.isArray(chat.messages) ? chat.messages.slice() : [];
    const transient = state.transientErrors.get(chat.id) || [];
    for (const text of transient) {
      if (!messages.some((m) => m.role === 'error' && m.text === text)) {
        messages.push({ id: `err-${messages.length}`, role: 'error', text, ts: Date.now() });
      }
    }
    state.chat = { ...chat, messages };
  }

  async function refreshOpenChat() {
    const chatId = state.chatId;
    if (!chatId || !state.project) return;
    const chat = await call('getChat', state.project, chatId);
    if (!chat || state.chatId !== chatId) return;
    applyLoadedChat(chat);
    state.provisional = null;
    renderChatView();
  }

  async function renameChat(chatId, title) {
    const clean = String(title || '').trim();
    state.renamingChat = null;
    const chat = state.chats.find((c) => c.id === chatId);
    if (!clean || (chat && chat.title === clean)) { renderChats(); return; }
    const result = await call('renameChat', state.project, chatId, clean);
    if (result) {
      if (chat) chat.title = clean;
      if (state.chat && state.chat.id === chatId) state.chat.title = clean;
    }
    await loadChats();
    renderChatHeader();
  }

  async function deleteChat(chatId) {
    const result = await call('deleteChat', state.project, chatId);
    if (!result) return;
    state.streams.delete(chatId);
    state.running.delete(chatId);
    if (state.chatId === chatId) newChat();
    state.drafts.delete(chatId);
    await loadChats();
    renderChatView();
    toast('Chat deleted.');
  }

  // ---------- image attachments ----------
  const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

  function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function addImages(files) {
    const images = [...files].filter((file) => file && IMAGE_TYPES.includes(file.type));
    if (!images.length) return false;
    if (!state.project) { toast('Open a project before attaching images.', 'error'); return true; }
    const project = state.project;
    state.attaching += images.length;
    renderAttachments();
    try {
      for (const file of images) {
        if (file.size > 15 * 1024 * 1024) { toast(`${file.name || 'Image'} is over 15 MB.`, 'error'); continue; }
        const url = await readAsDataUrl(file);
        const name = file.name && file.name !== 'image.png' ? file.name : 'screenshot.png';
        const saved = await call('saveAttachment', project, name, url);
        if (saved?.path && project === state.project) state.attachments.push({ name: saved.name, path: saved.path, url });
      }
    } catch (err) {
      toast(`Could not attach image: ${err?.message || err}`, 'error');
    } finally {
      state.attaching = Math.max(0, state.attaching - images.length);
      renderAttachments();
      focusComposer();
    }
    return true;
  }

  function renderAttachments() {
    const box = $('composer-attachments');
    box.replaceChildren();
    state.attachments.forEach((item, index) => {
      box.append(h('div', { class: 'attachment', title: item.path },
        h('img', { src: item.url, alt: item.name }),
        h('button', {
          type: 'button', class: 'attachment-remove', 'aria-label': `Remove ${item.name}`, title: 'Remove',
          onclick: () => { state.attachments.splice(index, 1); renderAttachments(); focusComposer(); },
        }, icon('x'))));
    });
    if (state.attaching) box.append(h('div', { class: 'attachment pending', text: 'Saving…' }));
    box.hidden = !state.attachments.length && !state.attaching;
  }

  function withAttachments(text, attachments) {
    if (!attachments.length) return text;
    const lines = attachments.map((item) => `- ${item.path}`).join('\n');
    const intro = attachments.length === 1 ? 'Attached image (read this file to view it):' : 'Attached images (read these files to view them):';
    return `${text || 'See the attached image.'}\n\n${intro}\n${lines}`;
  }

  async function send() {
    const input = $('composer-input');
    const typed = input.value.trim();
    if (state.attaching) { toast('Wait until the images are saved.'); return; }
    if (!typed && !state.attachments.length) { input.focus(); return; }
    if (!state.project) { await openFolder(); return; }
    if (state.chatId && !state.chat) return;
    if (state.chatId && isRunning(state.chatId)) {
      toast('The agent is still working. Wait, or press Stop.');
      return;
    }
    if (state.sending) return;
    state.sending = true;
    try {
      let chatId = state.chatId;
      if (!chatId) {
        const agent = state.draft.agent || pickDefaultAgent();
        const info = agentById(agent);
        if (info && !info.available) {
          toast(`${info.label} is not installed. Choose another agent.`, 'error');
          return;
        }
        const project = state.project;
        const linked = state.beads.find((b) => b.id === state.draft.beadId);
        const title = state.draftKey && linked ? linked.title : '';
        const chat = await call('createChat', project, { ...state.draft, agent, title });
        if (!chat?.id || project !== state.project || state.chatId) return;
        state.drafts.delete(state.draftKey || project);
        state.draftKey = null;
        chatId = chat.id;
        state.chatId = chatId;
        state.chat = { ...chat, messages: Array.isArray(chat.messages) ? chat.messages : [] };
        state.draft = { agent: pickDefaultAgent(), stepId: '', beadId: '' };
      }
      state.transientErrors.delete(chatId);
      const attachments = state.attachments;
      const text = withAttachments(typed, attachments);
      state.attachments = [];
      renderAttachments();
      input.value = '';
      autoGrow();
      if (!state.chat) state.chat = { id: chatId, messages: [] };
      state.chat.messages = (state.chat.messages || []).concat({
        id: `local-${Date.now()}`, role: 'user', text, ts: Date.now(), local: true,
      });
      state.running.add(chatId);
      state.stick = true;
      renderChats();
      renderChatView();
      const result = await call('sendMessage', state.project, chatId, text);
      if (!result) {
        state.running.delete(chatId);
        if (state.chatId === chatId) {
          if (!input.value) { input.value = typed; autoGrow(); }
          if (!state.attachments.length) { state.attachments = attachments; renderAttachments(); }
          await refreshOpenChat();
        } else if (!state.drafts.get(chatId)?.text) state.drafts.set(chatId, { text: typed || text });
        renderChats();
        return;
      }
      loadChats();
    } finally {
      state.sending = false;
    }
  }

  async function stop() {
    if (!state.chatId) return;
    await call('stopChat', state.chatId);
  }

  // ---------- chat events ----------
  function handleChatEvent(ev) {
    if (!ev || !ev.chatId) return;
    const { chatId, type } = ev;
    const isOpen = state.chatId === chatId && state.chat;
    switch (type) {
      case 'factory':
        if (isOpen) refreshOpenChat();
        else factoryTask.refresh();
        loadChats();
        loadBeads();
        break;
      case 'start':
        state.running.add(chatId);
        state.streams.delete(chatId);
        if (isOpen) renderRunState();
        loadChats();
        if (state.project) loadBeads();
        break;
      case 'delta':
        state.running.add(chatId);
        state.streams.set(chatId, (state.streams.get(chatId) || '') + (ev.text || ''));
        if (isOpen) scheduleStreamRender();
        break;
      case 'message':
        if (isOpen && ev.message) addLiveMessage(ev.message);
        break;
      case 'error': {
        const text = ev.text || 'Unknown error';
        const list = state.transientErrors.get(chatId) || [];
        list.push(text);
        state.transientErrors.set(chatId, list);
        if (isOpen) addLiveMessage({ id: `err-${Date.now()}`, role: 'error', text, ts: Date.now() });
        else toast(`Error in a chat: ${text}`, 'error');
        break;
      }
      case 'done':
        state.running.delete(chatId);
        state.streams.delete(chatId);
        if (typeof ev.costUsd === 'number') state.costs.set(chatId, ev.costUsd);
        if (state.chatId === chatId) refreshOpenChat();
        loadChats();
        if (state.project) loadBeads();
        settings.memoryChanged();
        renderStatus();
        break;
      default:
        break;
    }
  }

  function addLiveMessage(message) {
    const chat = state.chat;
    const box = $('messages');
    const messages = chat.messages || (chat.messages = []);
    if (message.role === 'user') {
      const last = messages[messages.length - 1];
      if (last && last.role === 'user' && last.local && last.text === message.text) {
        messages[messages.length - 1] = message;
        return;
      }
    }
    clearWelcome();
    const streamText = state.streams.get(chat.id);
    const streamNode = box.querySelector('.msg.streaming');
    const node = renderMessage(message);
    if (message.role === 'assistant') {
      if (streamNode) {
        streamNode.replaceWith(node);
        state.streams.delete(chat.id);
      } else if (state.provisional && state.provisional.chatId === chat.id && sameText(state.provisional.text, message.text)) {
        state.provisional.node.replaceWith(node);
        state.provisional = null;
      } else {
        box.insertBefore(node, box.querySelector('.thinking'));
      }
    } else {
      if (streamNode && streamText) {
        // Freeze the streamed text so the tool row appears after it.
        streamNode.classList.remove('streaming');
        streamNode.classList.add('provisional');
        state.provisional = { chatId: chat.id, text: streamText, node: streamNode };
        state.streams.delete(chat.id);
      }
      box.insertBefore(node, box.querySelector('.thinking'));
    }
    messages.push(message);
    renderThinking();
    autoScroll();
  }

  function sameText(a, b) {
    const x = String(a || '').trim();
    const y = String(b || '').trim();
    return !!x && !!y && (x === y || y.startsWith(x) || x.startsWith(y));
  }

  let streamFrame = 0;
  function scheduleStreamRender() {
    if (streamFrame) return;
    streamFrame = requestAnimationFrame(() => {
      streamFrame = 0;
      renderStream();
    });
  }

  function renderStream() {
    const chat = state.chat;
    if (!chat) return;
    const text = state.streams.get(chat.id);
    const box = $('messages');
    let node = box.querySelector('.msg.streaming');
    if (!text) { if (node) node.remove(); renderThinking(); return; }
    clearWelcome();
    if (!node) {
      node = h('div', { class: 'msg assistant streaming' }, h('div', { class: 'md' }));
      box.insertBefore(node, box.querySelector('.thinking'));
    }
    const content = node.querySelector('.md');
    content.textContent = '';
    content.appendChild(md.renderMarkdown(text));
    renderThinking();
    autoScroll();
  }

  // ---------- rendering: shell ----------
  function renderAll() {
    renderTitle();
    renderProjects();
    renderChats();
    renderMain();
    renderNav();
    settings.render();
    renderStatus();
  }

  function renderTitle() {
    const project = currentProject();
    $('title-project').textContent = project ? project.name || baseName(project.path) : 'No project';
    document.title = project ? `${project.name || baseName(project.path)} – AgentIde` : 'AgentIde';
    document.body.classList.toggle('no-project', !project);
    document.body.classList.toggle('asking', asking());
    $('ask').classList.toggle('active', asking());
  }

  function renderProjects() {
    const list = $('project-list');
    const section = $('chat-section');
    list.textContent = '';
    for (const project of state.projects) {
      const active = project.path === state.project;
      const row = h('button', {
        class: 'project-row',
        type: 'button',
        title: project.path,
        dataset: { path: project.path, testid: 'project-item' },
        onclick: () => { if (active) showPage('/home'); else openProject(project.path); },
      },
      icon('folder', 'project-icon'),
      h('span', { class: 'project-text' },
        h('strong', { text: project.name || baseName(project.path) }),
        h('small', { text: shortPath(project.path) })));
      const remove = h('button', {
        class: 'icon-button hover-action',
        type: 'button',
        title: 'Remove from list (the folder is not touched)',
        'aria-label': 'Remove project from list',
        onclick: (e) => { e.stopPropagation(); armConfirm(remove, 'Remove?', () => removeProject(project.path)); },
      }, icon('x'));
      const li = h('li', { class: 'project-item' + (active ? ' active' : '') }, h('div', { class: 'project-line' }, row, remove));
      li.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        showContextMenu(e.clientX, e.clientY, [
          { label: 'Open project', action: () => openProject(project.path) },
          { label: 'Remove from list', danger: true, confirm: true, action: () => removeProject(project.path) },
        ]);
      });
      if (active) li.appendChild(section);
      list.appendChild(li);
    }
    const hasActive = state.projects.some((p) => p.path === state.project);
    section.hidden = !hasActive && !asking();
    if (!hasActive) $('ask-chats').appendChild(section);
    $('project-empty').hidden = state.projects.length > 0;
    renderRecent();
  }

  function renderRecent() {
    const wrap = $('recent-wrap');
    const list = $('recent-list');
    list.textContent = '';
    const recent = state.projects.slice(0, 6);
    wrap.hidden = recent.length === 0;
    for (const project of recent) {
      list.appendChild(h('li', null, h('button', {
        class: 'recent-item',
        type: 'button',
        title: project.path,
        onclick: () => openProject(project.path),
      }, icon('folder'), h('span', { class: 'recent-text' },
        h('strong', { text: project.name || baseName(project.path) }),
        h('small', { text: shortPath(project.path) })),
      h('span', { class: 'recent-ago', text: ago(project.lastOpened) }))));
    }
  }

  function renderChats() {
    board.render();
    const list = $('chat-list');
    list.textContent = '';
    $('new-chat').classList.toggle('active', !!state.project && !state.chatId && state.view === 'chat');
    if (!state.project) return;
    if (!state.chats.length) {
      list.appendChild(h('li', { class: 'chat-empty', text: 'No chats yet' }));
      return;
    }
    for (const chat of state.chats) {
      list.appendChild(renderChatItem(chat));
    }
  }

  function renderChatItem(chat) {
    const active = chat.id === state.chatId && state.view === 'chat';
    const running = isRunning(chat.id);
    const step = stepById(chat.stepId);
    const li = h('li', {
      class: 'chat-item' + (active ? ' active' : '') + (running ? ' running' : ''),
      dataset: { chatId: chat.id, testid: 'chat-item' },
    });
    if (state.renamingChat === chat.id) {
      const input = h('input', { class: 'rename-input', type: 'text', value: chat.title || '', 'aria-label': 'New chat name' });
      let done = false;
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); done = true; renameChat(chat.id, input.value); }
        if (e.key === 'Escape') { e.preventDefault(); done = true; state.renamingChat = null; renderChats(); }
      });
      input.addEventListener('blur', () => { if (!done) { done = true; renameChat(chat.id, input.value); } });
      li.appendChild(input);
      requestAnimationFrame(() => { input.focus(); input.select(); });
      return li;
    }
    const badge = h('span', {
      class: `agent-badge agent-${chat.agent || 'x'}`,
      title: agentLabel(chat.agent),
      text: AGENT_BADGE[chat.agent] || (chat.agent || '?').slice(0, 1).toUpperCase(),
    });
    const row = h('button', {
      class: 'chat-row',
      type: 'button',
      title: chat.title || 'New chat',
      onclick: () => openChat(chat.id),
    },
    running ? h('span', { class: 'spinner small', title: 'Running' }) : badge,
    h('span', { class: 'chat-text' },
      h('span', { class: 'chat-title', text: chat.title || 'New chat' }),
      h('span', { class: 'chat-meta' },
        step ? h('span', { class: 'step-chip', text: step.name }) : null,
        chat.beadId ? h('span', { class: 'step-chip bead', title: chat.beadId, text: chat.beadId }) : null,
        h('span', { class: 'chat-ago', text: running ? 'running…' : ago(chat.updatedAt || chat.createdAt) }))));
    const renameBtn = h('button', {
      class: 'icon-button hover-action', type: 'button', title: 'Rename', 'aria-label': 'Rename',
      onclick: (e) => { e.stopPropagation(); state.renamingChat = chat.id; renderChats(); },
    }, icon('pencil'));
    const deleteBtn = h('button', {
      class: 'icon-button hover-action', type: 'button', title: 'Delete chat', 'aria-label': 'Delete chat',
      onclick: (e) => { e.stopPropagation(); armConfirm(deleteBtn, 'Delete?', () => deleteChat(chat.id)); },
    }, icon('trash'));
    li.append(row, h('span', { class: 'chat-actions' }, renameBtn, deleteBtn));
    li.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showContextMenu(e.clientX, e.clientY, [
        { label: 'Rename', action: () => { state.renamingChat = chat.id; renderChats(); } },
        running ? { label: 'Stop the run', action: () => call('stopChat', chat.id) } : null,
        { label: 'Delete chat', danger: true, confirm: true, action: () => deleteChat(chat.id) },
      ]);
    });
    return li;
  }

  function renderMain() {
    const hasProject = !!state.project;
    $('empty-view').hidden = hasProject;
    $('chat-header').hidden = !hasProject;
    $('messages').hidden = !hasProject;
    if (hasProject) renderChatView();
    else {
      renderComposer();
      renderRunState();
      autoGrow();
    }
  }

  function renderChatHeader() {
    const chat = state.chat;
    const title = chat ? chat.title || 'New chat' : 'New chat';
    $('chat-title').textContent = title;
    const stepChip = $('chat-step-chip');
    const step = chat ? stepById(chat.stepId) : stepById(state.draft.stepId);
    stepChip.hidden = !step;
    stepChip.textContent = step ? step.name : '';
    const agentChip = $('chat-agent-chip');
    agentChip.hidden = !chat;
    agentChip.textContent = chat ? agentLabel(chat.agent) : '';
  }

  function renderRunState() {
    window.renderContextMeter($('context-meter'), { state, call, refreshOpenChat });
    const running = isRunning(state.chatId);
    $('run-indicator').hidden = !running;
    const button = $('send');
    button.classList.toggle('stop', running);
    button.title = running ? 'Stop the run' : 'Send (Enter)';
    button.setAttribute('aria-label', running ? 'Stop' : 'Send');
    button.dataset.mode = running ? 'stop' : 'send';
    button.textContent = '';
    button.appendChild(icon(running ? 'stop' : 'send'));
    if (running) button.appendChild(h('span', { class: 'send-label', text: 'Stop' }));
    renderThinking();
    renderChats();
  }

  function renderChatView() {
    if (!state.project) return;
    renderChatHeader();
    factoryTask.refresh();
    renderMessages();
    renderComposer();
    renderRunState();
    renderStatus();
    autoGrow();
  }

  function clearWelcome() {
    const welcome = $('messages').querySelector('.welcome');
    if (welcome) welcome.remove();
  }

  function renderThinking() {
    const box = $('messages');
    let node = box.querySelector('.thinking');
    const show = state.chat && isRunning(state.chat.id) && !state.streams.get(state.chat.id);
    if (show && !node) {
      clearWelcome();
      node = h('div', { class: 'thinking' }, h('span', { class: 'dots' }, h('i'), h('i'), h('i')), h('span', { text: 'Agent is working…' }));
      box.appendChild(node);
      autoScroll();
    } else if (!show && node) {
      node.remove();
    } else if (node && node !== box.lastElementChild) {
      box.appendChild(node);
    }
  }

  function renderMessages() {
    const box = $('messages');
    box.textContent = '';
    const chat = state.chat;
    const messages = chat && Array.isArray(chat.messages) ? chat.messages : [];
    const stream = chat ? state.streams.get(chat.id) : '';
    if (!messages.length && !stream && !(chat && isRunning(chat.id))) {
      box.appendChild(renderWelcome());
      return;
    }
    const frag = document.createDocumentFragment();
    for (const message of messages) frag.appendChild(renderMessage(message));
    box.appendChild(frag);
    if (stream) renderStream();
    renderThinking();
    autoScroll(true);
  }

  const QUESTIONS = ['What is waiting for me?', 'Walk me through what happened this week', 'What should I do next?'];

  function renderWelcome() {
    if (asking()) {
      return h('div', { class: 'welcome' },
        h('h2', { text: 'What would you like to know?' }),
        h('p', { text: 'Sees all your projects, runs, tasks and chats. It reads and suggests. You decide.' }),
        h('div', { class: 'welcome-steps' }, QUESTIONS.map((text) => h('button', {
          class: 'step-pick', type: 'button', text, onclick: () => { $('composer-input').value = text; send(); },
        }))));
    }
    const project = currentProject();
    const chat = state.chat;
    const wrap = h('div', { class: 'welcome' },
      h('span', { class: 'welcome-icon' }, icon('logo')),
      h('h2', { text: chat ? (chat.title || 'New chat') : `What should we do in ${project ? project.name || baseName(project.path) : 'this project'}?` }),
      h('p', { text: chat
        ? 'Write your first message below.'
        : 'Write a message below or choose a step to guide the agent.' }));
    if (!chat) {
      const chips = h('div', { class: 'welcome-steps' });
      for (const step of state.steps) {
        const selected = state.draft.stepId === step.id;
        chips.appendChild(h('button', {
          class: 'step-pick' + (selected ? ' selected' : ''),
          type: 'button',
          'aria-pressed': String(selected),
          title: step.prompt || step.name,
          onclick: () => {
            setDraftStep(selected ? '' : step.id);
            renderMessages();
            focusComposer();
          },
        }, icon(selected ? 'check' : 'steps'), h('span', { text: step.name })));
      }
      chips.appendChild(h('button', {
        class: 'step-pick', type: 'button',
        onclick: () => showPage('/factory'),
      }, icon('pencil'), 'Edit steps'));
      wrap.appendChild(chips);
    }
    return wrap;
  }

  function toolIcon(name) {
    const n = String(name || '').toLowerCase();
    if (/bash|shell|exec|command|terminal/.test(n)) return 'terminal';
    if (/read|view|cat/.test(n)) return 'file';
    if (/edit|write|patch|replace/.test(n)) return 'pencil';
    if (/grep|glob|search|find|ls/.test(n)) return 'search';
    if (/web|fetch|url/.test(n)) return 'globe';
    if (/todo|task/.test(n)) return 'list';
    return 'tool';
  }

  function renderMessage(message) {
    const role = message.role || 'system';
    const text = message.text == null ? '' : String(message.text);
    if (role === 'user') {
      return h('div', { class: 'msg user', dataset: { role } }, h('div', { class: 'bubble', text }));
    }
    if (role === 'assistant') {
      const content = h('div', { class: 'md' });
      content.appendChild(md.renderMarkdown(text));
      return h('div', { class: 'msg assistant', dataset: { role } }, content, (message.tasks || []).map((task, i) => renderProposal(message, task, i)));
    }
    if (role === 'tool') {
      const tool = message.tool || {};
      const name = tool.name || 'Tool';
      const input = tool.input == null ? '' : String(tool.input);
      const details = h('details', { class: 'msg tool', dataset: { role } },
        h('summary', null,
          icon('chevron', 'tool-chevron'),
          icon(toolIcon(name), 'tool-icon'),
          h('span', { class: 'tool-name', text: name }),
          h('span', { class: 'tool-input', text: input.split('\n')[0] })));
      const body = h('div', { class: 'tool-body' });
      if (input) body.appendChild(h('pre', { text: input }));
      if (text && text !== input) body.appendChild(h('pre', { class: 'tool-result', text }));
      if (!input && !text) body.appendChild(h('p', { class: 'muted', text: 'No further details.' }));
      details.appendChild(body);
      return details;
    }
    if (role === 'error') {
      return h('div', { class: 'msg error', dataset: { role }, role: 'alert' }, icon('alert'), h('div', { class: 'error-text', text }));
    }
    return h('div', { class: 'msg system', dataset: { role } }, h('span', { text }));
  }

  // A task Ask AgentIde suggests. Nothing exists until the user answers here.
  function renderProposal(message, task, index) {
    const { project, chatId } = state;
    const answer = (action) => async () => {
      card.querySelectorAll('button').forEach((button) => { button.disabled = true; });
      await call('decideTask', project, chatId, message.id, index, action);
      if (state.chatId === chatId) await refreshOpenChat(); // also after an error, which may have come after the task was created
    };
    const button = (text, onclick, primary) => h('button', { type: 'button', class: (primary ? 'primary' : 'ghost') + ' small', text, onclick });
    const start = (text) => button(text, answer('start'), true);
    let actions;
    if (task.dismissed) actions = [h('span', { class: 'muted', text: 'Declined' })];
    else if (task.chatId) actions = [h('span', { class: 'muted', text: `Agent started on ${task.beadId}` }), button('Open chat', () => openIn(task.project, 'chat', task.chatId))];
    else if (task.beadId) actions = [h('span', { class: 'muted', text: `Created as ${task.beadId}` }), start('Start agent')];
    else actions = [start('Create and start agent'), button('Create task', answer('create')), button('No', answer('dismiss'))];
    const body = h('div', { class: 'md' });
    body.appendChild(md.renderMarkdown(task.body));
    const card = h('section', { class: 'proposal', 'aria-label': `Proposed task: ${task.title}` },
      h('small', { class: 'muted', text: `Proposed task · ${task.name}` }), h('strong', { text: task.title }), body,
      h('div', { class: 'proposal-actions' }, actions));
    return card;
  }

  // Follows a link from Ask AgentIde into a project.
  async function openIn(project, kind, id) {
    if (!state.projects.some((p) => p.path === project)) { toast('This project is not in the list. Open the folder again.', 'error'); return; }
    if (project !== state.project) await openProject(project);
    if (project !== state.project) return;
    if (kind === 'run') openRun(id);
    else openChat(id);
  }

  function autoScroll(force) {
    const box = $('messages');
    if (force || state.stick) box.scrollTop = box.scrollHeight;
  }

  // ---------- composer ----------
  function setDraftStep(stepId) {
    state.draft.stepId = stepId || '';
    const step = stepById(stepId);
    if (step && step.agent) {
      const agent = agentById(step.agent);
      if (agent && agent.available) state.draft.agent = agent.id;
      else toast(`${agentLabel(step.agent)} is not installed. Using ${agentLabel(state.draft.agent)} instead.`, 'error');
    }
    renderComposer();
    renderChatHeader();
    renderStatus();
    ensureSkillsForAgent();
  }

  function renderContext() {
    const beadId = state.chat ? state.chat.beadId : state.draft.beadId;
    const bead = state.beads.find((item) => item.id === beadId);
    $('bead-context').hidden = !beadId || !state.project;
    $('bead-link').textContent = bead ? `${bead.id} · ${bead.title}` : beadId || '';
    $('unlink-bead').hidden = !!state.chat;
    $('pick-task').hidden = !state.project || !!beadId;
    $('show-skills').hidden = !state.project;
    const step = stepById(state.chat ? state.chat.stepId : state.draft.stepId);
    renderBuildRequest(bead, step);
    const active = activeSkills();
    $('skill-count').textContent = active.length ? `Skills · ${active.length}` : 'Skills';
    $('show-skills').title = active.map((s) => s.name).join(', ') || 'Choose skills';
    renderRunPanel(bead, active);
  }

  function activeSkills() {
    const step = stepById(state.chat ? state.chat.stepId : state.draft.stepId);
    return state.skills.filter((s) => (state.skillsAgent === currentAgent() && s.enabled) || step?.skills.includes(s.id));
  }

  function renderRunPanel(task, skills = activeSkills()) {
    if (!state.project) return;
    const beadId = state.chat ? state.chat.beadId : state.draft.beadId;
    window.renderRunPanel($('run-panel'), {
      state, h, skills, openChat, openRun,
      run: state.chatId ? runOf(state.chatId) : beadId && state.runs.runs.find((run) => run.beadId === beadId),
      task: task || state.beads.find((item) => item.id === beadId),
      openTask: board.openTask,
      pickTask: board.pickTask,
      openSkills: () => showSettings('skills', currentAgent()),
      openContract: factoryTask.openContract,
    });
  }

  function hasBuildDirective(text) {
    return text.trim().split('\n').at(-1).trim() === '@build';
  }

  function renderBuildRequest(bead, step) {
    const bar = $('build-request');
    const chat = state.chat;
    const project = state.project;
    bar.replaceChildren();
    bar.hidden = true;
    if (!bead || step?.id !== 'triage' || isRunning(state.chatId)) return;
    const buildAgent = agentLabel(stepById('build')?.agent || currentAgent());
    if (chat?.buildChatId && !chat.buildRequested && state.chats.some((c) => c.id === chat.buildChatId)) {
      bar.append('Build started', h('button', { type: 'button', class: 'ghost small', text: 'Open Build', onclick: () => openChat(chat.buildChatId) }));
    } else if (chat?.buildRequested && bead.column === 'triage') {
      const decide = async (approved) => {
        const result = await call('decideBuild', project, chat.id, approved);
        if (project !== state.project) return;
        if (result?.chatId && state.chatId === chat.id && state.view === 'chat') openChat(result.chatId);
        else if (state.chatId === chat.id) refreshOpenChat();
        loadChats();
        loadBeads();
      };
      bar.append(`Start Build with ${buildAgent}?`,
        h('button', { class: 'ghost small', text: 'Keep in Triage', onclick: () => decide(false) }),
        h('button', { class: 'primary small', text: 'Start Build', onclick: () => decide(true) }));
    } else if (['intake', 'triage'].includes(bead.column) && currentPermissionMode() !== 'plan') {
      const input = $('composer-input');
      const automatic = hasBuildDirective(step.prompt);
      const toggle = h('input', {
        type: 'checkbox', id: 'auto-build', disabled: automatic,
        checked: automatic || hasBuildDirective(input.value),
        onchange: () => {
          input.value = toggle.checked ? (input.value ? input.value.trimEnd() + '\n' : '') + '@build' : input.value.trimEnd().slice(0, -'@build'.length).trimEnd();
          autoGrow();
          focusComposer();
        },
      });
      bar.append(h('label', {}, toggle, `Start Build with ${buildAgent} when ready`, h('code', { text: automatic ? '@build in step' : '@build' })));
    } else return;
    bar.hidden = false;
  }

  function renderComposer() {
    const chat = state.chat;
    const locked = !!chat;
    const agentSelect = $('agent-select');
    agentSelect.textContent = '';
    const agentValue = locked ? chat.agent : state.draft.agent;
    for (const agent of state.agents) {
      agentSelect.appendChild(h('option', {
        value: agent.id,
        disabled: !agent.available,
        text: agent.available ? agent.label : `${agent.label} (not installed)`,
      }));
    }
    if (agentValue && !agentById(agentValue)) agentSelect.appendChild(h('option', { value: agentValue, text: agentValue }));
    if (!state.agents.length && !agentValue) agentSelect.appendChild(h('option', { value: '', text: 'No agents' }));
    agentSelect.value = agentValue || '';
    agentSelect.disabled = locked;

    const stepSelect = $('step-select');
    stepSelect.textContent = '';
    stepSelect.appendChild(h('option', { value: '', text: 'No step' }));
    for (const step of state.steps) stepSelect.appendChild(h('option', { value: step.id, text: step.name }));
    const stepValue = locked ? chat.stepId || '' : state.draft.stepId || '';
    if (stepValue && !stepById(stepValue)) stepSelect.appendChild(h('option', { value: stepValue, text: '(deleted step)' }));
    stepSelect.value = stepValue;
    stepSelect.disabled = locked;
    stepSelect.parentElement.hidden = !state.project;
    renderContext();

    const lockTitle = 'Agent and step are fixed for an existing chat. Start a new chat (⌘N) to change them.';
    agentSelect.parentElement.title = locked ? lockTitle : 'Agent for new chats';
    stepSelect.parentElement.title = locked ? lockTitle : 'Step for new chats';
    agentSelect.parentElement.classList.toggle('locked', locked);
    stepSelect.parentElement.classList.toggle('locked', locked);

    $('permission-select').querySelector('[value=bypassPermissions]').hidden = currentAgent() === 'codex';
    $('permission-select').value = currentPermissionMode();
    renderModelControls();
    $('composer-input').placeholder = asking() ? 'Ask about anything in AgentIde…' : chat && (chat.messages || []).length
      ? 'Reply to the agent…  (Enter to send, Shift+Enter for a new line)'
      : 'Describe what the agent should do…  (Enter to send, Shift+Enter for a new line)';
  }

  function autoGrow() {
    const input = $('composer-input');
    if (!input || input.offsetParent === null) return;
    input.style.height = 'auto';
    const max = Math.max(120, Math.round(window.innerHeight * 0.4));
    input.style.height = Math.min(input.scrollHeight, max) + 'px';
    input.style.overflowY = input.scrollHeight > max ? 'auto' : 'hidden';
  }

  function focusComposer() {
    const input = $('composer-input');
    if (input && !$('chat-view').hidden) requestAnimationFrame(() => input.focus());
  }

  // ---------- project data ----------
  async function loadSteps() {
    const project = state.project;
    if (!project || asking()) { state.steps = []; return; }
    const steps = await call('listSteps', project);
    if (project !== state.project) return;
    state.steps = Array.isArray(steps) ? steps : [];
    if (!state.chat && state.draft.stepId && !stepById(state.draft.stepId)) state.draft.stepId = '';
    if (state.project) {
      renderComposer();
      renderChatHeader();
      if (!state.chat) renderMessages();
    }
  }

  function ensureSkillsForAgent() {
    const agent = currentAgent();
    if (!state.project) return;
    if (agent !== state.skillsAgent && !asking()) loadSkills();
    else renderContext();
  }

  async function loadSkills() {
    const project = state.project;
    const agent = currentAgent() || pickDefaultAgent();
    if (!project || asking()) { state.skills = []; return; }
    const skills = await call('listSkills', project, agent);
    if (project !== state.project || agent !== currentAgent()) return;
    state.skills = Array.isArray(skills) ? skills : [];
    state.skillsAgent = agent;
    renderContext();
  }

  async function loadBeads() {
    const project = state.project;
    const token = state.projectToken;
    if (!project || asking()) { state.beadsStatus = null; state.beads = []; return; }
    const status = await call('beadsStatus', project);
    if (token !== state.projectToken) return;
    state.beadsStatus = status || { cli: false, initialized: false };
    if (state.beadsStatus.initialized) {
      const beads = await call('listBeads', project);
      if (token !== state.projectToken) return;
      state.beads = Array.isArray(beads) ? beads : [];
    } else {
      state.beads = [];
    }
    renderTaskSetup();
    renderContext();
    board.render();
    scheduleRuns();
  }

  async function initBeads() {
    const project = state.project;
    const buttons = ['init-beads', 'board-init', 'import-beans'].map((id) => $(id));
    for (const button of buttons) { button.disabled = true; button.textContent = 'Setting up…'; }
    const result = await call('initBeads', project);
    for (const button of buttons) {
      button.disabled = false;
      button.textContent = button.id === 'import-beans' ? 'Import missing Beans issues' : 'Enable Beads';
    }
    if (project !== state.project) return;
    if (result) toast('Beads enabled. Imported ' + result.imported + ' issues.');
    await loadBeads();
  }

  function renderTaskSetup() {
    const status = state.beadsStatus;
    settings.renderTasks();
    $('board-setup').hidden = !status || status.initialized;
    $('board-init').hidden = !status?.cli;
    $('board-setup-note').textContent = status?.cli
      ? 'Set up local Beads and agent instructions. Creates a Git repository if needed.' + (status.legacy ? ' Imports existing Beans issues.' : '')
      : 'Tasks need Beads (bd). Install it with brew install beads, then refresh.';
  }

  // ---------- status bar ----------
  function renderStatus() {
    $('status-path').textContent = asking() ? 'All projects' : state.project ? shortPath(state.project) : 'No project';
    $('status-path').title = asking() ? '' : state.project || '';
    const agent = currentAgent();
    const chosen = agent ? agentOptionsFor(agent) : { model: '', effort: '' };
    const extras = [chosen.model, chosen.effort && `effort ${chosen.effort}`].filter(Boolean).join(', ');
    $('status-agent').textContent = agent ? `Agent: ${agentLabel(agent)}${extras ? ` (${extras})` : ''}` : '';
    $('status-permission').textContent = `Permissions: ${asking() ? 'Read only' : PERMISSIONS[currentPermissionMode()]}`;
    const cost = state.chatId ? state.costs.get(state.chatId) : undefined;
    const costEl = $('status-cost');
    costEl.hidden = typeof cost !== 'number';
    costEl.textContent = typeof cost === 'number' ? `Last run: $${cost.toFixed(cost < 1 ? 4 : 2)}` : '';
  }

  // ---------- context menu ----------
  function showContextMenu(x, y, items) {
    const menu = $('context-menu');
    menu.textContent = '';
    for (const item of items.filter(Boolean)) {
      const button = h('button', {
        class: 'menu-item' + (item.danger ? ' danger' : ''),
        type: 'button',
        text: item.label,
        onclick: () => {
          if (item.confirm && button.dataset.armed !== '1') {
            button.dataset.armed = '1';
            button.textContent = 'Click again to confirm';
            return;
          }
          hideContextMenu();
          item.action();
        },
      });
      menu.appendChild(button);
    }
    menu.hidden = false;
    const rect = menu.getBoundingClientRect();
    menu.style.left = Math.min(x, window.innerWidth - rect.width - 8) + 'px';
    menu.style.top = Math.min(y, window.innerHeight - rect.height - 8) + 'px';
  }

  function hideContextMenu() {
    $('context-menu').hidden = true;
  }

  // ---------- layout toggles ----------
  function toggleLeft() {
    document.body.classList.toggle('left-collapsed');
    saveUiPrefs();
  }

  function toggleRight() {
    if (state.view !== 'chat') return;
    document.body.classList.toggle('right-collapsed');
    saveUiPrefs();
  }

  function shortcuts(e) {
    if ($('task-dialog').open || $('factory-dialog').open) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Escape') { hideContextMenu(); return; }
    if (!mod || e.altKey) return;
    const key = e.key.toLowerCase();
    if (state.view === 'board' && key === 'f') { e.preventDefault(); $('board-query').focus(); return; }
    if (key === 'n' && !e.shiftKey) { e.preventDefault(); newChat(); }
    else if (key === 'b') { e.preventDefault(); toggleLeft(); }
    else if (key === 'j') { e.preventDefault(); toggleRight(); }
  }

  // ---------- wiring ----------
  function bind() {
    $('ask').addEventListener('click', () => { if (asking()) newChat(); else openProject(state.assistant); });
    $('open-folder').addEventListener('click', openFolder);
    $('choose-folder-big').addEventListener('click', openFolder);
    $('new-chat').addEventListener('click', () => newChat());
    window.addEventListener('focus', () => readOpenChat().then(announce));
    document.querySelectorAll('[data-nav]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.nav)));
    $('toggle-left').addEventListener('click', toggleLeft);
    $('toggle-right').addEventListener('click', toggleRight);
    $('show-skills').addEventListener('click', () => showSettings('skills', currentAgent()));
    $('pick-task').addEventListener('click', board.pickTask);
    $('bead-link').addEventListener('click', () => board.openTask(state.chat ? state.chat.beadId : state.draft.beadId));
    $('unlink-bead').addEventListener('click', () => {
      state.draft.beadId = '';
      renderContext();
      focusComposer();
    });

    const input = $('composer-input');
    input.addEventListener('input', () => {
      autoGrow();
      const toggle = $('auto-build');
      if (toggle && !toggle.disabled) toggle.checked = hasBuildDirective(input.value);
    });
    input.addEventListener('paste', (e) => {
      const files = [...(e.clipboardData?.items || [])]
        .filter((item) => item.kind === 'file' && IMAGE_TYPES.includes(item.type))
        .map((item) => item.getAsFile());
      if (!files.length) return;
      e.preventDefault();
      addImages(files);
    });
    const composer = $('composer');
    composer.addEventListener('dragover', (e) => {
      if (![...(e.dataTransfer?.items || [])].some((item) => item.kind === 'file')) return;
      e.preventDefault();
      composer.classList.add('dropping');
    });
    composer.addEventListener('dragleave', (e) => {
      if (!composer.contains(e.relatedTarget)) composer.classList.remove('dropping');
    });
    composer.addEventListener('drop', (e) => {
      composer.classList.remove('dropping');
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      addImages(e.dataTransfer.files).then((added) => {
        if (!added) toast('Only PNG, JPEG, GIF and WebP images can be attached.', 'error');
      });
    });
    $('attach-image').addEventListener('click', () => $('attach-input').click());
    $('attach-input').addEventListener('change', (e) => {
      addImages(e.target.files);
      e.target.value = '';
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
      if (e.shiftKey && !(e.metaKey || e.ctrlKey)) return; // newline
      e.preventDefault();
      send();
    });
    $('composer').addEventListener('submit', (e) => {
      e.preventDefault();
      if (isRunning(state.chatId)) stop();
      else send();
    });

    $('agent-select').addEventListener('change', async (e) => {
      if (state.chat) return;
      state.draft.agent = e.target.value;
      renderComposer();
      renderStatus();
      ensureSkillsForAgent();
      const saved = await call('saveSettings', { defaultAgent: e.target.value });
      if (saved && typeof saved === 'object') state.settings = { ...state.settings, ...saved };
    });
    $('step-select').addEventListener('change', (e) => {
      if (state.chat) return;
      setDraftStep(e.target.value);
      if (!state.chat) renderMessages();
    });
    $('permission-select').addEventListener('change', async (e) => {
      const mode = e.target.value;
      state.settings.permissionMode = mode;
      renderContext();
      renderStatus();
      const saved = await call('saveSettings', { permissionMode: mode });
      if (saved && typeof saved === 'object') state.settings = { ...state.settings, ...saved };
      renderStatus();
      toast(`Permission mode: ${PERMISSIONS[mode]}`);
    });

    $('model-input').addEventListener('change', async (e) => {
      const agent = currentAgent();
      const model = e.target.value.trim();
      if (model === agentOptionsFor(agent).model) { e.target.value = model; return; }
      if (await saveAgentOption(agent, { model })) {
        toast(model ? `${agentLabel(agent)} model: ${model}` : `${agentLabel(agent)} uses its default model`);
      } else {
        e.target.value = agentOptionsFor(agent).model;
      }
    });
    $('model-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
      else if (e.key === 'Escape') { e.target.value = agentOptionsFor(currentAgent()).model; e.target.blur(); }
    });
    $('effort-select').addEventListener('change', async (e) => {
      const agent = currentAgent();
      const effort = e.target.value;
      if (await saveAgentOption(agent, { effort })) {
        toast(effort ? `${agentLabel(agent)} effort: ${effort}` : `${agentLabel(agent)} uses its default effort`);
      }
    });

    $('messages').addEventListener('scroll', () => {
      const box = $('messages');
      state.stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 48;
    });

    // Links and copy buttons inside rendered markdown.
    document.addEventListener('click', (e) => {
      const copy = e.target.closest('[data-copy]');
      if (copy) {
        const code = copy.parentElement.querySelector('pre');
        if (code) copyText(code.textContent, 'Code copied.');
        return;
      }
      const link = e.target.closest('a[data-external]');
      if (link) {
        e.preventDefault();
        const href = link.getAttribute('href');
        if (/^agentide:/i.test(href)) {
          const { pathname, searchParams } = new URL(href);
          openIn(searchParams.get('project'), pathname, searchParams.get('id'));
          return;
        }
        if (/^https:\/\//i.test(href)) window.open(href, '_blank', 'noopener'); // main opens it in the browser
        else copyText(href, `Link copied: ${href}`);
        return;
      }
      if (!e.target.closest('#context-menu')) hideContextMenu();
    });

    $('board-init').onclick = initBeads;

    window.addEventListener('resize', autoGrow);
    window.addEventListener('blur', hideContextMenu);
    document.addEventListener('keydown', shortcuts);

    api.onChatEvent(handleChatEvent);
    api.onMenu(async (msg) => {
      if (msg.action === 'project-opened' && msg.path) {
        await loadProjects();
        await openProject(msg.path);
      } else if (msg.action === 'new-chat') {
        newChat();
      }
    });
    // Refresh relative times now and then.
    setInterval(() => { if (state.project) renderChats(); }, 60000);
  }

  function renderNoApi() {
    document.body.className = 'no-api';
    document.body.textContent = '';
    document.body.appendChild(h('div', { class: 'no-api-box' },
      h('span', { class: 'welcome-icon' }, icon('bot')),
      h('h1', { text: 'AgentIde' }),
      h('p', { text: 'This page is the interface of the AgentIde desktop app and only works inside the app.' }),
      h('p', { class: 'muted', text: 'Start the app with "npm start" in the desktop/ folder.' })));
  }

  async function boot() {
    hydrateIcons();
    if (!api) { renderNoApi(); return; }
    loadUiPrefs();
    bind();
    const [settings, agents, assistant] = await Promise.all([call('getSettings'), call('listAgents'), call('assistant')]);
    if (assistant) state.assistant = assistant.path;
    $('ask').hidden = !assistant;
    if (settings && typeof settings === 'object') state.settings = { ...state.settings, ...settings };
    state.agents = Array.isArray(agents) ? agents : [];
    state.draft.agent = pickDefaultAgent();
    await loadProjects();
    const last = state.settings.lastProject;
    if (last && state.projects.some((p) => p.path === last)) await openProject(last);
    else renderAll();
    autoGrow();
    focusComposer();
  }

  boot();
})();
