'use strict';

// The Board shows the same runs as the Runs page, grouped by the factory's stages, plus tasks nobody has started.
window.createProjectBoard = function ({ state, $, h, icon, ago, call, md, agentLabel, loadBeads, openChat, openRun, draftTask, linkTask }) {
  // `drop` is the task column a card can be moved to by hand. Plan and Verify are only reached through a run.
  const columns = [
    { id: 'intake', name: 'Intake', icon: 'intake', step: 'triage', action: 'Investigate', drop: 'intake' },
    { id: 'triage', name: 'Triage', icon: 'triage', step: 'triage', action: 'Triage with agent', drop: 'triage' },
    { id: 'plan', name: 'Plan', icon: 'plan', step: 'plan', action: 'Plan with agent' },
    { id: 'build', name: 'Build', icon: 'working', step: 'build', action: 'Build with agent', drop: 'working' },
    { id: 'verify', name: 'Verify', icon: 'shield', step: '', action: 'Open task' },
    { id: 'review', name: 'Review', icon: 'review', step: 'review', action: 'Review changes', drop: 'review' },
    { id: 'ready', name: 'Ready', icon: 'ready', step: '', action: 'Open task', drop: 'ready' },
  ];
  const ofStage = { risk: 'verify', human: 'review' };
  const ofTask = { working: 'build' };
  // Statuses that keep a task off the Board, and the ones that bring it back.
  const OFF = { blocked: 'Blocked', deferred: 'Deferred', scrapped: 'Scrapped' };
  const BACK = { draft: 'Intake', todo: 'Triage', 'in-progress': 'Build', completed: 'Ready' };
  const names = window.AgentIdeRuns;
  const dialog = $('task-dialog');
  const query = $('board-query');
  const grid = $('board-columns');
  let drag = null;

  function reset() {
    dialog.close();
    query.value = '';
    grid.scrollLeft = 0;
    drag = null;
  }

  function showDialog(title, ...children) {
    const close = h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('x'));
    dialog.replaceChildren(h('header', {}, h('h2', { id: 'task-heading', text: title }), close), ...children.filter(Boolean));
    if (!dialog.open) dialog.showModal();
  }

  const runOf = (id) => state.runs.runs.find((run) => run.beadId === id);
  const chatsOf = (id) => state.chats.filter((chat) => chat.beadId === id);
  const onBoard = (task) => !task.archived && !!task.column;
  const columnOf = (task, run) => run?.managed ? ofStage[run.stage] || run.stage : ofTask[task?.column] || task?.column;

  function createTask() {
    const project = state.project;
    const title = h('input', { class: 'text-input', required: true, maxlength: 200, placeholder: 'Task title', 'aria-label': 'Task title' });
    const body = h('textarea', { class: 'text-input', rows: 5, placeholder: 'Description and acceptance criteria', 'aria-label': 'Description' });
    function field(name, options, value) {
      const input = h('select', { class: 'text-input' }, options.map((v) => h('option', { text: v, value: v })));
      input.value = value;
      return h('label', {}, name, input);
    }
    const type = field('Type', ['task', 'bug', 'feature', 'epic', 'chore'], 'task');
    const priority = field('Priority', ['critical', 'high', 'normal', 'low', 'deferred'], 'normal');
    const submit = h('button', { class: 'primary', type: 'submit', text: 'Add to Intake' });
    const form = h('form', { class: 'task-form' }, title, body, h('div', { class: 'task-fields' }, type, priority), submit);
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (project !== state.project || submit.disabled) return;
      submit.disabled = true;
      const task = await call('createBead', project, {
        title: title.value, body: body.value, type: type.querySelector('select').value,
        priority: priority.querySelector('select').value, status: 'draft',
      });
      submit.disabled = false;
      if (!task || project !== state.project) return;
      if (dialog.contains(form)) dialog.close();
      query.value = '';
      grid.scrollLeft = 0;
      await loadBeads();
    };
    showDialog('New task', form);
    title.focus();
  }

  async function move(task, to) {
    if (task.column === to) return;
    const project = state.project;
    await call('moveBead', project, task.id, task.column, to);
    if (state.project === project) await loadBeads();
  }

  async function setStatus(task, status) {
    const project = state.project;
    await call('updateBead', project, task.id, { status });
    if (state.project === project) await loadBeads();
  }

  function stageSelect(task) {
    const options = onBoard(task) ? columns.filter((col) => col.drop).map((col) => [col.drop, col.name]) : Object.entries(BACK);
    const group = (label, rows) => h('optgroup', { label }, rows.map(([value, text]) => h('option', { value, text })));
    const select = h('select', {
      class: 'stage-select', 'aria-label': 'Move ' + task.title, title: 'Move task',
      onchange: () => {
        dialog.close();
        if (onBoard(task) && !OFF[select.value]) move(task, select.value);
        else setStatus(task, select.value);
      },
    }, group('Board', options), group('Off the board', Object.entries(OFF)));
    select.value = onBoard(task) ? task.column : task.status;
    return select;
  }

  const pill = (text, kind) => h('span', { class: 'board-pill', dataset: { kind }, text, title: text });
  function badges(task) {
    const labels = task.tags.filter((t) => !t.startsWith('agentide-'));
    return h('div', { class: 'board-badges' }, pill(task.type, task.type),
      task.priority && task.priority !== 'normal' ? pill(task.priority + ' priority', task.priority) : null, labels.map((t) => pill(t, 'tag')),
      task.blockedBy.length ? pill('Blocked by ' + task.blockedBy.join(', '), 'high') : null);
  }

  // Plain chats on a task say nothing the column does not; a factory run shows where it stands.
  function runLine(run) {
    if (!run || (run.state === 'open' && !run.reason) || (run.state === 'ready' && !run.reason)) return null;
    return h('p', { class: 'run-line' },
      h('span', { class: 'run-state', dataset: { state: run.state }, text: names.state[run.state] }),
      h('span', { text: [run.managed && ofStage[run.stage] ? names.stage[run.stage] : '', run.reason].filter(Boolean).join(' · '), title: run.reason || null }));
  }

  function openTask(id) {
    const task = state.beads.find((item) => item.id === id);
    if (!task) return;
    const run = runOf(id);
    const chats = chatsOf(id);
    const content = h('div', { class: 'task-body md' });
    if (task.body) content.append(md.renderMarkdown(task.body));
    else content.append(h('p', { class: 'muted', text: 'No description yet.' }));
    const steps = h('select', { class: 'text-input small', 'aria-label': 'Agent step' },
      h('option', { value: '', text: 'No step' }), state.steps.map((s) => h('option', { value: s.id, text: s.name })));
    const step = columns.find((col) => col.id === columnOf(task, run))?.step;
    steps.value = state.steps.some((s) => s.id === step) ? step : '';
    showDialog(task.title,
      h('div', { class: 'task-row' }, h('span', { class: 'mono', text: task.id }), run?.managed
        ? h('span', { class: 'muted small', text: 'Moved by its run' }) : stageSelect(task)),
      badges(task), runLine(run), content,
      chats.length ? h('div', { class: 'task-chats' }, h('h3', { text: 'Chats' }), chats.map((chat) =>
        h('button', { class: 'chat-new', onclick: () => { dialog.close(); openChat(chat.id); } },
          icon('chat'), h('span', { text: chat.title }), h('small', { text: agentLabel(chat.agent) })))) : null,
      h('div', { class: 'task-row' },
        run ? h('button', { class: 'ghost', text: 'Open run', onclick: () => { dialog.close(); openRun(run.id); } }) : null,
        steps, h('button', { class: 'primary', text: 'New chat', onclick: () => { dialog.close(); draftTask(task, steps.value); } })));
  }

  // Lists tasks with a search field; used to link one to a new chat and to find tasks that left the Board.
  function listTasks(title, tasks, pick, empty) {
    const search = h('input', { class: 'text-input', type: 'search', placeholder: 'Search tasks', 'aria-label': 'Search tasks', oninput: fill });
    const list = h('div', { class: 'task-list' });
    function fill() {
      const q = search.value.trim().toLowerCase();
      const found = tasks.filter((t) => !q || `${t.title} ${t.id}`.toLowerCase().includes(q));
      list.replaceChildren(...found.map((task) => h('button', { type: 'button', class: 'context-row', dataset: { beadId: task.id }, onclick: () => pick(task) },
        h('strong', { text: task.title }), h('small', { text: `${OFF[task.status] || BACK[task.status] || task.status}${task.archived ? ' · Archived' : ''} · ${task.id}` }))));
      if (!found.length) list.append(h('p', { class: 'panel-empty', text: tasks.length ? 'No matches' : empty }));
    }
    fill();
    showDialog(title, search, list);
    search.focus();
  }

  const pickTask = () => listTasks('Link a task', state.beads.filter((t) => onBoard(t) && t.column !== 'ready'),
    (task) => { dialog.close(); linkTask(task); },
    state.beadsStatus?.initialized ? 'No open tasks. Add one on the Board.' : 'Tasks are not set up in this project. Open the Board to enable them.');
  const offBoard = () => state.beads.filter((t) => !onBoard(t) && !runOf(t.id)?.managed);

  function card({ task, run }, col) {
    const chats = task ? chatsOf(task.id) : run.chats;
    const running = chats.find((c) => state.running.has(c.id));
    const requested = task?.column === 'triage' && chats.find((c) => c.buildRequested);
    const linked = running || requested || (run?.managed && chats.find((c) => c.id === run.chatId)) ||
      (task && col.step ? chats.find((c) => c.stepId === col.step) : chats[0]);
    const hasStep = !!task && state.steps.some((s) => s.id === col.step);
    const show = () => task ? openTask(task.id) : openRun(run.id);
    const action = running ? 'Working…' : requested ? 'Review request' : linked ? 'Open chat' : hasStep ? col.action : 'Open task';
    const movable = !!task && !run?.managed;
    const updated = task?.updatedAt || run.updatedAt;
    const node = h('article', { class: 'task-card', draggable: movable, dataset: task ? { beadId: task.id } : { runId: run.id } },
      h('button', { class: 'task-main', onclick: show, title: task?.title || run.title },
        h('span', { class: 'task-meta' }, h('span', { text: task ? task.id : 'Chat' }), h('time', { text: ago(updated) })),
        h('span', { class: 'task-title' }, icon(col.icon), h('strong', { text: task?.title || run.title })),
        runLine(run), task ? badges(task) : null),
      h('div', { class: 'task-actions' },
        h('button', {
          class: 'task-action', title: linked ? agentLabel(linked.agent) + ' · ' + linked.title : action,
          onclick: () => linked ? openChat(linked.id) : hasStep ? draftTask(task, col.step) : show(),
        }, running ? h('span', { class: 'spinner' }) : icon(linked ? 'chat' : hasStep ? 'bot' : 'file'), h('span', { text: action })),
        movable ? h('label', { class: 'move-task' }, icon('chevron'), stageSelect(task)) : null));
    if (!movable) return node;
    node.ondragstart = (e) => {
      drag = task;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('application/x-agentide-task', task.id);
      node.classList.add('dragging');
      grid.classList.add('moving');
    };
    node.ondragend = () => {
      drag = null;
      node.classList.remove('dragging');
      grid.classList.remove('moving');
      grid.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
      render();
    };
    return node;
  }

  function cards(search) {
    const rows = state.beads.map((task) => ({ task, run: runOf(task.id) })).filter(({ task, run }) => run?.managed || onBoard(task));
    for (const run of state.runs.runs) if (run.managed && !run.beadId) rows.push({ run });
    return rows.filter(({ task, run }) => !search ||
      [task?.title, task?.id, task?.body, task?.type, task?.priority, ...(task?.tags || []), run?.title, run?.goal, run && names.state[run.state]]
        .join(' ').toLowerCase().includes(search));
  }

  function render() {
    if (state.view !== 'board' || !state.project || drag) return;
    const search = query.value.trim().toLowerCase();
    const rows = cards(search);
    const off = offBoard().length;
    $('off-board').hidden = !off;
    $('off-board').textContent = `Off the board · ${off}`;
    $('add-task').disabled = !state.beadsStatus?.initialized;
    const scroll = [...grid.children].map((node) => node.lastChild.scrollTop);
    grid.replaceChildren(...columns.map((col) => {
      const items = rows.filter(({ task, run }) => columnOf(task, run) === col.id);
      const list = h('div', { class: 'column-tasks' }, items.map((item) => card(item, col)));
      if (!items.length && state.beadsStatus?.initialized) {
        if (col.id === 'intake' && !search) {
          list.append(h('button', { class: 'empty-add', onclick: createTask }, icon('plus'), 'Add task'));
        } else list.append(h('p', { class: 'column-empty', text: search ? 'No matches' : 'No tasks' }));
      }
      const node = h('section', { class: 'board-column', dataset: { column: col.id, drop: col.drop ? 'yes' : 'no' }, 'aria-label': col.name },
        h('h2', {}, icon(col.icon), col.name, h('span', { text: String(items.length) })), list);
      if (!col.drop) return node;
      node.ondragover = (e) => {
        if (!drag || drag.column === col.drop) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        node.classList.add('drop-target');
      };
      node.ondragleave = (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove('drop-target'); };
      node.ondrop = (e) => {
        e.preventDefault();
        node.classList.remove('drop-target');
        const task = drag;
        drag = null;
        if (task && e.dataTransfer.getData('application/x-agentide-task') === task.id) move(task, col.drop);
      };
      return node;
    }));
    [...grid.children].forEach((node, i) => { node.lastChild.scrollTop = scroll[i] || 0; });
  }

  query.oninput = render;
  $('add-task').onclick = createTask;
  $('refresh-board').onclick = loadBeads;
  $('off-board').onclick = () => listTasks('Off the board', offBoard(), (task) => openTask(task.id), 'No tasks');
  return { render, reset, createTask, openTask, pickTask };
};
