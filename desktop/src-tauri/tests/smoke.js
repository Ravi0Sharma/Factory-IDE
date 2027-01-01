window.addEventListener('load', async () => {
  const finish = error => window.__TAURI__.core.invoke('smoke_result', { error });
  try {
    const api = window.agentIde;
    const check = (v, message) => { if (!v) throw new Error(message); };
    const call = async (method, ...args) => {
      const row = await api[method](...args);
      check(!row?.error, method + ' ' + row?.error);
      return row;
    };
    check(Object.keys(api).length === 48, 'Missing API methods');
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
    const waitFor = async (label, condition, tries = 120) => {
      for (let i = 0; i < tries; i++) {
        const node = condition();
        if (node) return node;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw new Error(label + ' ' + document.querySelector('#toast').innerText);
    };
    const clickText = async (selector, label) => {
      const button = await waitFor(label, () =>
        Array.from(document.querySelectorAll(selector)).find(b => b.textContent === label && !b.disabled));
      button.click();
    };
    document.querySelector('#board-factory').click();
    await clickText('.fx-body button', 'Edit graph');
    await waitFor('Eight stations', () => document.querySelectorAll('.fx-node').length === 8);
    await clickText('.fx-dialog button', 'Back to list');
    await clickText('.fx-body button', 'Simulate');
    await waitFor('Style risk', () => document.querySelector('.fx-risk[data-risk=low]'));
    check(!(await call('getFactory', p)).active, 'Simulation activated Factory');
    const klarna = await window.__TAURI__.core.invoke('overview', { method: 'runs.filter', args: { search: 'klarna' } });
    check(klarna.length === 1 && klarna[0].title === 'Add Klarna as a payment method', 'Factory overview run query');
    document.querySelector('#toggle-factory').click();
    const frame = await waitFor('Factory overview frame', () => document.querySelector('#factory-view iframe'));
    check(!document.querySelector('#factory-view').hidden && document.querySelector('#chat-view').hidden, 'Factory overview is not the workspace view');
    const frameText = () => frame.contentDocument?.body?.innerText || '';
    const overview = await waitFor('Factory overview data', () => {
      const text = frameText();
      return text.includes('Blueprint') && text.includes('AgentIde') && text;
    }, 600).catch(error => { throw new Error(error.message + ' | frame: ' + frameText().slice(0, 300)); });
    check(!/acme/i.test(overview), 'Factory overview still shows Acme');
    check(document.querySelector('#title-project')?.textContent === project.name, 'Factory overview replaced the window');
    document.querySelector('#toggle-factory').click();
    check(document.querySelector('#factory-view').hidden && !document.querySelector('#chat-view').hidden, 'Factory overview did not close');
    await finish(null);
  } catch (error) {
    await finish(String(error) + '\n' + error.stack);
  }
});
