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
  const BEAD_STATUSES = ['in-progress', 'todo', 'draft', 'blocked', 'deferred', 'completed', 'scrapped'];
  const BEAD_STATUS_LABEL = {
    'in-progress': 'In progress',
    todo: 'Open', blocked: 'Blocked', deferred: 'Deferred',
    draft: 'Draft',
    completed: 'Completed',
    scrapped: 'Scrapped',
  };
  const AGENT_BADGE = { claude: 'C', codex: 'X', gemini: 'G' };

  // ---------- state ----------
  const state = {
    settings: { lastProject: null, defaultAgent: 'claude', permissionMode: 'acceptEdits', agentOptions: {} },
    agents: [],
    projects: [],
    project: null,
    projectToken: 0,
    board: false,
    factory: false,
    draftKey: null,
    chats: [],
    chatId: null,
    chat: null,
    steps: [],
    skills: [],
    skillsAgent: null,
    beads: [],
    beadsStatus: null,
    tab: 'beads',
    running: new Set(),
    streams: new Map(), // chatId -> streaming assistant text
    costs: new Map(), // chatId -> last costUsd
    transientErrors: new Map(), // chatId -> [text] errors that may not be persisted
    provisional: null, // { chatId, text, node } assistant text frozen by a tool call
    draft: { agent: null, stepId: '', beadId: '' },
    drafts: new Map(),
    attachments: [], // { name, path, url } images saved for the next message
    attaching: 0,
    editingStep: null, // step id or 'new'
    stepDraft: null,
    expandedBead: null,
    renamingChat: null,
    stick: true,
    sending: false,
  };

  const factoryTask = window.createFactoryTask({ state, h, $, call, refreshOpenChat, openChat, loadBeads, loadChats });
  const board = window.createProjectBoard({ state, $, h, icon, ago, call, md, agentLabel, loadBeads, openChat, draftTask });

  // The workspace card shows one view: 'chat', the project 'board' or the 'factory' overview.
  function setView(view) {
    state.board = !!state.project && view === 'board';
    state.factory = view === 'factory';
    const wide = state.board || state.factory;
    document.body.classList.toggle('on-board', wide);
    $('board-view').hidden = !state.board;
    $('factory-view').hidden = !state.factory;
    $('chat-view').hidden = wide;
    $('show-board').classList.toggle('active', state.board);
    $('show-factory').classList.toggle('active', state.factory);
    $('toggle-board').setAttribute('aria-pressed', String(state.board));
    $('toggle-factory').setAttribute('aria-pressed', String(state.factory));
    if (!state.board) $('task-dialog').close();
    renderChats();
  }

  function setBoard(visible) {
    setView(visible ? 'board' : 'chat');
  }

  function showBoard() {
    setBoard(true);
    loadBeads();
  }

  function showFactory() {
    setView('factory');
    const view = $('factory-view');
    if (!view.firstElementChild) {
      view.appendChild(h('iframe', { src: 'factory-overview/index.html', title: 'Factory overview' }));
    }
  }

  function leaveWideView() {
    setView('chat');
    renderChatView();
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

  async function saveAgentOption(agent, change) {
    const saved = await call('saveSettings', { agentOptions: { [agent]: change } });
    if (saved && typeof saved === 'object') state.settings = { ...state.settings, ...saved };
    renderModelControls();
    renderStatus();
    return Boolean(saved);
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
      if (prefs.tab && ['steps', 'skills', 'beads', 'memory', 'factory'].includes(prefs.tab)) state.tab = prefs.tab;
    } catch { /* ignore */ }
  }

  function saveUiPrefs() {
    try {
      localStorage.setItem('agentide.ui', JSON.stringify({
        leftCollapsed: document.body.classList.contains('left-collapsed'),
        rightCollapsed: document.body.classList.contains('right-collapsed'),
        tab: state.tab,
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
    if (state.tab === 'factory') window.renderFactory($('panel-factory'), path);
    state.chatId = null;
    state.chat = null;
    state.chats = [];
    state.steps = [];
    state.skills = [];
    state.beads = [];
    state.beadsStatus = null;
    $('note-body').value = '';
    $('memory-path').textContent = '';
    $('note-list').replaceChildren();
    $('rtk-hooks').replaceChildren();
    state.editingStep = null;
    state.expandedBead = null;
    state.renamingChat = null;
    $('new-bead-input').value = '';
    setBoard(!keepPrompt);
    renderAll();
    const saved = await call('saveSettings', { lastProject: path });
    if (saved && typeof saved === 'object') state.settings = { ...state.settings, ...saved };
    if (token !== state.projectToken) return;
    await Promise.all([loadChats(), loadSteps(), loadSkills(), loadBeads(), state.tab === 'memory' && loadIntegrations()]);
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
      board.reset();
      setBoard(false);
      state.projectToken += 1;
      state.chat = null;
      state.chatId = null;
      state.chats = [];
      state.steps = [];
      state.skills = [];
      state.beads = [];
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
  }

  function newChat(draftKey = null) {
    if (!state.project) { toast('Choose a folder first.'); return; }
    setBoard(false);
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
    setBoard(false);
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

  function startStepChat(step) {
    const beadId = state.chat?.beadId;
    if (state.chatId) newChat();
    if (beadId && !state.draft.beadId) state.draft.beadId = beadId;
    setDraftStep(step.id);
    renderMessages();
    focusComposer();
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
        if (state.tab === 'memory') loadIntegrations();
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
    renderPanel();
    renderStatus();
  }

  function renderTitle() {
    const project = currentProject();
    $('title-project').textContent = project ? project.name || baseName(project.path) : 'No project';
    document.title = project ? `${project.name || baseName(project.path)} – AgentIde` : 'AgentIde';
    document.body.classList.toggle('no-project', !project);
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
        onclick: () => { if (active) showBoard(); else openProject(project.path); },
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
    section.hidden = !hasActive;
    if (!hasActive && section.parentElement !== $('sidebar')) $('sidebar').appendChild(section);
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
    $('new-chat').classList.toggle('active', !!state.project && !state.chatId && !state.board && !state.factory);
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
    const active = chat.id === state.chatId && !state.board && !state.factory;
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
    if (!state.editingStep) renderSteps();
    if (state.tab === 'beads') renderBeads();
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

  function renderWelcome() {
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
        onclick: () => { showPanel('steps'); beginEditStep('new'); },
      }, icon('plus'), 'Add step'));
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
      return h('div', { class: 'msg assistant', dataset: { role } }, content);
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
    renderSteps();
    renderStatus();
    ensureSkillsForAgent();
  }

  function renderContext() {
    const beadId = state.chat ? state.chat.beadId : state.draft.beadId;
    const bead = state.beads.find((item) => item.id === beadId);
    $('bead-context').hidden = !beadId || !state.project;
    $('bead-link').textContent = bead ? `${bead.id} · ${bead.title}` : beadId || '';
    $('unlink-bead').hidden = !!state.chat;
    $('show-beads').hidden = !state.project || !!beadId;
    $('show-skills').hidden = !state.project;
    const step = stepById(state.chat ? state.chat.stepId : state.draft.stepId);
    renderBuildRequest(bead, step);
    const active = state.skills.filter((s) => (state.skillsAgent === currentAgent() && s.enabled) || step?.skills.includes(s.id));
    $('skill-count').textContent = active.length ? `Skills · ${active.length}` : 'Skills';
    $('show-skills').title = active.map((s) => s.name).join(', ') || 'Choose skills';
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
        if (result?.chatId && state.chatId === chat.id && !state.board && !state.factory) openChat(result.chatId);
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
    $('composer-input').placeholder = chat && (chat.messages || []).length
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

  // ---------- right panel ----------
  function showPanel(tab) {
    document.body.classList.remove('right-collapsed');
    setTab(tab);
  }

  function setTab(tab) {
    state.tab = tab;
    if (tab === 'factory') window.renderFactory($('panel-factory'), state.project);
    saveUiPrefs();
    renderPanel();
    if (tab === 'memory') loadIntegrations();
    if (tab === 'beads' && state.project) loadBeads();
    if (tab === 'skills' && state.project) ensureSkillsForAgent(true);
  }

  function renderPanel() {
    document.querySelectorAll('.panel-tab').forEach((tab) => {
      const active = tab.dataset.tab === state.tab;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.panel-body').forEach((pane) => { pane.hidden = pane.dataset.pane !== state.tab; });
    renderSteps();
    renderSkills();
    renderBeads();
  }

  // ----- steps -----
  async function loadSteps() {
    const project = state.project;
    if (!project) { state.steps = []; renderSteps(); return; }
    const steps = await call('listSteps', project);
    if (project !== state.project) return;
    state.steps = Array.isArray(steps) ? steps : [];
    renderSteps();
    if (!state.chat && state.draft.stepId && !stepById(state.draft.stepId)) state.draft.stepId = '';
    if (state.project) {
      renderComposer();
      renderChatHeader();
      if (!state.chat) renderMessages();
    }
  }

  function beginEditStep(id) {
    const step = id === 'new' ? null : stepById(id);
    state.editingStep = id;
    state.stepDraft = {
      id: step ? step.id : undefined,
      name: step ? step.name : '',
      prompt: step ? step.prompt || '' : '',
      agent: step ? step.agent || '' : '',
      skills: step && Array.isArray(step.skills) ? step.skills.slice() : [],
      error: '',
    };
    renderSteps();
    requestAnimationFrame(() => {
      const field = document.querySelector('.step-editor .step-name');
      if (field) field.focus();
    });
  }

  async function saveStepDraft() {
    const draft = state.stepDraft;
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      draft.error = 'Give the step a name.';
      renderSteps();
      return;
    }
    const step = { name, prompt: draft.prompt.trim(), agent: draft.agent || null, skills: draft.skills };
    if (draft.id) step.id = draft.id;
    const saved = await call('saveStep', state.project, step);
    if (!saved) return;
    state.editingStep = null;
    state.stepDraft = null;
    await loadSteps();
    if (!draft.id && !state.chatId) startStepChat(saved);
    toast(`Saved step "${name}".`);
  }

  async function deleteStep(id) {
    const result = await call('deleteStep', state.project, id);
    if (!result) return;
    state.editingStep = null;
    state.stepDraft = null;
    if (state.draft.stepId === id) state.draft.stepId = '';
    await loadSteps();
    toast('Step deleted.');
  }

  function renderSteps() {
    const list = $('step-list');
    list.textContent = '';
    $('add-step').disabled = !state.project;
    if (!state.project) {
      list.appendChild(h('li', { class: 'panel-empty', text: 'Open a project to see its steps.' }));
      return;
    }
    if (state.editingStep === 'new') list.appendChild(h('li', { class: 'step-item editing' }, renderStepEditor()));
    for (const step of state.steps) {
      if (state.editingStep === step.id) {
        list.appendChild(h('li', { class: 'step-item editing', dataset: { stepId: step.id } }, renderStepEditor()));
        continue;
      }
      const skillCount = Array.isArray(step.skills) ? step.skills.length : 0;
      const meta = [];
      if (step.agent) meta.push(agentLabel(step.agent));
      if (skillCount) meta.push(`${skillCount} skill${skillCount === 1 ? '' : 's'}`);
      const row = h('button', {
        class: 'step-row',
        type: 'button',
        title: `Start a chat in the ${step.name} step`,
        dataset: { testid: 'step-item' },
        onclick: () => startStepChat(step),
      },
      h('span', { class: 'step-play' }, icon('play')),
      h('span', { class: 'step-text' },
        h('strong', { text: step.name }),
        step.prompt ? h('small', { text: step.prompt.split('\n')[0].slice(0, 110) }) : h('small', { class: 'muted', text: 'No instructions' }),
        meta.length ? h('span', { class: 'step-meta', text: meta.join(' · ') }) : null));
      const edit = h('button', {
        class: 'icon-button hover-action', type: 'button', title: 'Edit step', 'aria-label': `Edit ${step.name}`,
        onclick: (e) => { e.stopPropagation(); beginEditStep(step.id); },
      }, icon('pencil'));
      const selected = (state.chat ? state.chat.stepId : state.draft.stepId) === step.id;
      list.appendChild(h('li', { class: 'step-item' + (selected ? ' selected' : ''), dataset: { stepId: step.id } }, row, edit));
    }
    if (!state.steps.length && state.editingStep !== 'new') {
      list.appendChild(h('li', { class: 'panel-empty', text: 'No steps. Add one with the button above.' }));
    }
  }

  function renderStepEditor() {
    const draft = state.stepDraft;
    const isNew = !draft.id;
    const name = h('input', {
      class: 'text-input step-name', type: 'text', value: draft.name, placeholder: 'Name, e.g. Triage', 'aria-label': 'Step name',
      oninput: (e) => { draft.name = e.target.value; if (draft.error) { draft.error = ''; errorEl.textContent = ''; } },
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); saveStepDraft(); } },
    });
    const prompt = h('textarea', {
      class: 'text-input step-prompt', rows: 6, placeholder: 'Instructions for the agent in this step…', 'aria-label': 'Instructions',
      oninput: (e) => { draft.prompt = e.target.value; },
      onkeydown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveStepDraft(); } },
    });
    prompt.value = draft.prompt;
    const agent = h('select', {
      class: 'text-input', 'aria-label': 'Agent for the step',
      onchange: (e) => { draft.agent = e.target.value; },
    }, h('option', { value: '', text: 'Whichever agent the chat uses' }),
    state.agents.map((a) => h('option', { value: a.id, text: a.available ? a.label : `${a.label} (not installed)` })));
    agent.value = draft.agent || '';
    const skills = h('div', { class: 'step-skills' });
    if (!state.skills.length) {
      skills.appendChild(h('p', { class: 'muted small', text: 'No skills in the library yet. Upload some on the Skills tab.' }));
    }
    for (const skill of state.skills) {
      const box = h('input', {
        type: 'checkbox',
        checked: draft.skills.includes(skill.id),
        onchange: (e) => {
          draft.skills = draft.skills.filter((id) => id !== skill.id);
          if (e.target.checked) draft.skills.push(skill.id);
        },
      });
      skills.appendChild(h('label', { class: 'check-row' }, box, h('span', { text: skill.name || skill.id })));
    }
    const errorEl = h('p', { class: 'field-error', text: draft.error || '' });
    const actions = h('div', { class: 'editor-actions' },
      h('button', { class: 'primary small', type: 'button', text: isNew ? 'Add' : 'Save', onclick: saveStepDraft }),
      h('button', { class: 'ghost small', type: 'button', text: 'Cancel', onclick: () => { state.editingStep = null; state.stepDraft = null; renderSteps(); } }));
    if (!isNew) {
      const del = h('button', {
        class: 'ghost small danger push-right', type: 'button', text: 'Delete',
        onclick: () => armConfirm(del, 'Confirm', () => deleteStep(draft.id)),
      });
      actions.appendChild(del);
    }
    return h('div', { class: 'step-editor' },
      h('label', { class: 'field' }, h('span', { text: 'Name' }), name),
      h('label', { class: 'field' }, h('span', { text: 'Instructions' }), prompt),
      h('label', { class: 'field' }, h('span', { text: 'Agent' }), agent),
      h('div', { class: 'field' }, h('span', { text: 'Skills' }), skills),
      errorEl,
      actions);
  }

  // ----- skills -----
  function ensureSkillsForAgent(force) {
    const agent = currentAgent();
    if (!state.project) return;
    if (force || agent !== state.skillsAgent) loadSkills();
    else renderSkills();
  }

  async function loadSkills() {
    const project = state.project;
    const agent = currentAgent() || pickDefaultAgent();
    if (!project) { state.skills = []; renderSkills(); return; }
    const skills = await call('listSkills', project, agent);
    if (project !== state.project || agent !== currentAgent()) return;
    state.skills = Array.isArray(skills) ? skills : [];
    state.skillsAgent = agent;
    renderSkills();
    if (state.editingStep) renderSteps();
  }

  function renderSkills() {
    window.renderSkillReviews($('skill-reviews'), { state, agent: currentAgent() || pickDefaultAgent(), call, loadSkills });
    renderContext();
    const list = $('skill-list');
    list.textContent = '';
    const agentId = currentAgent() || pickDefaultAgent();
    const agent = agentById(agentId);
    const file = agent && agent.instructionFile ? agent.instructionFile : 'AGENTS.md';
    const note = $('skills-instruction');
    note.textContent = '';
    note.append(
      'Checked skills get a short line in ',
      h('code', { text: file }),
      ` (${agent ? agent.label : agentId}).`);
    $('upload-skills').disabled = !state.project;
    if (!state.project) {
      list.appendChild(h('li', { class: 'panel-empty', text: 'Open a project to check skills.' }));
      return;
    }
    if (!state.skills.length) {
      list.appendChild(h('li', { class: 'panel-empty', text: 'No saved skills. Upload .md files to add some.' }));
      return;
    }
    const step = stepById(state.chat ? state.chat.stepId : state.draft.stepId);
    for (const skill of state.skills) {
      const box = h('input', {
        type: 'checkbox',
        checked: !!skill.enabled,
        'aria-label': `Use ${skill.name || skill.id}`,
        dataset: { skillId: skill.id },
        onchange: (e) => toggleSkill(skill, e.target),
      });
      const del = h('button', {
        class: 'icon-button hover-action', type: 'button', title: 'Remove from library', 'aria-label': 'Remove skill',
        onclick: (e) => { e.preventDefault(); armConfirm(del, 'Remove?', () => removeSkill(skill)); },
      }, icon('trash'));
      list.appendChild(h('li', { class: 'skill-item' + (skill.enabled ? ' enabled' : ''), dataset: { skillId: skill.id, testid: 'skill-item' } },
        h('label', { class: 'skill-label' }, box,
          h('span', { class: 'skill-text' },
            h('strong', { text: skill.name || skill.id }),
            step?.skills.includes(skill.id) ? h('small', { text: `Included in the ${step.name} step` }) : null,
            skill.description ? h('small', { text: skill.description }) : null,
            h('span', { class: 'skill-file mono', text: `.agents/skills/${skill.id}.md`, title: skill.file }))),
        del));
    }
  }

  async function toggleSkill(skill, checkbox) {
    const enabled = checkbox.checked;
    checkbox.disabled = true;
    const agent = currentAgent() || pickDefaultAgent();
    const result = await call('setSkillEnabled', state.project, agent, skill.id, enabled);
    checkbox.disabled = false;
    if (!result) { checkbox.checked = !enabled; return; }
    await loadSkills();
    toast(result.note || (enabled ? 'Skill checked.' : 'Skill unchecked.'));
  }

  async function uploadSkills() {
    if (!state.project) { toast('Choose a folder first.'); return; }
    const agent = currentAgent() || pickDefaultAgent();
    const result = await call('uploadSkills', state.project, agent);
    if (!result) return;
    const notes = Array.isArray(result.notes) ? result.notes : [];
    const added = Array.isArray(result.added) ? result.added : [];
    if (notes.length) notes.forEach((n) => toast(n, n.startsWith('Skipped ') ? 'error' : ''));
    else if (added.length) toast(`Added ${added.length} skill${added.length === 1 ? '' : 's'}.`);
    await loadSkills();
  }

  async function removeSkill(skill) {
    if (skill.enabled && !await call('setSkillEnabled', state.project, currentAgent(), skill.id, false)) return;
    const result = await call('deleteSkill', state.project, currentAgent(), skill.id);
    if (!result) return;
    toast(`Removed "${skill.name || skill.id}" from the library.`);
    await loadSkills();
  }

  async function loadIntegrations() {
    const project = state.project;
    if (!project) return;
    const info = await call('integrations', project);
    if (!info || state.project !== project) return;
    window.renderLake($('lake'), project, call);
    $('memory-path').textContent = info.memoryError || info.folder;
    $('auto-memory').checked = info.auto;
    $('note-count').textContent = info.notes.length + ' recent notes';
    $('note-list').replaceChildren(...info.notes.map((name) => h('li', { text: name })));
    $('rtk-status').textContent = info.rtk
      ? 'rtk is available. Add a project hook to compact shell output automatically. The CLI may ask you to trust the hook.'
      : 'Install or update rtk with brew install rtk, then reopen this tab.';
    if (info.savings) {
      $('rtk-status').textContent += ' rtk recorded ' + info.savings.commands.toLocaleString()
        + ' commands, ' + info.savings.saved.toLocaleString() + ' tokens saved (estimated).';
    }
    $('rtk-hooks').replaceChildren();
    if (info.rtk) for (const [agent, status] of Object.entries(info.hooks)) {
      const button = h('button', { type: 'button', class: 'ghost small', text: status === 'Available' ? 'Add hook' : status,
        disabled: status !== 'Available', dataset: { hook: agent },
        onclick: async () => {
          if (state.project !== project) return;
          button.disabled = true;
          if (await call('installHook', project, agent)) toast('Project hook configured for ' + agentLabel(agent));
          await loadIntegrations();
        } });
      $('rtk-hooks').append(h('div', { class: 'integration-actions' }, h('span', { text: agentLabel(agent) }), button));
    }
  }

  function bindMemory() {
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
      const last = state.chat?.messages?.findLast((msg) => msg.role === 'assistant');
      if (!last) return toast('There is no reply in this chat yet.');
      $('note-body').value = last.text.slice(0, 20000);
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
  }

  // ----- beads -----
  async function loadBeads() {
    const project = state.project;
    const token = state.projectToken;
    if (!project) { state.beadsStatus = null; state.beads = []; renderBeads(); return; }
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
    renderBeads();
    renderContext();
    board.render();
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
    if (!state.board) $('new-bead-input').focus();
  }

  async function createBead(title) {
    const clean = title.trim();
    if (!clean) return;
    const bead = await call('createBead', state.project, { title: clean });
    if (!bead) return;
    $('new-bead-input').value = '';
    toast(`Created bead "${clean}".`);
    await loadBeads();
  }

  async function setBeadStatus(bead, status) {
    const updated = await call('updateBead', state.project, bead.id, { status });
    if (!updated) { renderBeads(); return; }
    await loadBeads();
  }

  function workOnBead(bead) {
    if (!state.project) return;
    if (state.chatId) newChat();
    state.draft.beadId = bead.id;
    renderContext();
    focusComposer();
  }

  function renderBeads() {
    const setup = $('beads-setup');
    const main = $('beads-main');
    const list = $('bead-list');
    list.textContent = '';
    const status = state.beadsStatus;
    if (!state.project) {
      setup.hidden = true;
      main.hidden = false;
      $('new-bead-input').disabled = true;
      $('import-beans').hidden = true;
      list.appendChild(h('p', { class: 'panel-empty', text: 'Open a project to see its beads.' }));
      return;
    }
    $('new-bead-input').disabled = !status?.initialized;
    if (!status) {
      setup.hidden = true;
      main.hidden = false;
      list.appendChild(h('p', { class: 'panel-empty', text: 'Loading beads…' }));
      return;
    }
    setup.hidden = !!status.initialized;
    main.hidden = !status.initialized;
    $('board-setup').hidden = status.initialized;
    $('board-init').hidden = $('init-beads').hidden = !status.cli;
    $('setup-note').textContent = $('board-setup-note').textContent = status.cli
      ? 'Set up local Beads and agent instructions. Creates a Git repository if needed.' + (status.legacy ? ' Imports existing Beans issues.' : '')
      : 'Install Beads (bd) with brew install beads, then refresh.';
    $('import-beans').hidden = !status.legacy;
    if (!status.initialized) return;
    if (!state.beads.length) {
      list.appendChild(h('p', { class: 'panel-empty', text: 'No beads yet. Type a title above and press Enter.' }));
      return;
    }
    const groups = new Map();
    for (const bead of state.beads) {
      const key = bead.status || 'todo';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(bead);
    }
    const order = BEAD_STATUSES.filter((s) => groups.has(s)).concat([...groups.keys()].filter((s) => !BEAD_STATUSES.includes(s)));
    for (const key of order) {
      const beads = groups.get(key);
      const closed = key === 'completed' || key === 'scrapped';
      const group = h('details', { class: 'bead-group', open: !closed || beads.some((b) => b.id === state.expandedBead), dataset: { status: key } },
        h('summary', null,
          icon('chevron', 'group-chevron'),
          h('span', { class: `status-dot s-${key}` }),
          h('span', { class: 'group-name', text: BEAD_STATUS_LABEL[key] || key }),
          h('span', { class: 'count', text: String(beads.length) })));
      for (const bead of beads) group.appendChild(renderBead(bead));
      list.appendChild(group);
    }
  }

  function renderBead(bead) {
    const expanded = state.expandedBead === bead.id;
    const priority = bead.priority && bead.priority !== 'normal' ? bead.priority : '';
    const row = h('button', {
      class: 'bead-row',
      type: 'button',
      'aria-expanded': expanded ? 'true' : 'false',
      onclick: () => { state.expandedBead = expanded ? null : bead.id; renderBeads(); },
    },
    h('span', { class: 'bead-title', text: bead.title || bead.id }),
    h('span', { class: 'bead-meta' },
      bead.type ? h('span', { class: `tag type-${bead.type}`, text: bead.type }) : null,
      priority ? h('span', { class: `tag prio-${priority}`, text: priority }) : null,
      h('span', { class: 'bead-id mono', text: bead.id })));
    const item = h('div', { class: 'bead-item' + (expanded ? ' expanded' : ''), dataset: { beadId: bead.id, testid: 'bead-item' } }, row);
    if (expanded) {
      const body = h('div', { class: 'bead-body md small' });
      if (bead.body && bead.body.trim()) body.appendChild(md.renderMarkdown(bead.body));
      else body.appendChild(h('p', { class: 'muted', text: 'No description.' }));
      const statuses = BEAD_STATUSES.includes(bead.status) || !bead.status ? BEAD_STATUSES : BEAD_STATUSES.concat(bead.status);
      const select = h('select', {
        class: 'text-input small', 'aria-label': 'Status',
        onchange: (e) => setBeadStatus(bead, e.target.value),
      }, statuses.map((s) => h('option', { value: s, text: BEAD_STATUS_LABEL[s] || s })));
      select.value = bead.status || 'todo';
      const actions = h('div', { class: 'bead-actions' },
        h('label', { class: 'inline-field' }, h('span', { text: 'Status' }), select),
        h('button', { class: 'primary small link-bead', type: 'button', onclick: () => workOnBead(bead) }, icon('chat'), h('span', { text: state.chatId ? 'New chat with bead' : 'Link to chat' })));
      item.append(body, actions);
    }
    return item;
  }

  // ---------- status bar ----------
  function renderStatus() {
    $('status-path').textContent = state.project ? shortPath(state.project) : 'No project';
    $('status-path').title = state.project || '';
    const agent = currentAgent();
    const chosen = agent ? agentOptionsFor(agent) : { model: '', effort: '' };
    const extras = [chosen.model, chosen.effort && `effort ${chosen.effort}`].filter(Boolean).join(', ');
    $('status-agent').textContent = agent ? `Agent: ${agentLabel(agent)}${extras ? ` (${extras})` : ''}` : '';
    $('status-permission').textContent = `Permissions: ${PERMISSIONS[currentPermissionMode()]}`;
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
    if (state.board || state.factory) {
      setBoard(false);
      showPanel(state.tab);
      renderChatView();
      return;
    }
    document.body.classList.toggle('right-collapsed');
    saveUiPrefs();
  }

  // ---------- wiring ----------
  function bind() {
    $('open-folder').addEventListener('click', openFolder);
    $('choose-folder-big').addEventListener('click', openFolder);
    $('new-chat').addEventListener('click', () => newChat());
    $('show-board').addEventListener('click', showBoard);
    $('toggle-board').addEventListener('click', () => {
      if (!state.board) showBoard();
      else leaveWideView();
    });
    $('show-factory').addEventListener('click', showFactory);
    $('toggle-factory').addEventListener('click', () => {
      if (!state.factory) showFactory();
      else leaveWideView();
    });
    $('toggle-left').addEventListener('click', toggleLeft);
    $('toggle-right').addEventListener('click', toggleRight);
    $('show-skills').addEventListener('click', () => showPanel('skills'));
    $('show-beads').addEventListener('click', () => showPanel('beads'));
    $('bead-link').addEventListener('click', () => {
      state.expandedBead = state.chat ? state.chat.beadId : state.draft.beadId;
      showPanel('beads');
      document.querySelector('.bead-item.expanded')?.scrollIntoView({ block: 'nearest' });
    });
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
        if (/^https:\/\//i.test(href)) window.open(href, '_blank', 'noopener'); // main opens it in the browser
        else copyText(href, `Link copied: ${href}`);
        return;
      }
      if (!e.target.closest('#context-menu')) hideContextMenu();
    });

    document.querySelectorAll('.panel-tab').forEach((tab) => tab.addEventListener('click', () => setTab(tab.dataset.tab)));
    $('add-step').addEventListener('click', () => beginEditStep('new'));
    $('board-factory').onclick = () => { setBoard(false); showPanel('factory'); };
    $('upload-skills').addEventListener('click', uploadSkills);
    bindMemory();
    $('board-init').onclick = initBeads;
    $('import-beans').onclick = initBeads;
    $('init-beads').addEventListener('click', initBeads);
    $('new-bead-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); createBead(e.target.value); }
    });

    window.addEventListener('resize', autoGrow);
    window.addEventListener('blur', hideContextMenu);
    document.addEventListener('keydown', (e) => {
      if ($('task-dialog').open) return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') { hideContextMenu(); return; }
      if (!mod || e.altKey) return;
      const key = e.key.toLowerCase();
      if (state.board && key === 'f') { e.preventDefault(); $('board-query').focus(); return; }
      if (key === 'n' && !e.shiftKey) { e.preventDefault(); newChat(); }
      else if (key === 'b') { e.preventDefault(); toggleLeft(); }
      else if (key === 'j') { e.preventDefault(); toggleRight(); }
    });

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
    const [settings, agents] = await Promise.all([call('getSettings'), call('listAgents')]);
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
