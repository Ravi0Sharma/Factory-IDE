'use strict';

// Main process: one window with the chat UI from renderer/, IPC for projects, chats, steps, skills and beads.

const { app, BrowserWindow, Menu, dialog, ipcMain, nativeImage, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

// The smoke test and parallel profiles point userData elsewhere; this must happen before ready.
if (process.env.AGENTIDE_USER_DATA) app.setPath('userData', path.resolve(process.env.AGENTIDE_USER_DATA));

const { commandEnvironment, findBinary, listAgents, agentInfo, isAgent } = require('./lib/agents');
const { createStore } = require('./lib/store');
const { createRunner } = require('./lib/chat');
const skills = require('./lib/skills');
const { createBeads, BEADS_NOTE, checkId } = require('./lib/beads');
const { createMemory } = require('./lib/memory');
const rtk = require('./lib/rtk');
const { createFactory } = require('./lib/factory-service');
let beads, memory, factory;
const completions = new Map();

async function factorySend(p, id, text, signal) {
  if (signal.aborted || runner.isRunning(id)) throw new Error('Station cannot start.');
  const stop = () => runner.stop(id);
  signal.addEventListener('abort', stop, { once: true });
  const done = new Promise(resolve => completions.set(id, resolve));
  try {
    const start = await runner.send(p, id, text, { station: true });
    return start.error ? start : await done;
  } finally {
    signal.removeEventListener('abort', stop);
    completions.delete(id);
  }
}
const { createBoard, TRIAGE_NOTE } = require('./lib/board');

const mac = process.platform === 'darwin';
const APP_ICON = path.join(__dirname, 'assets', 'icon.png');
const rendererIndex = path.join(__dirname, 'renderer', 'index.html');

let win = null;
let store = null;
let runner = null;
let board = null;
let env = null;

function sendToRenderer(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function trusted(event) {
  if (!win || win.isDestroyed() || event.sender !== win.webContents) return false;
  const frame = event.senderFrame;
  if (!frame || frame !== win.webContents.mainFrame) return false;
  try {
    const url = new URL(frame.url);
    return url.protocol === 'file:' && fileURLToPath(url) === rendererIndex;
  } catch {
    return false;
  }
}

function errorText(error) {
  const text = error && typeof error.message === 'string' ? error.message : String(error || '');
  return text || 'Something went wrong.';
}

// Registers ide:<name>. With project: true the first argument must be a project in the list.
function handle(name, fn, { project = false } = {}) {
  ipcMain.handle('ide:' + name, async (event, ...args) => {
    if (!trusted(event)) return { error: 'Request denied.' };
    if (project && !store.hasProject(args[0])) return { error: 'This project is not in the list. Open the folder again.' };
    try {
      const result = await fn(...args);
      return result === undefined ? { ok: true } : result;
    } catch (error) {
      return { error: errorText(error) };
    }
  });
}

function requireAgent(agent) {
  if (!isAgent(agent)) throw new Error('Unknown agent.');
  return agent;
}

async function chooseFolder() {
  const result = await dialog.showOpenDialog(win, {
    title: 'Choose project folder', buttonLabel: 'Open', properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const project = store.addProject(result.filePaths[0]);
  return { path: project.path, name: project.name };
}

function systemPromptFor(projectPath, chat, body, { lean } = {}) {
  const ready = beads.status(projectPath).initialized;
  const instructions = factory.prompt(projectPath, chat);
  const parts = [instructions || (ready ? BEADS_NOTE : 'Beads is unavailable. Skip issue tracking until the user enables it.')];
  if (findBinary('rtk', env)) parts.push('Use rtk for compact shell output, e.g. rtk git status and rtk git diff. Avoid double prefixes. Use raw output when necessary.');
  const step = chat.stepId ? store.listSteps(projectPath).find((s) => s.id === chat.stepId) : null;
  if (step && !instructions) parts.push(`# Step: ${step.name}\n\n${step.prompt.trim()}`);
  const skillText = !lean && skills.skillPromptFor({
    libraryDir: store.skillsDir, projectPath, agent: chat.agent, station: chat.stepId || 'chat',
    ids: [...(step?.skills || []), ...(chat.factory?.skills || [])], lines: chat.factory?.lines || [], risk: chat.factory?.risk,
  });
  if (skillText) parts.push(skillText);
  if (chat.beadId) {
    if (!ready) throw new Error('Enable Beads before continuing a linked chat.');
    parts.push('Read the linked task first with bd show ' + checkId(chat.beadId) + ' --json.');
  }
  if (!instructions && chat.beadId && step?.id === 'triage' && store.getSettings().permissionMode !== 'plan') parts.push(TRIAGE_NOTE);
  return parts.join('\n\n');
}

function chatWithState(chat) {
  return { ...chat, running: runner.isRunning(chat.id) };
}

function registerHandlers() {
  const scoped = { project: true };
  handle('getFactory', factory.get, scoped);
  handle('simulateFactory', factory.simulate, scoped);
  handle('saveFactory', (p, config) => factory.configure(p, config, false), scoped);
  handle('activateFactory', (p, config) => factory.configure(p, config, true), scoped);
  handle('factoryReport', factory.inspect, scoped);
  handle('factoryAction', factory.action, scoped);
  handle('factoryQueue', factory.queue, scoped);
  handle('factoryStop', factory.stop, scoped);
  // Projects and settings
  handle('chooseFolder', chooseFolder);
  handle('listProjects', () => store.listProjects());
  handle('removeProject', (projectPath) => { store.removeProject(projectPath); return { ok: true }; });
  handle('getSettings', () => store.getSettings());
  handle('saveSettings', (patch) => store.saveSettings(patch));

  // Agents
  handle('listAgents', () => listAgents(env));

  // Chats
  handle('listChats', (projectPath) => {
    store.touchProject(projectPath);
    return store.listChats(projectPath).map((chat) => ({ ...chat, running: runner.isRunning(chat.id) }));
  }, { project: true });
  handle('createChat', (projectPath, options = {}) => {
    const opts = options && typeof options === 'object' ? options : {};
    const step = opts.stepId ? store.listSteps(projectPath).find((s) => s.id === opts.stepId) : null;
    const agent = opts.agent || step?.agent || store.getSettings().defaultAgent;
    const chat = store.createChat(projectPath, { ...opts, agent: requireAgent(agent) });
    return chatWithState(chat);
  }, { project: true });
  handle('getChat', (projectPath, chatId) => {
    const chat = store.getChat(projectPath, chatId);
    if (!chat) throw new Error('Chat not found.');
    return chatWithState(chat);
  }, { project: true });
  handle('renameChat', (projectPath, chatId, title) => {
    store.renameChat(projectPath, chatId, title);
    return { ok: true };
  }, { project: true });
  handle('deleteChat', (projectPath, chatId) => {
    if (factory.busy(projectPath)) throw new Error('Stop Factory before deleting a chat.');
    runner.stop(chatId);
    store.deleteChat(projectPath, chatId);
    return { ok: true };
  }, { project: true });
  handle('sendMessage', (projectPath, chatId, text) => {
    if (factory.busy(projectPath)) throw new Error('Wait for the active Factory station.');
    if (factory.current(projectPath) && store.getChat(projectPath, chatId)?.stepId === 'build') {
      throw new Error('Use Task contract to approve and start Build.');
    }
    return runner.send(projectPath, chatId, text);
  }, { project: true });
  handle('stopChat', (chatId) => runner.stop(chatId));

  // Steps
  handle('listSteps', (projectPath) => store.listSteps(projectPath), { project: true });
  handle('saveStep', (projectPath, step) => store.saveStep(projectPath, step), { project: true });
  handle('deleteStep', (projectPath, stepId) => { store.deleteStep(projectPath, stepId); return { ok: true }; }, { project: true });

  // Skills
  handle('listSkills', (projectPath, agent) =>
    skills.listSkills({ libraryDir: store.skillsDir, projectPath, agent: requireAgent(agent) }), { project: true });
  handle('setSkillEnabled', (projectPath, agent, skillId, enabled) =>
    skills.setSkillEnabled({ libraryDir: store.skillsDir, projectPath, agent: requireAgent(agent), id: skillId, enabled: Boolean(enabled) }),
  { project: true });
  handle('uploadSkills', async (projectPath, agent) => {
    requireAgent(agent);
    const result = await dialog.showOpenDialog(win, {
      title: 'Upload skills', buttonLabel: 'Upload',
      filters: [{ name: 'Markdown', extensions: ['md'] }],
      properties: ['openFile', 'multiSelections'],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return skills.importSkillFiles({ libraryDir: store.skillsDir, projectPath, agent, files: result.filePaths });
  }, { project: true });
  function library(projectPath, agent) {
    return { libraryDir: store.skillsDir, projectPath, agent: requireAgent(agent) };
  }
  handle('deleteSkill', (p, agent, id) => skills.deleteSkill({ ...library(p, agent), id }), scoped);
  handle('skillReviews', (p, agent) => skills.skillReviews(library(p, agent)), scoped);
  handle('reviewSkill', (p, agent, request) => skills.reviewSkill({ ...library(p, agent), request }), scoped);
  handle('lake', (p, action, payload) => memory.lake(p, action, payload), scoped);
  handle('handoffChat', (p, id, summary) => {
    if (factory.busy(p)) throw new Error('Wait for a safe handoff between stations.');
    return runner.handoff(p, id, summary);
  }, scoped);

  // Beads
  handle('beadsStatus', beads.status, { project: true });
  handle('initBeads', beads.init, { project: true });
  handle('listBeads', factory.list, scoped);
  handle('createBead', (p, fields) => {
    if (factory.current(p) && fields.status === 'completed') throw new Error('Complete Factory verification first.');
    return beads.create(p, fields);
  }, scoped);
  handle('updateBead', async (p, id, patch) => {
    if (patch.status === 'completed') await factory.assertReady(p, id);
    return beads.update(p, id, patch);
  }, scoped);
  handle('moveBead', async (p, id, from, to) => {
    if (to === 'ready') await factory.assertReady(p, id);
    if (factory.current(p) && from === 'review' && (await beads.findBead(p, id)).column === 'ready') from = 'ready';
    return beads.moveBead(p, id, from, to);
  }, scoped);
  handle('decideBuild', (projectPath, chatId, approved) => {
    if (approved && factory.current(projectPath)) throw new Error('Approve a Factory task contract first.');
    return board.decide(projectPath, chatId, approved);
  }, { project: true });

  handle('integrations', async (p) => {
    const hooks = {};
    for (const { id } of listAgents(env)) hooks[id] = rtk.status(p, id);
    const result = { hooks, rtk: await rtk.probe(env).catch(() => false) };
    if (result.rtk) result.savings = await rtk.savings(p, env).catch(() => null);
    try {
      return { ...result, ...memory.location(p), notes: memory.notes(p).map(({ name }) => name) };
    } catch (error) { return { ...result, memoryError: error.message, notes: [] }; }
  }, { project: true });
  handle('chooseVault', async (p, reset) => {
    if (reset === true) return store.setMemory(p, { vault: null });
    const result = await dialog.showOpenDialog(win, {
      title: 'Choose Obsidian vault', properties: ['openDirectory', 'createDirectory'],
    });
    if (!result.canceled && result.filePaths[0]) store.setMemory(p, { vault: fs.realpathSync(result.filePaths[0]) });
  }, { project: true });
  handle('openMemory', async (p) => {
    const error = await shell.openPath(memory.location(p, true).folder);
    if (error) throw new Error(error);
  }, { project: true });
  handle('saveMemory', (p, kind, text, chatId) =>
    memory.save(p, kind, text, chatId ? store.getChat(p, chatId) : null), { project: true });
  handle('autoMemory', (p, auto) => store.setMemory(p, { auto }), { project: true });
  handle('installHook', (p, agent) => rtk.install(p, requireAgent(agent), env), { project: true });
}

async function openFolderFromMenu() {
  try {
    const project = await chooseFolder();
    if (project) sendToRenderer('ide:menu', { action: 'project-opened', path: project.path });
  } catch (error) {
    dialog.showErrorBox('Could not open the folder', errorText(error));
  }
}

function buildMenu() {
  const template = [
    ...(mac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open Folder…', accelerator: 'CmdOrCtrl+O', click: openFolderFromMenu },
        { label: 'New Chat', accelerator: 'CmdOrCtrl+N', click: () => sendToRenderer('ide:menu', { action: 'new-chat' }) },
        { type: 'separator' },
        mac ? { role: 'close', label: 'Close Window' } : { role: 'quit', label: 'Quit' },
      ],
    },
    { role: 'editMenu', label: 'Edit' },
    {
      label: 'View',
      submenu: [
        { role: 'reload', label: 'Reload' },
        { role: 'toggleDevTools', label: 'Developer Tools' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Actual Size' },
        { role: 'zoomIn', label: 'Zoom In' },
        { role: 'zoomOut', label: 'Zoom Out' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Full Screen' },
      ],
    },
    { role: 'windowMenu', label: 'Window' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'AgentIde',
    icon: APP_ICON,
    backgroundColor: '#1e1e1e',
    ...(mac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 12 } } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  // Links open in the browser; the window itself never leaves the local renderer.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    if (url.startsWith('https://')) shell.openExternal(url);
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());
  win.on('closed', () => { win = null; });
  win.loadFile(rendererIndex);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    // Packaged builds get the icon from the bundle; in dev the dock would show Electron's.
    if (mac && !app.isPackaged) app.dock?.setIcon(nativeImage.createFromPath(APP_ICON));
    env = commandEnvironment(process.env, app.getPath('home'));
    store = createStore(app.getPath('userData'));
    beads = createBeads(env);
    memory = createMemory(store);
    factory = createFactory({
      store, beads, env, send: factorySend,
      confirm: async (message, detail) => (await dialog.showMessageBox(win, {
        type: 'warning', message, detail, buttons: ['Approve locally', 'Cancel'], defaultId: 1, cancelId: 1,
      })).response === 0,
      changed: chatId => sendToRenderer('ide:chat-event', { type: 'factory', chatId }),
    });
    runner = createRunner({
      store,
      env,
      emit: (event) => {
        if (event.type === 'done') completions.get(event.chatId)?.(event);
        sendToRenderer('ide:chat-event', event);
      },
      binaryFor: (agent) => findBinary(agentInfo(agent)?.binary || agent, env),
      systemPromptFor,
      recall: (project, chat, text) => {
        try { return memory.recall(project, chat, text); }
        catch (error) { console.warn('Project memory unavailable:', error.message); return ''; }
      },
      prepareTurn: async (project, chat, text) => {
        const finish = factory.current(project) ? null : await board.prepare(project, chat, text);
        return async () => {
          await finish?.();
          if (store.hasProject(project) && store.getChat(project, chat.id) &&
              store.getSettings().permissionMode !== 'plan') memory.capture(project, chat);
        };
      },
      permissionMode: p => factory.current(p) ? 'plan' : store.getSettings().permissionMode,
      agentOptions: (agent) => store.getSettings().agentOptions[agent],
    });
    board = createBoard({ store, runner, beads });
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
      callback(permission === 'clipboard-sanitized-write');
    });
    registerHandlers();
    buildMenu();
    createWindow();
    app.on('activate', () => {
      if (!win) createWindow();
    });
  });
  app.on('window-all-closed', () => {
    if (!mac) app.quit();
  });
  app.on('before-quit', () => runner?.stopAll());
}
