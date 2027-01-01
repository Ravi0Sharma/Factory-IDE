window.addEventListener('load', async () => {
  const finish = error => window.__TAURI__.core.invoke('smoke_result', { error });
  let step = 'start';
  setTimeout(() => finish(`Timed out at "${step}", page ${document.visibilityState}`), 42000);
  try {
    const api = window.agentIde;
    const check = (v, message) => { if (!v) throw new Error(message); };
    const call = async (method, ...args) => {
      const row = await api[method](...args);
      check(!row?.error, method + ' ' + row?.error);
      return row;
    };
    check(Object.keys(api).length === 59, 'Missing API methods');
    const [project] = await call('listProjects');
    const p = project.path;
    check(project.name === 'Demo åäö', 'Unexpected profile');
    for (let i = 0; i < 100 && document.querySelector('#title-project')?.textContent !== project.name; i++) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    check(document.querySelector('#title-project')?.textContent === project.name, 'Project did not render');
    check((await api.listChats(p + '/unregistered')).error, 'Unregistered folder accepted');
    check((await call('listAgents')).length === 3, 'Agents');
    check((await call('listSteps', p)).length === 4, 'Steps');
    const chat = await call('createChat', p, { stepId: 'plan' });
    await call('renameChat', p, chat.id, 'Nytt mål');
    check((await call('getChat', p, chat.id)).title === 'Nytt mål', 'Chat persistence');
    check((await call('getFactory', p)).config, 'Factory');
    check((await call('skillReviews', p, 'codex')).drafts.length === 0, 'Skill reviews');
    await call('saveMemory', p, 'Decision', 'Smoke test', chat.id);
    check((await call('lake', p, 'list')).items.length === 1, 'Memory');
    await call('deleteChat', p, chat.id);
    check((await call('listChats', p)).length === 0, 'Delete');
    check((await call('listReplies', p)).replies.length === 0, 'Replies without any chats');
    const waitFor = async (label, condition, tries = 120) => {
      step = label;
      for (let i = 0; i < tries; i++) {
        const node = condition();
        if (node) return node;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw new Error(label + ' ' + document.querySelector('#toast').innerText);
    };
    const shown = () => ['chat', 'board', 'page', 'settings'].filter(name => !document.querySelector(`#${name}-view`).hidden).join();
    const nav = name => document.querySelector(`[data-nav=${name}]`).click();
    const active = name => document.querySelector(`[data-nav=${name}]`).classList.contains('active');
    const page = () => document.querySelector('#page-view iframe')?.contentDocument;
    const text = label => waitFor(`Page text "${label}" in: ${(page()?.body?.innerText || '').slice(0, 300)}`, () => page()?.body?.innerText.includes(label), 300);
    const press = async label => (await waitFor('Page button ' + label, () =>
      [...page().querySelectorAll('button, [role=radio], a')].find(b => b.innerText.trim() === label && !b.disabled))).click();

    // Kept when a run asks for proof. Otherwise this does nothing.
    const picture = name => window.__TAURI__.core.invoke('smoke_picture', { name });
    check(shown() === 'page' && active('home'), 'A project should open on Home, not ' + shown());
    await text('No runs yet');
    await picture('home');
    nav('runs');
    await waitFor('Runs page', () => page().location.hash === '#/runs' && active('runs'));
    nav('dependencies');
    await waitFor('Dependencies page', () => page().location.hash === '#/dependencies' && active('dependencies'));
    if ((await call('integrations', p)).graph === 'none') await text('Graphify is not installed');
    else {
      (await waitFor('Folder in the graph', () => page().querySelector('[data-box=""]'), 300)).click();
      (await waitFor('File in the graph', () => page().querySelector('[data-box="base.py"]'))).click();
      await waitFor('File that uses it', () => page().querySelector('[data-box="base.py"][aria-current]') && page().querySelector('[data-box="user.py"]'));
    }
    nav('metrics');
    await waitFor('Metrics page', () => page().location.hash === '#/metrics' && active('metrics'));
    nav('factory');
    await waitFor('Eight stations', () => page().querySelectorAll('[data-interactive]').length === 8);
    await picture('factory');
    await press('Approve');
    await press('Try');
    await waitFor('Low risk', () => page().querySelector('[data-risk=low]'));
    check(!(await call('getFactory', p)).active, 'Trying the rules approved them');
    check(!(await call('listRuns', p)).runs.length, 'Runs without any work');

    nav('board');
    check(shown() === 'board' && active('board'), 'Board did not open');
    await waitFor('Seven stages', () => document.querySelectorAll('.board-column').length === 7);
    if ((await call('beadsStatus', p)).cli) {
      document.querySelector('#board-init').click();
      await waitFor('Tasks enabled', () => !document.querySelector('#add-task').disabled, 300);
      window.agentIdeHost.newTask();
      const form = await waitFor('New task form', () => document.querySelector('#task-dialog[open] form'));
      form.querySelector('input').value = 'Smoke task';
      form.requestSubmit();
      const card = await waitFor('Task card', () => document.querySelector('[data-column=intake] .task-card'), 300);
      const beadId = card.dataset.beadId;
      const linked = await call('createChat', p, { beadId, stepId: 'triage', title: 'Smoke run' });
      window.agentIdeHost.settingsChanged(); // the chat was made behind the window's back
      const { runs } = await call('listRuns', p);
      check(runs.length === 1 && runs[0].beadId === beadId && runs[0].chats[0].id === linked.id && !runs[0].managed, 'A chat on a task is not a run');
      nav('runs');
      await text('Smoke task');
      [...page().querySelectorAll('li button')].find(row => row.innerText.includes('Smoke task')).click();
      await waitFor('Run page', () => page().location.hash.startsWith('#/runs/bead-') && active('runs'));
      await press('Open chat');
      await waitFor('Run chat', () => shown() === 'chat' && document.querySelector('#chat-title').textContent === 'Smoke run');
      await waitFor('Run in the chat context', () => document.querySelector('#run-panel .run-state'));
    }
    nav('settings');
    check(shown() === 'settings', 'Settings did not open');
    for (const section of ['general', 'agents', 'skills', 'memory', 'tasks', 'shell']) {
      document.querySelector(`[data-section=${section}]`).click();
      check(!document.querySelector(`[data-settings=${section}]`).hidden, 'Settings section ' + section);
      if (section === 'skills') {
        const add = await waitFor('Starter skills', () => document.querySelector('[data-starter=ponytail] button'));
        check(document.querySelectorAll('[data-starter]').length === 10, 'Starter skills are missing');
        add.click();
        await waitFor('Starter skill to review', () => document.querySelectorAll('#skill-reviews [data-review]').length === 1);
        await waitFor('Starter skill marked as added', () => document.querySelector('[data-starter=ponytail] button').disabled);
        check(document.querySelector('#skill-reviews [data-scope=ponytail]').value === 'build', 'Ponytail is not set to Build');
      }
      if (section === 'shell') await waitFor('Code search', () => document.querySelector('#code-search').textContent);
    }
    document.querySelector('#ask').click();
    await waitFor('Ask AgentIde', () => shown() === 'chat' && document.querySelector('#title-project').textContent === 'Ask AgentIde' && document.querySelector('.welcome-steps').children.length === 3);
    check(!document.querySelector('#chat-section').hidden && !document.querySelector('#model-pill').offsetParent, 'Ask AgentIde shows project controls');
    const { path: ask } = await call('assistant');
    check((await api.initBeads(ask)).error, 'Ask AgentIde can change its folder');
    document.querySelector('.project-row').click();
    await waitFor('Back to the project', () => shown() === 'page' && document.querySelector('#title-project').textContent === project.name);
    document.querySelector('#new-chat').click();
    check(shown() === 'chat', 'New chat did not open');
    await waitFor('Chat context', () => document.querySelectorAll('#run-panel .context-section').length >= 3);
    window.agentIdeHost.askAbout('About this: ');
    check(document.querySelector('#composer-input').value === 'About this: ', 'Ask about did not fill the message box');
    await picture('chat');
    check(document.querySelector('#title-project')?.textContent === project.name, 'A page replaced the window');
    await finish(null);
  } catch (error) {
    await finish(String(error) + '\n' + error.stack);
  }
});
