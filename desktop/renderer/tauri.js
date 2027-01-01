'use strict';

(() => {
  const tauri = window.__TAURI__;
  if (!tauri || window.agentIde) return;
  const methods = [
    'skillReviews', 'reviewSkill', 'lake', 'handoffChat', 'saveAttachment',
    'getFactory', 'simulateFactory', 'saveFactory', 'activateFactory', 'factoryReport', 'factoryAction', 'factoryQueue', 'factoryStop', 'listRuns', 'suggestRoles', 'runProof', 'answerGuard',
    'chooseFolder', 'listProjects', 'removeProject', 'getSettings', 'saveSettings',
    'listAgents', 'integrations', 'chooseVault', 'openMemory', 'saveMemory', 'autoMemory', 'installHook',
    'listChats', 'createChat', 'getChat', 'renameChat', 'deleteChat', 'sendMessage', 'stopChat', 'listReplies', 'readReply',
    'assistant', 'decideTask',
    'listSteps', 'saveStep', 'deleteStep',
    'listSkills', 'setSkillEnabled', 'uploadSkills', 'starterSkills', 'buildGraph', 'codeGraph', 'deleteSkill',
    'beadsStatus', 'initBeads', 'listBeads', 'createBead', 'updateBead', 'moveBead', 'decideBuild',
  ];
  const api = {};
  for (const method of methods) {
    api[method] = (...args) => {
      while (args.length && args.at(-1) === undefined) args.pop();
      return tauri.core.invoke('ide', { method, args }).catch(error => ({ error: String(error) }));
    };
  }
  function subscribe(channel, callback) {
    if (typeof callback !== 'function') return () => {};
    const unlisten = tauri.event.listen(channel, event => callback(event.payload));
    return () => unlisten.then(remove => remove());
  }
  api.onChatEvent = callback => subscribe('ide:chat-event', callback);
  api.onMenu = callback => subscribe('ide:menu', callback);
  window.agentIde = Object.freeze(api);
  document.querySelectorAll('#titlebar, #titlebar > :not(button)').forEach(element => {
    element.setAttribute('data-tauri-drag-region', '');
  });
})();
