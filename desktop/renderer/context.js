'use strict';

window.renderContextMeter = (root, { state, call, refreshOpenChat }) => {
  const { chat, project } = state;
  const c = chat?.context;
  root.hidden = !c;
  root.replaceChildren();
  if (!c) return;
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  const used = c.kind && c.kind !== 'unknown' ? c.kind + ' ' + c.percent.toFixed(1) + '%' : 'Unknown';
  summary.textContent = 'Context · ' + used + ' · Session ' + c.session +
    (c.manual || c.reason ? ' · Handoff on next turn' : c.prepare ? ' · Preparing handoff' : '');
  details.append(summary);
  const note = text => {
    const p = document.createElement('p');
    p.className = 'panel-note';
    p.textContent = text;
    details.append(p);
  };
  note('Prepare at 40% · Switch before 50%. CLI usage may only be available between turns. Unknown usage triggers handoff at a milestone.');
  if (c.reason || c.lastChange) note(c.reason || c.lastChange);
  if (c.breakdown) note('Estimated input · ' + Object.entries(c.breakdown).map(([k, v]) => k + ' ' + v).join(' · '));
  if (c.turnTokens) note('Last turn · ' + c.turnTokens + ' new tokens' + (c.measuredCost ? '' : ' (estimated)'));
  for (const source of c.sources || []) note(source.name + ' · ' + source.why);
  const dump = document.createElement('pre');
  dump.textContent = JSON.stringify(c.handoff || {}, null, 2);
  const compact = document.createElement('textarea');
  compact.className = 'text-input';
  compact.placeholder = 'Optional replacement for previous requirements. Include every current constraint.';
  compact.rows = 2;
  const button = document.createElement('button');
  button.className = 'ghost small';
  button.textContent = c.manual ? 'Update handoff' : 'Hand off now';
  button.disabled = state.running.has(chat.id);
  button.onclick = async () => {
    if (project !== state.project || chat.id !== state.chatId) return;
    button.disabled = true;
    const saved = await call('handoffChat', project, chat.id, compact.value.trim() || undefined);
    button.disabled = false;
    if (saved) await refreshOpenChat();
  };
  details.append(dump, compact, button);
  root.append(details);
};
