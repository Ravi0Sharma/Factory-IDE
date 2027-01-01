'use strict';

(() => {
  function el(tag, cls, ...children) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.append(...children);
    return node;
  }
  const note = text => el('p', 'panel-note', text);
  const field = (label, input) => el('label', 'panel-note', label, input);
  const group = (title, ...children) => el('details', '', el('summary', '', title), ...children);
  const row = (...nodes) => el('div', 'integration-actions', ...nodes);
  function input(value = '', type = 'text') {
    const node = el('input', 'text-input small');
    node.type = type;
    node.value = value;
    return node;
  }
  function button(label, fn, primary = false) {
    const node = el('button', (primary ? 'primary' : 'ghost') + ' small', label);
    node.type = 'button';
    node.onclick = fn;
    return node;
  }
  function content(text) {
    const node = note(text);
    node.style.whiteSpace = 'pre-wrap';
    return node;
  }

  window.renderLake = async function (root, project, call) {
    const page = el('div', 'integration');
    root.replaceChildren(page);
    let busy = false;
    async function update(action = 'list', payload) {
      if (busy || !root.contains(page)) return;
      busy = true;
      const data = await call('lake', project, action, payload);
      busy = false;
      if (!data || !root.contains(page)) return;
      const { items, reviews, experiments, hidden } = data;

      function review(item) {
        const { name, subject, version, status, text, review: previous, outdated } = item;
        const summary = status + (outdated ? ' · files changed' : '') + ' · ' + (previous?.subject || item.content.slice(0, 60) || name);
        const box = group(summary, content(text), note(name + ' · ' + version.slice(0, 12)));
        box.dataset.status = status;
        if (outdated) {
          box.dataset.outdated = '';
          box.append(note('Changed or removed since this note was approved · ' + outdated.join(', ') + '. Check that the note still holds, then approve it again.'));
        }
        if (status === 'handoff') {
          box.append(note('Task handoffs stay out of automatic recall.'));
          return box;
        }
        const owner = input();
        owner.dataset.owner = '';
        const topic = input(previous?.subject || subject);
        const files = input((previous?.files || item.files || []).join(', '));
        const expires = input(status === 'expired' ? '' : previous?.expires?.slice(0, 10), 'date');
        const replacement = el('select', 'text-input small');
        replacement.add(new Option('Keep existing decisions', ''));
        for (const other of items) {
          if (other.name !== name && other.status === 'approved' && other.review.subject) {
            replacement.add(new Option('Replace · ' + other.review.subject, other.review.id));
          }
        }
        replacement.onchange = () => {
          const selected = items.find(row => row.review?.id === replacement.value);
          if (selected) topic.value = selected.review.subject;
        };
        const apply = status => update('review', {
          name, version, owner: owner.value, status, previous: previous?.id, subject: topic.value,
          files: files.value.split(',').map(s => s.trim()).filter(Boolean), replace: replacement.value,
          expires: status === 'approved' ? expires.value : '',
        });
        const approve = button('Approve', () => apply('approved'), true);
        approve.dataset.approve = '';
        const history = reviews.filter(row => row.name === name).reverse();
        if (history.length) box.append(group('Decision history', ...history.map(row =>
          note([row.status, row.owner, new Date(row.reviewed).toLocaleString(), row.version.slice(0, 12),
            row.replacedBy && 'Replaced by ' + row.replacedBy].filter(Boolean).join(' · ')))));
        box.append(field('Reviewer', owner), field('Shared subject (optional)', topic),
          field('Affected files, comma-separated', files), field('Review by (optional)', expires));
        if (replacement.options.length > 1) box.append(field('Replace a decision', replacement));
        box.append(row(approve, button('Flag conflict', () => apply('conflict')), button('Retire', () => apply('retired'))));
        if (status === 'proposed' && items.length === 1) box.open = true;
        return box;
      }

      function newExperiment() {
        const skill = input(), model = input(), budget = input(60000, 'number');
        const minPass = input(90, 'number'), maxCost = input(110, 'number');
        return group('New evaluation', note('Choose thresholds before recording any results.'),
          field('Skill and version', skill), field('Model and version', model),
          field('Token budget per trial', budget), field('Minimum pass rate (%)', minPass),
          field('Maximum tokens relative to baseline (%)', maxCost),
          button('Create evaluation', () => update('experiment', {
            skill: skill.value, model: model.value, budget: budget.valueAsNumber, minPass: minPass.valueAsNumber, maxCost: maxCost.valueAsNumber,
          })));
      }

      function sample(title) {
        const passed = input('', 'checkbox');
        const fields = ['tokens', 'seconds', 'repairs', 'missed', 'alarms'];
        const nodes = fields.map((name, i) => input(i < 2 ? '' : 0, 'number'));
        const labels = ['Tokens', 'Seconds', 'Repairs', 'Missed regressions', 'False alarms'];
        const box = group(title, row(passed, 'Passed'), ...nodes.map((node, i) => field(labels[i], node)));
        return { box, value: () => ({ passed: passed.checked, ...Object.fromEntries(fields.map((key, i) => [key, nodes[i].valueAsNumber])) }) };
      }

      function comparison(label, result) {
        if (!result) return note(label + ' · No pairs yet');
        const text = value => [value.passRate.toFixed(1) + '% passed', value.misses + ' missed', value.falseAlarms + ' false alarms',
          value.repairs + ' repairs', value.seconds + ' s', value.tokens + ' tokens'].join(' · ');
        return content(label + ' · ' + result.count + ' pairs' + (result.repeated ? '' : ' · Repeat each task') +
          '\nWithout · ' + text(result.control) + '\nWith · ' + text(result.trial));
      }

      function experiment(exp) {
        const task = input(), baseline = input(), holdout = input('', 'checkbox');
        const control = sample('Without skill'), trial = sample('With skill');
        return group(exp.skill + ' · ' + exp.model,
          note(exp.budget + ' tokens per trial · Pass target ' + exp.minPass + '% · Cost limit ' + exp.maxCost + '%'),
          comparison('Development', exp.development), comparison('Held-out', exp.holdout),
          note(exp.candidate ? 'Candidate for owner review. No automatic activation.' : 'Repeated improvement required on both sets.'),
          group('Recorded pairs', ...exp.pairs.map(pair => content(JSON.stringify(pair, null, 2)))),
          note('Record two completed trials with identical task, model, starting state and budget.'),
          field('Task ID', task), field('Baseline version', baseline), row(holdout, 'Held-out task'),
          control.box, trial.box,
          button('Record pair', () => update('pair', {
            created: exp.created, task: task.value, baseline: baseline.value, holdout: holdout.checked,
            without: control.value(), with: trial.value(),
          })));
      }

      page.replaceChildren(row(el('h3', '', 'Context Lake'), button('Refresh', () => update())),
        note('Only current, approved matches can be recalled. Flag conflicting decisions until reviewed.'),
        ...(hidden ? [note(hidden + ' older unreviewed notes are not shown. Open the memory folder to see them.')] : []),
        ...items.map(review), el('h3', '', 'Skill evaluations'), newExperiment(), ...experiments.map(experiment));
    }
    await update();
  };
})();
