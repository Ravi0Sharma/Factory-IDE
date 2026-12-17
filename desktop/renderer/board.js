'use strict';

window.createProjectBoard = function ({ state, $, h, icon, ago, call, md, agentLabel, loadBeads, openChat, draftTask }) {
  const columns = [
    { id: 'intake', name: 'Intake', icon: 'intake', step: 'triage', action: 'Investigate' },
    { id: 'triage', name: 'Triage', icon: 'triage', step: 'triage', action: 'Triage with agent' },
    { id: 'working', name: 'In Progress', icon: 'working', step: 'build', action: 'Build with agent' },
    { id: 'review', name: 'Review', icon: 'review', step: 'review', action: 'Review changes' },
    { id: 'ready', name: 'Ready', icon: 'ready', step: '', action: 'Open task' },
  ];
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
    dialog.replaceChildren(h('header', {}, h('h2', { id: 'task-heading', text: title }), close), ...children);
    dialog.showModal();
  }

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
    const form = h('form', { class: 'task-form' }, title, body, h('div', { class: 'task-fields' }, type, priority),
      submit);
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

  function stageSelect(task) {
    const select = h('select', {
      class: 'stage-select', 'aria-label': 'Move ' + task.title, title: 'Move task',
      onchange: () => { dialog.close(); move(task, select.value); },
    }, columns.map((col) => h('option', { text: col.name, value: col.id })));
    select.value = task.column;
    return select;
  }

  function badges(task) {
    const labels = task.tags.filter((t) => !['agentide-review', 'agentide-intake'].includes(t));
    const pill = (text, kind) => h('span', { class: 'board-pill', dataset: { kind }, text, title: text });
    return h('div', { class: 'board-badges' }, pill(task.type, task.type),
      pill(task.priority + ' priority', task.priority), labels.map((t) => pill(t, 'tag')),
      task.blockedBy.length ? pill('Blocked by ' + task.blockedBy.join(', '), 'high') : null);
  }

  function details(task, chats) {
    const content = h('div', { class: 'task-body md' });
    if (task.body) content.append(md.renderMarkdown(task.body));
    else content.append(h('p', { class: 'muted', text: 'No description yet.' }));
    const steps = h('select', { class: 'text-input small', 'aria-label': 'Agent step' },
      h('option', { value: '', text: 'No step' }), state.steps.map((s) => h('option', { value: s.id, text: s.name })));
    const step = columns.find((col) => col.id === task.column).step;
    steps.value = state.steps.some((s) => s.id === step) ? step : '';
    showDialog(task.title,
      h('div', { class: 'task-row' }, icon('file'), h('span', { class: 'mono', text: task.id }), stageSelect(task)),
      badges(task), task.factory ? h('p', { text: task.factory }) : null, content,
      chats.length ? h('div', { class: 'task-chats' }, h('h3', { text: 'Linked chats' }), chats.map((chat) =>
        h('button', { class: 'chat-new', onclick: () => { dialog.close(); openChat(chat.id); } },
          icon('chat'), h('span', { text: chat.title }), h('small', { text: agentLabel(chat.agent) })))) : null,
      h('div', { class: 'task-row' }, steps, h('button', {
        class: 'primary', text: 'New agent chat', onclick: () => { dialog.close(); draftTask(task, steps.value); },
      })));
  }

  function card(task, col, chats) {
    const running = chats.find((c) => state.running.has(c.id));
    const requested = task.column === 'triage' && chats.find((c) => c.buildRequested);
    const linked = running || requested || (col.step ? chats.find((c) => c.stepId === col.step) : chats[0]);
    const show = () => details(task, chats);
    const hasStep = state.steps.some((s) => s.id === col.step);
    const action = running ? 'Working…' : requested ? 'Review request' : linked ? 'Open chat' : hasStep ? col.action : 'Open task';
    const node = h('article', { class: 'task-card', draggable: true, dataset: { beadId: task.id } },
      h('button', { class: 'task-main', onclick: show, title: task.title },
        h('span', { class: 'task-meta' }, h('span', { text: task.id }), h('time', { title: task.updatedAt, text: ago(task.updatedAt) })),
        h('span', { class: 'task-title' }, icon(col.icon), h('strong', { text: task.title })),
        badges(task), task.factory ? h('small', { text: task.factory, title: task.factory }) : null),
      h('div', { class: 'task-actions' },
        h('button', {
          class: 'task-action', title: linked ? agentLabel(linked.agent) + ' · ' + linked.title : action,
          onclick: () => linked ? openChat(linked.id) : hasStep ? draftTask(task, col.step) : show(),
        }, running ? h('span', { class: 'spinner' }) : icon(linked ? 'chat' : hasStep ? 'bot' : 'file'), h('span', { text: action })),
        h('label', { class: 'move-task' }, icon('chevron'), stageSelect(task))));
    node.ondragstart = (e) => {
      drag = task;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('application/x-agentide-task', task.id);
      node.classList.add('dragging');
    };
    node.ondragend = () => {
      drag = null;
      node.classList.remove('dragging');
      grid.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
    };
    return node;
  }

  function render() {
    if (!state.board || !state.project || drag) return;
    const search = query.value.trim().toLowerCase();
    const byTask = new Map();
    for (const chat of state.chats) {
      if (!chat.beadId) continue;
      if (!byTask.has(chat.beadId)) byTask.set(chat.beadId, []);
      byTask.get(chat.beadId).push(chat);
    }
    const tasks = state.beads.filter((b) => !b.archived && b.column &&
      (!search || [b.title, b.id, b.body, b.type, b.priority, ...b.tags].join(' ').toLowerCase().includes(search)));
    $('add-task').disabled = !state.beadsStatus?.initialized;
    const scroll = [...grid.children].map((node) => node.lastChild.scrollTop);
    grid.replaceChildren(...columns.map((col) => {
      const items = tasks.filter((b) => b.column === col.id);
      const list = h('div', { class: 'column-tasks' }, items.map((task) => card(task, col, byTask.get(task.id) || [])));
      if (!items.length && state.beadsStatus?.initialized) {
        if (col.id === 'intake' && !search) {
          list.append(h('button', { class: 'empty-add', onclick: createTask }, icon('plus'), 'Add task'));
        } else list.append(h('p', { class: 'column-empty', text: search ? 'No matches' : 'No tasks' }));
      }
      const node = h('section', { class: 'board-column', dataset: { column: col.id }, 'aria-label': col.name },
        h('h2', {}, icon(col.icon), col.name, h('span', { text: String(items.length) })), list);
      node.ondragover = (e) => {
        if (!drag || drag.column === col.id) return;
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
        if (task && e.dataTransfer.getData('application/x-agentide-task') === task.id) move(task, col.id);
      };
      return node;
    }));
    [...grid.children].forEach((node, i) => { node.lastChild.scrollTop = scroll[i] || 0; });
  }

  query.oninput = render;
  $('add-task').onclick = createTask;
  $('refresh-board').onclick = loadBeads;
  return { render, reset };
};
