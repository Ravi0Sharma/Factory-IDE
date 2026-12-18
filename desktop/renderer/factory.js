'use strict';

(() => {
  const title = (id) => id === 'risk' ? 'Blast radius' : id === 'human' ? 'Human decision' : id[0].toUpperCase() + id.slice(1);
  const split = (s) => s.split(/[,\n]/).map((part) => part.trim()).filter(Boolean);
  const modes = {
    Assisted: 'Wait for approval before each station.',
    Factory: 'Continue one approved task until a decision or stop.',
    Autonomous: 'Pick eligible approved tasks while the queue is running.',
  };

  function el(tag, cls, ...children) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.append(...children);
    return node;
  }
  function button(text, fn, primary = false) {
    const node = el('button', primary ? 'primary small' : 'ghost small', text);
    node.type = 'button';
    node.onclick = fn;
    return node;
  }
  const row = (...children) => el('div', 'fx-row', ...children);
  const note = (text) => el('p', 'panel-note', text);
  const field = (name, control) => el('label', 'fx-field', name, control);
  const group = (name, ...children) => el('details', 'fx-group', el('summary', '', name), ...children);

  window.renderFactory = async (root, project) => {
    const api = window.agentIde;
    const panel = el('div', 'factory-panel');
    root.querySelector('dialog')?.close();
    root.replaceChildren(panel);
    if (!project) return panel.append(note('Choose a project to configure Factory.'));
    const status = note('Loading Factory…');
    panel.append(status);
    let config, templates, preview, approval, paths, busy = false;
    const body = el('fieldset', 'fx-body');
    const report = el('div', 'fx-report');
    const dialog = el('dialog', 'fx-dialog');
    panel.append(body, report, dialog);

    function message(text, error = false) {
      status.textContent = text;
      status.classList.toggle('fx-error', error);
      if (error) status.scrollIntoView({ block: 'nearest' });
    }
    function changed() {
      if (preview) {
        report.replaceChildren();
        preview = null;
        panel.querySelectorAll('.fx-taken').forEach((item) => item.classList.remove('fx-taken'));
      }
      message('Draft · Simulate again before local approval.');
    }
    function input(value, update, type = 'text') {
      const node = el(type === 'area' ? 'textarea' : 'input', 'text-input small');
      if (type !== 'area') node.type = type;
      node.value = value;
      node.oninput = () => { changed(); update(type === 'number' ? node.valueAsNumber : node.value); };
      return node;
    }
    function select(values, value, update) {
      const node = el('select', 'text-input small');
      for (const id of values) node.add(new Option(id ? title(id) : 'Step default', id));
      node.value = value;
      node.onchange = () => { changed(); update(node.value); };
      return node;
    }
    function toggle(text, checked, update) {
      const node = el('input');
      node.type = 'checkbox';
      node.checked = checked;
      node.onchange = () => { changed(); update(node.checked); };
      return el('label', 'fx-toggle', node, text);
    }
    const names = (object, key) => input((object[key] || []).join(', '), (v) => { object[key] = split(v); });
    const number = (object, key) => input(object[key], (v) => { object[key] = v; }, 'number');

    function lines() {
      const list = el('div');
      for (const rule of config.lines) {
        const name = input(rule.name, (v) => { rule.name = v.trim(); edit.firstChild.textContent = rule.name; });
        const edit = group(rule.name, field('Line name', name),
          field('Paths · comma separated', input(rule.paths.join(', '), (v) => { rule.paths = split(v); }, 'area')),
          row(field('Risk', select(['low', 'medium', 'high'], rule.risk, (v) => { rule.risk = v; })),
            field('Extra checks', names(rule, 'required'))),
          row(toggle('Enabled', rule.enabled !== false, (v) => { rule.enabled = v; }),
            toggle('Require Review', !!rule.review, (v) => { rule.review = v; })),
          button('Remove line', () => { changed(); config.lines.splice(config.lines.indexOf(rule), 1); edit.remove(); }));
        edit.firstChild.append(el('small', 'muted', ' · ' + rule.paths.join(', ')));
        list.append(edit);
      }
      return list;
    }

    function checks() {
      const fields = el('div');
      const refresh = () => {
        fields.replaceChildren();
        for (const [id, args] of Object.entries(config.checks)) {
          const locked = (config.template === 'electron' || config.cwd === 'desktop') && ['unit', 'smoke'].includes(id);
          const command = input(args.join(' '), (s) => { config.checks[id] = s.trim().split(/\s+/); });
          command.disabled = locked;
          const item = row(field(id + (locked ? ' · locked' : ''), command));
          if (!locked) item.append(button('Remove', () => { changed(); delete config.checks[id]; refresh(); }));
          fields.append(item);
        }
      };
      refresh();
      const id = input('', () => {});
      return group('Checks and budgets', note('npm test or npm run <script>. Enter check names separated by commas.'),
        fields, row(field('New check name', id), button('Add', () => {
          if (!/^[a-zA-Z][\w-]{0,63}$/.test(id.value) || id.value in config.checks) return message('Choose a unique alphanumeric name.', true);
          changed();
          config.checks[id.value] = ['npm', 'run', id.value];
          id.value = '';
          refresh();
        })),
        field('Required on every line', names(config, 'required')), field('Also from Medium', names(config, 'fromMedium')),
        row(field('Timeout (s)', number(config, 'timeoutSeconds')), field('Repairs (0–3)', number(config, 'maxRepairAttempts'))),
        row(field('Minutes', number(config.taskBudget, 'maxMinutes')), field('Tokens', number(config.taskBudget, 'maxTokens'))));
    }

    function stations() {
      const labels = { review: 'if required', human: 'High only', verify: 'required', risk: 'required', ready: 'gated' };
      const list = el('div');
      for (const node of config.workflow.nodes) {
        const item = group(title(node.id) + ' · ' + (labels[node.id] || 'agent'));
        item.dataset.station = node.id;
        if (['plan', 'build', 'triage', 'review'].includes(node.id)) {
          item.append(field('Agent', select(['', 'claude', 'codex', 'gemini'], node.agent || '', (v) => {
            if (v) node.agent = v;
            else delete node.agent;
          })), field('Skill IDs · comma separated', names(node, 'skills')));
        }
        const outgoing = config.workflow.edges.filter((edge) => edge.from === node.id);
        for (const edge of outgoing) item.append(note(edge.when + ' → ' + title(edge.to) + (edge.limit ? ' · max ' + edge.limit : '')));
        if (outgoing.length > 1) item.append(button('Edit branches in graph', graph));
        if (!outgoing.length) item.append(note('Final station'));
        list.append(item);
      }
      return list;
    }

    function graph() {
      const { nodes, edges } = config.workflow;
      const ids = nodes.map((node) => node.id);
      const canvas = el('div', 'fx-canvas');
      const connections = el('div', 'fx-links');
      const controls = el('div', 'fx-controls');
      const boxes = new Map();
      canvas.append(connections);
      function draw() {
        connections.replaceChildren();
        for (const edge of edges) {
          const a = boxes.get(edge.from), b = boxes.get(edge.to);
          const dx = b.offsetLeft - a.offsetLeft, dy = b.offsetTop - a.offsetTop;
          const wire = el('div', 'fx-wire');
          if (preview?.route?.some((v, i, r) => v === edge.from && r[i + 1] === edge.to)) wire.classList.add('fx-taken');
          Object.assign(wire.style, {
            left: a.offsetLeft + a.offsetWidth / 2 + 'px', top: a.offsetTop + a.offsetHeight / 2 + 'px',
            width: Math.hypot(dx, dy) + 'px', transform: 'rotate(' + Math.atan2(dy, dx) + 'rad)',
          });
          connections.append(wire);
        }
      }
      const defaults = [[20, 20], [20, 105], [20, 190], [20, 275], [185, 275], [355, 190], [355, 105], [185, 20]];
      nodes.forEach((node, i) => {
        const box = button(title(node.id), () => edit(node.id));
        boxes.set(node.id, box);
        box.classList.add('fx-node');
        if (preview?.route?.includes(node.id)) box.classList.add('fx-taken');
        box.style.left = (node.x ?? defaults[i][0]) + 'px';
        box.style.top = (node.y ?? defaults[i][1]) + 'px';
        box.onpointerdown = (e) => {
          box.setPointerCapture(e.pointerId);
          const x = e.clientX - box.offsetLeft, y = e.clientY - box.offsetTop;
          box.onpointermove = (event) => {
            changed();
            node.x = Math.round(Math.max(0, Math.min(canvas.clientWidth - box.offsetWidth, event.clientX - x)));
            node.y = Math.round(Math.max(0, Math.min(canvas.clientHeight - box.offsetHeight, event.clientY - y)));
            box.style.left = node.x + 'px';
            box.style.top = node.y + 'px';
            draw();
          };
          box.onlostpointercapture = () => { box.onpointermove = null; };
        };
        canvas.append(box);
      });
      function edit(from) {
        controls.replaceChildren(el('strong', '', title(from) + ' →'));
        for (const [id, box] of boxes) box.classList.toggle('fx-selected', id === from);
        for (const edge of edges.filter((e) => e.from === from)) {
          const condition = select(['pass', 'review', 'high', 'notHigh', 'repair'], edge.when, (v) => {
            edge.when = v;
            if (v === 'repair') edge.limit = 3;
            else delete edge.limit;
            edit(from);
          });
          const target = select(ids, edge.to, (v) => { edge.to = v; draw(); });
          const line = row(field('When', condition), field('To', target));
          if (edge.when === 'repair') line.append(field('Limit', number(edge, 'limit')));
          line.append(button('Remove', () => { changed(); edges.splice(edges.indexOf(edge), 1); edit(from); draw(); }));
          controls.append(line);
        }
        if (from !== 'ready') controls.append(button('Add connection', () => {
          changed();
          edges.push({ from, to: 'build', when: 'repair', limit: 3 });
          edit(from);
          draw();
        }));
      }
      dialog.replaceChildren(row(el('strong', '', 'Execution graph'), button('Back to list', () => dialog.close())),
        note('Drag stations to arrange. Select one to edit its destinations. Review takes priority over risk branches. Every path to Ready must pass Verify.'),
        el('div', 'fx-scroll', canvas), controls);
      dialog.onclose = render;
      dialog.showModal();
      draw();
      edit('verify');
    }

    function render() {
      const modeHelp = note(modes[config.mode]);
      const list = lines();
      const template = select(Object.keys(templates), config.template, () => {});
      template.onchange = () => {
        if (!window.confirm('Replace this draft with the ' + template.value + ' template?')) {
          template.value = config.template;
          return;
        }
        changed();
        config = structuredClone(templates[template.value]);
        paths.value = '';
        render();
      };
      body.replaceChildren(
        el('h3', '', '1 · Template'), field('Project preset', template),
        note('Working directory · ' + config.cwd + '   /   .agentide/factory.json'),
        el('h3', '', '2 · Paths'), note('Matching lines add to project checks. Uncovered files always receive High.'),
        list, button('Add line', () => {
          changed();
          config.lines.push({ name: 'New line', paths: [], risk: 'high' });
          render();
          const item = body.querySelectorAll('.fx-group')[config.lines.length - 1];
          item.open = true;
          item.querySelector('input').select();
        }),
        el('h3', '', '3 · Workflow'), field('Run mode', select(Object.keys(modes), config.mode, (v) => {
          config.mode = v; modeHelp.textContent = modes[v];
        })), modeHelp,
        field('Review from', select(['always', 'medium', 'high', 'never'], config.review, (v) => { config.review = v; })),
        checks(), row(el('strong', '', 'Station list'), button('Edit graph', graph)), stations(),
        el('h3', '', '4 · Simulate and activate'), note('One changed path per line. Simulation runs no commands.'),
        field('Project-relative files', paths),
        row(button('Save rules', () => invoke('saveFactory')), button('Simulate', () => invoke('simulateFactory'), true)));
      markRoute();
    }

    function markRoute() {
      for (const node of body.querySelectorAll('[data-station]')) {
        node.classList.toggle('fx-taken', !!preview?.route?.includes(node.dataset.station));
      }
    }

    function showResult(result) {
      preview = result;
      markRoute();
      const risk = el('strong', 'fx-risk', title(result.risk) + ' risk · ' + config.mode);
      risk.dataset.risk = result.risk;
      approval = el('input');
      approval.type = 'checkbox';
      const activate = button('Review and activate', () => invoke('activateFactory'), true);
      activate.disabled = true;
      approval.onchange = () => { activate.disabled = !approval.checked; };
      report.replaceChildren(risk, note(result.lines.join(' · ') || 'No matching line'),
        note((result.route || []).map(title).join(' → ')), note(modes[config.mode]),
        ...result.reasons.map((item) => note(item)), note('Checks · ' + result.checks.join(', ')),
        note(result.uncertain ? 'Unresolved risk blocks automatic Ready.' :
          result.requiresHuman ? 'A human must approve this verified change.' : 'All required checks must pass.'),
        el('strong', '', 'All commands for local approval'),
        ...Object.entries(config.checks).map(([id, args]) => el('code', '', id + ' · ' + args.join(' '))),
        el('label', 'fx-toggle', approval, 'Review these commands and scripts for this project.'), activate);
      report.scrollIntoView({ block: 'nearest' });
    }

    async function invoke(method) {
      if (busy) return;
      busy = true;
      body.disabled = true;
      report.inert = true;
      try {
        const args = [project];
        if (method !== 'getFactory') args.push(config);
        if (method === 'simulateFactory') {
          args.push(paths.value.split('\n').map((p) => p.trim()).filter(Boolean));
          if (!args[2].length) throw new Error('Enter at least one path to simulate.');
        }
        const result = await api[method](...args);
        if (!root.contains(panel)) return;
        if (result?.error) throw new Error(result.error);
        if (method === 'simulateFactory') {
          message('Simulation complete · No commands started.');
          showResult(result);
        } else {
          if (!result?.config) return message('Activation cancelled.');
          templates = result.templates || templates;
          config = result.config;
          if (!paths) paths = input(config.cwd === 'desktop' ? 'desktop/renderer/style.css' :
            config.template === 'electron' ? 'renderer/style.css' : '', () => {}, 'area');
          preview = null;
          report.replaceChildren();
          message(result.active ? 'Active · Approved locally' : 'Draft · This version is not approved.');
          render();
          if (method !== 'getFactory') window.dispatchEvent(new CustomEvent('factory-update'));
        }
      } catch (error) { message(error.message, true); }
      finally {
        busy = false;
        body.disabled = false;
        report.inert = false;
      }
    }
    await invoke('getFactory');
  };
})();
