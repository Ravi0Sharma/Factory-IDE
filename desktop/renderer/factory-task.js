'use strict';

window.createFactoryTask = ({ state, h, $, call, refreshOpenChat, openChat, loadBeads, loadChats }) => {
  const bar = $('factory-task');
  const dialog = $('factory-dialog');
  const button = (text, onclick, primary = false) => h('button', { type: 'button', text, onclick, class: (primary ? 'primary' : 'ghost') + ' small' });
  const note = text => h('p', { class: 'panel-note', text });
  const field = (label, input) => h('label', {}, label, input);
  const area = (value, rows = 2) => h('textarea', { class: 'text-input', required: true, rows, text: value });
  const lines = input => input.value.split(/[,\n]/).map(s => s.trim()).filter(Boolean);
  const roleName = id => ({ security: 'Security', tests: 'Tests' })[id] || 'Reviewer';
  let generation = 0;
  function show(title, ...nodes) {
    dialog.replaceChildren(h('header', {}, h('strong', { text: title }), button('Close', () => dialog.close())), ...nodes);
    dialog.showModal();
  }
  async function action(p, id, type, data) {
    dialog.close();
    await call('factoryAction', p, id, type, data);
    if (p === state.project) {
      await Promise.all([loadBeads(), loadChats()]);
      if (id === state.chatId) await refreshOpenChat();
    }
  }
  function edit(info, p, id) {
    // A suggested guard comes with a contract to start from.
    const current = info.run?.contract || state.chat?.contract;
    const beadId = state.chat?.beadId || state.draft.beadId;
    const bead = state.beads.find(item => item.id === beadId);
    const goal = area(current?.goal || $('composer-input').value || state.chat?.messages.find(m => m.role === 'user')?.text ||
      [bead?.title, bead?.body].filter(Boolean).join('\n'), 3);
    const scope = area(current?.scope.join('\n') || '', 2);
    scope.placeholder = 'renderer/**, test/**';
    const protectedPaths = area(current?.protected.join('\n') || '', 1);
    protectedPaths.required = false;
    const evidence = area(current?.done_when.map(c => c.check ? '@' + c.check : c).join('\n') || '@unit');
    const roles = [['security', 'Security'], ['tests', 'Tests']].map(([role, name]) => {
      const box = h('input', { type: 'checkbox' });
      box.checked = !!current?.roles?.includes(role);
      return { role, name, box };
    });
    const hint = note('');
    const suggest = async () => {
      const found = await call('suggestRoles', p, lines(scope));
      const open = (found || []).filter(s => !roles.find(r => r.role === s.id)?.box.checked);
      hint.textContent = open.length
        ? open.map(s => 'Suggested: ' + roles.find(r => r.role === s.id)?.name + '. ' + s.why).join(' ')
        : 'The reviewer comes in by the project rules. More roles can be suggested once Build is done.';
    };
    scope.onchange = suggest;
    for (const { box } of roles) box.onchange = suggest;
    const budget = current?.budget || {};
    const number = (value, min) => h('input', { class: 'text-input', type: 'number', min, value, required: true });
    const minutes = number(budget.max_minutes ?? info.defaults.maxMinutes, 1);
    const tokens = number(budget.max_tokens ?? info.defaults.maxTokens, 1);
    const retries = number(budget.max_retries ?? 3, 0);
    const pick = (options, value) => {
      const select = h('select', { class: 'text-input' }, ...options.map(([v, text]) => h('option', { value: v, text })));
      select.value = value;
      return select;
    };
    const measure = current?.measure;
    const measured = pick([['', 'Nothing'], ...(info.checks || []).map(id => [id, id])], measure?.check || '');
    const direction = pick([['atMost', 'At most'], ['atLeast', 'At least']], measure?.goal || 'atMost');
    const target = h('input', { class: 'text-input', type: 'number', step: 'any', value: measure?.value ?? '' });
    const toggle = () => { direction.disabled = target.disabled = !measured.value; target.required = !!measured.value; };
    measured.onchange = toggle;
    toggle();
    const submit = h('button', { type: 'submit', class: 'primary', text: info.mode === 'Factory' ? 'Approve & start' :
      info.mode === 'Autonomous' ? 'Approve for queue' : 'Approve contract' });
    const form = h('form', {}, field('Goal', goal), field('Allowed paths', scope), field('Protected paths', protectedPaths),
      field('Acceptance criteria · one per line', evidence),
      note('Use @checkName for automated evidence. Other criteria need your sign-off. Project limits still apply.'),
      h('fieldset', { class: 'task-roles' }, h('legend', { text: 'Also look at the change' }), ...roles.map(r => h('label', {}, r.box, r.name))), hint,
      h('div', { class: 'task-fields' }, field('Working minutes', minutes), field('Tokens', tokens), field('Repairs', retries)),
      h('div', { class: 'task-fields' }, field('Measure with', measured), field('Should be', direction), field('Value', target)),
      note('The check prints a line such as "agentide-measure 0.8". It runs before and after Build.'),
      note('The run works in its own copy of the project. Nothing changes in the project before you say yes.'),
      submit);
    form.onsubmit = async e => {
      e.preventDefault();
      if (submit.disabled || state.project !== p || state.chatId !== id) return;
      submit.disabled = true;
      if (!id) {
        const chat = await call('createChat', p, { ...state.draft, agent: state.draft.agent || state.settings.defaultAgent, title: goal.value.slice(0, 60) });
        if (!chat || state.project !== p) { submit.disabled = false; return; }
        id = chat.id;
        await openChat(id);
      }
      await action(p, id, 'contract', { goal: goal.value, scope: lines(scope), protected: lines(protectedPaths),
        done_when: evidence.value.split('\n').map(s => s.trim()).filter(Boolean).map(s => s.startsWith('@') ? { check: s.slice(1) } : s),
        ...(measured.value ? { measure: { check: measured.value, goal: direction.value, value: target.valueAsNumber } } : {}),
        roles: roles.filter(r => r.box.checked).map(r => r.role),
        budget: { max_minutes: minutes.valueAsNumber, max_tokens: tokens.valueAsNumber, max_retries: retries.valueAsNumber } });
    };
    show('Run contract', form);
    suggest();
  }

  function report(info, p, id) {
    const { run, decision, edits } = info;
    const { assessment } = run;
    const entries = [note(run.contract.goal), note(decision.reason), note('Allowed · ' + run.contract.scope.join(', ')),
      note('Protected · ' + (run.contract.protected.join(', ') || 'Project rules')),
      note('Criteria · ' + run.contract.done_when.map(c => c.check || c).join(' · ')),
      info.landed ? note(info.landed.commit ? 'Committed on ' + info.landed.branch + ' · ' + info.landed.commit.slice(0, 7) : info.landed.note) : null,
      info.putBack?.length ? note('Put back, outside the contract · ' + info.putBack.join(', ')) : null,
      note('Repairs ' + run.attempts + '/' + run.limits.attempts + ' · Tokens (estimated if unavailable) ' + run.tokens + '/' +
        run.limits.tokens + ' · Worked ' + Math.round((run.activeMs || 0) / 60000) + '/' + run.limits.minutes + ' min · Started ' + new Date(run.startedAt).toLocaleString()),
      note('Changed · ' + run.changes.join(', ')),
      ...(assessment?.reasons || []).map(note),
      run.graph ? h('details', {}, h('summary', { text: 'Code graph · ' + run.graph.scanned + ' files' + (run.graph.partial ? ' · partial' : '') }),
        note('Direct imports only. Required checks are unchanged.'),
        note('Related tests · ' + (run.graph.tests.join(', ') || 'No direct matches')),
        ...run.graph.edges.map(edge => note(edge.from + ' → ' + edge.to))) : null,
      ...(run.review?.roles || []).map(r => h('details', {}, h('summary', { text: roleName(r.id) + ' · ' + (r.ok ? 'approved' : 'wants changes') }), h('pre', { text: r.feedback }))),
      ...run.results.map(r => h('details', {}, h('summary', { text: r.id + ' · ' + r.status + ' · ' + r.durationMs + ' ms' }),
        h('pre', { text: [r.command.join(' '), 'Exit ' + r.exitCode, r.summary, r.logPath].join('\n') }))),
      ...(edits || []).map(change => h('details', {}, h('summary', { text: change.file }),
        h('strong', { text: 'Before' }), h('pre', { text: change.original ?? '(new file)' }),
        h('strong', { text: 'After' }), h('pre', { text: change.value }))),
      h('details', {}, h('summary', { text: 'Run history' }), h('pre', { text: JSON.stringify(run.history, null, 2) }))];
    if (decision.next === 'human' && !info.busy) entries.push(button('Approve this change and its criteria',
      () => action(p, id, 'human', { version: run.version }), true));
    if (decision.next === 'land' && !info.busy) entries.push(button('Put it in the project', () => action(p, id, 'land', { version: run.version }), true));
    show('Run report · ' + (assessment?.risk || run.station), ...entries.filter(Boolean));
  }
  async function openContract() {
    const p = state.project, id = state.chatId;
    const info = await call('factoryReport', p, id);
    if (info && p === state.project && id === state.chatId) edit(info, p, id);
  }
  async function refresh() {
    const seq = ++generation;
    const p = state.project, id = state.chatId;
    if (!p || p === state.assistant) { bar.hidden = true; return; }
    const info = await call('factoryReport', p, id);
    if (generation !== seq || state.project !== p || state.chatId !== id) return;
    bar.hidden = !info;
    if (!info) return;
    const { run, pending, decision, next } = info;
    const status = !run && !pending ? (state.chat?.contract ? 'Contract to approve' : 'No contract yet') : ['Run', pending || (decision?.ready ? 'Ready' : run?.assessment?.risk ? run.assessment.risk + ' risk' : next)].filter(Boolean).join(' · ');
    const nodes = [h('span', { text: status, title: decision?.reason || status })];
    if (info.chatId && info.chatId !== id) nodes.push(button('Open task chat', () => openChat(info.chatId)));
    else {
      if (!info.busy) nodes.push(button('Contract', () => edit(info, p, id)));
      if (run) nodes.push(button(['human', 'land'].includes(decision.next) ? 'Review & decide' : 'Report', () => report(info, p, id)));
      if (info.running) nodes.push(button('Stop run', () => call('factoryStop', p, id)));
      else if (!info.busy && !info.queued && ['plan', 'build', 'risk', 'verify', 'review'].includes(next) && !pending && decision?.next) {
        nodes.push(button('Continue · ' + next, () => action(p, id, next), true));
      }
    }
    if (info.mode === 'Autonomous') nodes.push(button(info.queue ? 'Pause queue' : 'Start queue', async () => {
      await call('factoryQueue', p, !info.queue);
      await loadChats();
      refresh();
    }));
    bar.replaceChildren(...nodes);
  }
  return { refresh, openContract, reset() { dialog.close(); bar.hidden = true; generation++; } };
};
