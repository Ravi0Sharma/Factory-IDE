// The page's side of `agentide --drive`: reads what is on screen and clicks, types and waits like a person.
'use strict';

(() => {
  const errors = [];
  const watched = new WeakSet();
  let refs = [];
  const watch = win => {
    if (!win || watched.has(win)) return;
    watched.add(win);
    win.addEventListener('error', e => errors.push(String(e.error?.stack || e.message)));
    win.addEventListener('unhandledrejection', e => errors.push(String(e.reason?.stack || e.reason)));
    const log = win.console.error;
    win.console.error = (...args) => { errors.push(args.map(String).join(' ')); log.apply(win.console, args); };
  };
  watch(window);
  const frames = () => [...document.querySelectorAll('iframe')].filter(f => f.getClientRects().length && f.contentDocument?.body);
  const windows = () => [window, ...frames().map(f => f.contentWindow)];
  const CONTROL = 'a[href], button, input, select, textarea, summary, [role=button], [role=tab], [role=radio], [role=checkbox], [role=menuitem], [role=option], [data-interactive], [draggable=true]';
  const TEXT = 'h1, h2, h3, h4, h5, p, li, dt, dd, pre, label, legend, td, th, strong, output, [role=alert], [role=status]';
  // Also leaves out what a closed details element hides.
  const visible = el => el.getClientRects().length > 0 && el.checkVisibility({ visibilityProperty: true }) && !el.closest('[inert]');
  const short = (s, n = 160) => { s = (s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
  const name = el => short(el.getAttribute('aria-label') || el.labels?.[0]?.innerText || el.innerText || el.getAttribute('title') || el.placeholder || el.querySelector?.('title')?.textContent || '');
  function describe(el) {
    const kind = el.getAttribute('role') || { A: 'link', SELECT: 'select', TEXTAREA: 'text', SUMMARY: 'details' }[el.tagName] || (el.tagName === 'INPUT' ? el.type : 'button');
    const state = [
      el.disabled || el.getAttribute('aria-disabled') === 'true' ? 'disabled' : '',
      el.checked || ['true', 'page', 'step'].includes(el.getAttribute('aria-selected') || el.getAttribute('aria-current') || el.getAttribute('aria-pressed') || '') || el.classList.contains('active') ? 'on' : '',
      el.tagName === 'SUMMARY' && el.parentElement.open ? 'open' : '',
      'value' in el && el.tagName !== 'BUTTON' && !['checkbox', 'radio'].includes(el.type) ? `value=${JSON.stringify(short(el.value, 80))}` : '',
    ].filter(Boolean).join(' ');
    return `${kind} ${JSON.stringify(name(el))}${state ? ' ' + state : ''}`;
  }
  function snapshot() {
    refs = [];
    const lines = [];
    const dialog = document.querySelector('dialog[open]');
    const walk = (root, indent) => {
      const walker = root.ownerDocument.createTreeWalker(root, 1);
      for (let el = walker.currentNode; el; el = walker.nextNode()) {
        if (!visible(el)) continue;
        if (el.tagName === 'IFRAME') { if (el.contentDocument?.body) { lines.push(indent + 'page:'); walk(el.contentDocument.body, indent + '  '); } continue; }
        if (el.matches(CONTROL)) { refs.push(el); lines.push(`${indent}[e${refs.length}] ${describe(el)}`); continue; }
        if (el.matches(TEXT) && !el.closest('button, a, summary') && !el.querySelector(TEXT)) {
          const text = short(el.innerText, 300);
          if (text) lines.push(indent + (/^H\d$/.test(el.tagName) ? '# ' : '') + text);
        }
      }
    };
    walk(dialog || document.body, '');
    return { page: frames()[0]?.contentWindow.location.hash || null, dialog: !!dialog, text: lines.join('\n') };
  }
  const text = () => windows().map(w => w.document.body.innerText).join('\n');
  function find(ref) {
    if (!/^e\d+$/.test(ref)) {
      const open = document.querySelector('dialog[open]');
      const all = (open ? [open] : windows().map(w => w.document)).flatMap(root => [...root.querySelectorAll(CONTROL)]).filter(visible);
      // Key hints such as "Approve Y" are part of the text, so the start is enough when nothing matches whole.
      const exact = all.filter(el => name(el) === ref), found = exact.length ? exact : all.filter(el => name(el).startsWith(ref));
      if (found.length !== 1) throw new Error(`${found.length || 'No'} elements are called "${ref}".` + (found.length ? ' Use a ref from a snapshot.' : ''));
      return found[0];
    }
    const el = refs[ref.slice(1) - 1];
    if (!el) throw new Error(`Unknown element ${ref}. Take a new snapshot.`);
    if (!el.isConnected || !visible(el)) throw new Error(`${ref} is no longer on screen. Take a new snapshot.`);
    return el;
  }
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  function enter(el, value) {
    if (el.disabled || el.readOnly) throw new Error('This field cannot be changed.');
    const view = el.ownerDocument.defaultView;
    el.focus();
    if (el.tagName === 'SELECT') {
      const option = [...el.options].find(o => o.value === value || o.text.trim() === value);
      if (!option) throw new Error('No such choice. There are: ' + [...el.options].map(o => o.text.trim()).join(', '));
      value = option.value;
    } else if (!('value' in el)) throw new Error('This is not a field.');
    // React only notices a value that was set through the element's own property.
    const proto = { SELECT: view.HTMLSelectElement, TEXTAREA: view.HTMLTextAreaElement }[el.tagName] || view.HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value);
    for (const type of ['input', 'change']) el.dispatchEvent(new view.Event(type, { bubbles: true }));
  }
  function press(keys) {
    const parts = keys.split('+');
    const key = parts.pop() || '+';
    let doc = document;
    if (doc.activeElement?.tagName === 'IFRAME' || (doc.activeElement === doc.body && frames().length)) doc = frames()[0]?.contentDocument || doc;
    const view = doc.defaultView;
    const target = doc.activeElement || doc.body;
    const has = name => parts.some(p => p.toLowerCase() === name);
    const init = { key, code: /^[a-z]$/i.test(key) ? 'Key' + key.toUpperCase() : key, bubbles: true, cancelable: true, metaKey: has('cmd'), ctrlKey: has('ctrl'), shiftKey: has('shift'), altKey: has('alt') };
    const go = target.dispatchEvent(new view.KeyboardEvent('keydown', init));
    // What the browser itself does with these keys is not triggered by script.
    if (go && key === 'Enter' && target.tagName === 'INPUT') target.form?.requestSubmit();
    if (go && (key === 'Enter' || key === ' ') && ['BUTTON', 'SUMMARY', 'A'].includes(target.tagName)) target.click();
    if (go && key === 'Escape') document.querySelector('dialog[open]')?.close();
    target.dispatchEvent(new view.KeyboardEvent('keyup', init));
  }
  const actions = {
    ping: async () => {
      const ready = () => !['', 'No project'].includes(document.querySelector('#title-project')?.textContent || '') && frames()[0]?.contentDocument.body.innerText.trim();
      while (!ready()) await sleep(50);
      return { title: document.querySelector('#title-project').textContent };
    },
    snapshot,
    click: async ({ ref, times = 1 }) => {
      const el = find(ref);
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') throw new Error(`${ref} is disabled.`);
      el.scrollIntoView({ block: 'nearest' });
      el.focus?.();
      for (let i = 0; i < times; i++) el.click();
    },
    type: ({ ref, text }) => enter(find(ref), text),
    press: ({ keys }) => press(keys),
    wait: async ({ text: wanted, gone, timeout = 10000 }) => {
      const until = Date.now() + timeout;
      while (text().includes(wanted) === !!gone) {
        if (Date.now() > until) throw new Error(`"${wanted}" ${gone ? 'is still' : 'did not appear'} on screen. It shows: ${short(text(), 400)}`);
        await sleep(50);
      }
    },
  };
  window.agentIdeDrive = async (id, command) => {
    let result;
    try {
      windows().forEach(watch);
      const action = Object.hasOwn(actions, command.action) ? actions[command.action] : null;
      if (!action) throw new Error('Unknown action: ' + command.action);
      result = { ok: true, ...await action(command) };
      if (['click', 'type', 'press'].includes(command.action)) await sleep(150);
      windows().forEach(watch);
    } catch (error) {
      result = { error: error.message };
    }
    if (errors.length) result.errors = errors.splice(0).map(e => e.slice(0, 1000)).slice(0, 10);
    window.__TAURI__.core.invoke('drive_result', { id, result });
  };
})();
