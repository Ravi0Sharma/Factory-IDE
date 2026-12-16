'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const METHODS = [
  'skillReviews', 'reviewSkill', 'lake', 'handoffChat',
  'getFactory', 'simulateFactory', 'saveFactory', 'activateFactory', 'factoryReport', 'factoryAction', 'factoryQueue', 'factoryStop',
  'chooseFolder', 'listProjects', 'removeProject', 'getSettings', 'saveSettings',
  'listAgents', 'integrations', 'chooseVault', 'openMemory', 'saveMemory', 'autoMemory', 'installHook',
  'listChats', 'createChat', 'getChat', 'renameChat', 'deleteChat', 'sendMessage', 'stopChat',
  'listSteps', 'saveStep', 'deleteStep',
  'listSkills', 'setSkillEnabled', 'uploadSkills', 'deleteSkill',
  'beadsStatus', 'initBeads', 'listBeads', 'createBead', 'updateBead', 'moveBead', 'decideBuild',
];

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {};
for (const method of METHODS) api[method] = (...args) => ipcRenderer.invoke('ide:' + method, ...args);
api.onChatEvent = (callback) => subscribe('ide:chat-event', callback);
// Menu commands: { action: 'project-opened', path } | { action: 'new-chat' }.
api.onMenu = (callback) => subscribe('ide:menu', callback);

contextBridge.exposeInMainWorld('agentIde', api);
