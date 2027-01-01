'use strict';

// Names shared by the Board and the panel. The pages in ../factory-overview use the same words (src/lib/stations.ts).
window.AgentIdeRuns = {
  stage: { triage: 'Triage', plan: 'Plan', build: 'Build', risk: 'Blast radius', verify: 'Verify', review: 'Review', human: 'Human decision', ready: 'Ready' },
  state: { running: 'Running', needs_you: 'Needs you', paused: 'Paused', queued: 'Queued', ready: 'Ready', open: 'Open' },
};

// The right panel: everything around the open chat or the draft of a new one.
window.renderRunPanel = (root, { state, h, run, task, skills, openChat, openRun, openTask, pickTask, openSkills, openContract }) => {
  const { stage, state: stateName } = window.AgentIdeRuns;
  const button = (text, onclick) => h('button', { type: 'button', class: 'ghost small', text, onclick });
  const note = text => h('p', { class: 'panel-note', text });
  const section = (title, ...children) => h('section', { class: 'context-section', 'aria-label': title }, h('h3', { text: title }), ...children);
  const draft = !state.chat;

  const others = (run?.chats || []).filter(c => c.id !== state.chatId);
  const nodes = [
    run
      ? section('Run',
        h('p', { class: 'run-line' }, h('span', { class: 'run-state', dataset: { state: run.state }, text: stateName[run.state] }), h('span', { text: stage[run.stage] })),
        run.reason ? note(run.reason) : null,
        button('Open run', () => openRun(run.id)))
      : section('Run',
        note(draft ? 'A chat becomes a run when you link a task or approve a contract.' : 'This is a plain chat. Approve a contract to make it a run.'),
        !draft && state.runs.active ? button('Write contract', openContract) : null),
    section('Task',
      task
        ? h('button', { type: 'button', class: 'context-row', onclick: () => openTask(task.id), title: task.title },
          h('strong', { text: task.title }), h('small', { class: 'mono', text: task.id }))
        : note(draft ? 'No task linked.' : 'This chat has no task. Tasks are linked when a chat starts.'),
      draft ? button(task ? 'Change task' : 'Link task', pickTask) : null),
    others.length ? section('Other chats in this run', ...others.map(chat =>
      h('button', { type: 'button', class: 'context-row', onclick: () => openChat(chat.id), title: chat.title },
        h('strong', { text: chat.title || 'New chat' }), chat.running ? h('small', { text: 'Running' }) : null))) : null,
    section('Skills',
      skills.length ? h('ul', { class: 'context-skills' }, skills.map(skill => h('li', { text: skill.name || skill.id }))) : note('No active skills.'),
      button('Manage skills', openSkills)),
  ];
  root.replaceChildren(...nodes.filter(Boolean));
};
