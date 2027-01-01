'use strict';

window.renderSkillReviews = async (root, { state, agent, call, loadSkills }) => {
  const { project } = state;
  const panel = document.createElement('div');
  root.replaceChildren(panel);
  if (!project || !agent) return;
  const data = await call('skillReviews', project, agent);
  if (!data || !root.contains(panel)) return;
  function element(tag, text = '', cls = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = cls;
    return node;
  }
  const note = text => element('p', text, 'panel-note');
  function button(label, item, action, options) {
    const btn = element('button', label, 'ghost small');
    btn.type = 'button';
    btn.onclick = async () => {
      if (!root.contains(panel)) return;
      btn.disabled = true;
      const result = await call('reviewSkill', project, agent, {
        action, id: item.id, hash: item.hash, ...options?.(),
      });
      if (result && project === state.project) await loadSkills();
      btn.disabled = false;
    };
    return btn;
  }
  for (const draft of data.drafts) {
    const box = element('details', '', 'review-box');
    box.dataset.review = draft.id;
    box.open = data.drafts.length === 1;
    box.append(element('summary', 'Inactive · ' + draft.name), note(draft.source),
      note([draft.version || 'No version', draft.license || 'License unknown', draft.hash.slice(0, 12)].join(' · ')));
    if (draft.conflict) box.append(note('Name conflict. Approval replaces this agent’s active selection.'));
    box.append(note('Local Markdown scan · external tools and linked files are not included.'),
      ...draft.findings.map(note), element('pre', draft.text));
    if (draft.diff) box.append(element('pre', draft.diff));
    const select = element('select', '', 'text-input small');
    select.dataset.scope = draft.id;
    const steps = new Set(['chat', 'configure', 'plan', 'build', 'review', ...state.steps.map(s => s.id), 'project']);
    for (const step of steps) select.add(new Option(step === 'project' ? 'Whole project' : step, step));
    select.value = draft.station || ({ 'blast-radius': 'review', 'create-verification-skill': 'configure', tdd: 'build' })[draft.id] ||
      state.chat?.stepId || state.draft.stepId || 'chat';
    const line = element('input', '', 'text-input small');
    line.placeholder = 'Optional Factory line';
    line.value = draft.line || '';
    const consent = element('input');
    consent.type = 'checkbox';
    consent.dataset.consent = draft.id;
    const label = element('label', ' I reviewed this version for ' + agent, 'panel-note');
    label.prepend(consent);
    const approve = button('Approve', draft, 'approve', () => ({
      previous: draft.previous, station: select.value, line: line.disabled ? '' : line.value.trim(), consent: consent.checked,
    }));
    approve.dataset.approve = draft.id;
    approve.disabled = true;
    consent.onchange = () => { approve.disabled = !consent.checked; };
    select.onchange = line.oninput = () => {
      consent.checked = false;
      approve.disabled = true;
      line.disabled = select.value === 'project';
    };
    select.onchange();
    box.append(note('Scope · ' + agent), select, line, label, approve, button('Discard draft', draft, 'discard'));
    panel.append(box);
  }
  for (const item of data.approvals) {
    const box = element('details', '', 'review-box');
    box.append(element('summary', item.name + ' · ' + item.station), note([item.line, item.version, item.hash.slice(0, 12)].filter(Boolean).join(' · ')),
      button('Review scope', item, 'edit'));
    if (item.versions) box.append(button('Review previous version', item, 'restore'));
    box.append(button('Revoke', item, 'remove'));
    panel.append(box);
  }
};
