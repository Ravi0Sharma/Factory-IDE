/* Tiny, safe markdown renderer for chat messages.
   Builds DOM nodes only (never innerHTML), so agent output can't inject markup.
   Supports: fenced code, headings, lists (nested by indentation), blockquotes,
   horizontal rules, simple tables, paragraphs, inline code, bold, italic,
   strikethrough, links and bare URLs. */
(() => {
  'use strict';

  const FENCE = /^\s*(`{3,}|~{3,})\s*([^\s`]*)\s*$/;
  const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
  const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
  const QUOTE = /^\s{0,3}>\s?(.*)$/;
  const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  const SAFE_URL = /^(https?:|mailto:|agentide:)/i;

  function el(doc, tag, cls, text) {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function isBlockStart(line) {
    return FENCE.test(line) || HEADING.test(line) || HR.test(line) || QUOTE.test(line) || LIST_ITEM.test(line);
  }

  function indentOf(line) {
    const m = /^(\s*)/.exec(line);
    return m ? m[1].replace(/\t/g, '    ').length : 0;
  }

  function dedent(lines, amount) {
    return lines.map((line) => {
      let removed = 0;
      let i = 0;
      while (i < line.length && removed < amount && (line[i] === ' ' || line[i] === '\t')) {
        removed += line[i] === '\t' ? 4 : 1;
        i += 1;
      }
      return line.slice(i);
    });
  }

  function splitRow(line) {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    return s.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
  }

  // ---- inline ----
  const INLINE = new RegExp([
    '(`+)([\\s\\S]*?[^`])\\1(?!`)',                 // 1,2 code
    '\\*\\*(?=\\S)([\\s\\S]*?\\S)\\*\\*',           // 3 bold
    '__(?=\\S)([\\s\\S]*?\\S)__',                    // 4 bold
    '~~(?=\\S)([\\s\\S]*?\\S)~~',                    // 5 strike
    '\\*(?=[^\\s*])([^*\\n]*?[^\\s*])\\*',          // 6 em (single word char ok)
    '\\*([^\\s*])\\*',                               // 7 em single char
    '\\[([^\\]\\n]+)\\]\\(\\s*<?([^)\\s>]+)>?(?:\\s+"[^"]*")?\\s*\\)', // 8,9 link
    '(https?:\\/\\/[^\\s<>()\\[\\]]*[^\\s<>()\\[\\].,;:!?\'"`*])', // 10 bare url
  ].join('|'), 'g');

  function appendText(doc, parent, text, breaks) {
    if (!text) return;
    if (!breaks) { parent.appendChild(doc.createTextNode(text)); return; }
    const parts = text.split('\n');
    parts.forEach((part, i) => {
      if (i > 0) parent.appendChild(doc.createElement('br'));
      if (part) parent.appendChild(doc.createTextNode(part));
    });
  }

  function link(doc, href, label) {
    if (!SAFE_URL.test(href)) return null;
    const a = el(doc, 'a', 'md-link');
    a.setAttribute('href', href);
    a.setAttribute('title', href);
    a.setAttribute('rel', 'noopener noreferrer');
    a.dataset.external = '1';
    if (label != null) a.textContent = label;
    return a;
  }

  function renderInline(doc, parent, text, breaks) {
    INLINE.lastIndex = 0;
    const re = new RegExp(INLINE.source, 'g');
    let last = 0;
    let m;
    while ((m = re.exec(text))) {
      appendText(doc, parent, text.slice(last, m.index), breaks);
      last = m.index + m[0].length;
      if (m[2] !== undefined) {
        let code = m[2];
        if (/^ .* $/.test(code)) code = code.slice(1, -1);
        parent.appendChild(el(doc, 'code', 'md-code', code));
      } else if (m[3] !== undefined || m[4] !== undefined) {
        const strong = el(doc, 'strong');
        renderInline(doc, strong, m[3] !== undefined ? m[3] : m[4], breaks);
        parent.appendChild(strong);
      } else if (m[5] !== undefined) {
        const del = el(doc, 'del');
        renderInline(doc, del, m[5], breaks);
        parent.appendChild(del);
      } else if (m[6] !== undefined || m[7] !== undefined) {
        const em = el(doc, 'em');
        renderInline(doc, em, m[6] !== undefined ? m[6] : m[7], breaks);
        parent.appendChild(em);
      } else if (m[8] !== undefined) {
        const a = link(doc, m[9]);
        if (a) {
          renderInline(doc, a, m[8], false);
          parent.appendChild(a);
        } else {
          appendText(doc, parent, m[0], breaks);
        }
      } else if (m[10] !== undefined) {
        const a = link(doc, m[10], m[10]);
        parent.appendChild(a || doc.createTextNode(m[10]));
      }
    }
    appendText(doc, parent, text.slice(last), breaks);
  }

  // ---- blocks ----
  function renderBlocks(doc, parent, lines) {
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      if (!line.trim()) { i += 1; continue; }

      const fence = FENCE.exec(line);
      if (fence) {
        const marker = fence[1];
        const lang = fence[2] || '';
        const body = [];
        i += 1;
        while (i < lines.length && !(lines[i].trim().startsWith(marker[0].repeat(marker.length)) && /^\s*[`~]+\s*$/.test(lines[i]))) {
          body.push(lines[i]);
          i += 1;
        }
        i += 1; // closing fence (or end of text while streaming)
        const wrap = el(doc, 'div', 'md-pre');
        if (lang) wrap.appendChild(el(doc, 'span', 'md-lang', lang));
        const copy = el(doc, 'button', 'md-copy', 'Copy');
        copy.type = 'button';
        copy.dataset.copy = '1';
        wrap.appendChild(copy);
        const pre = el(doc, 'pre');
        const code = el(doc, 'code', null, body.join('\n'));
        if (lang) code.dataset.lang = lang;
        pre.appendChild(code);
        wrap.appendChild(pre);
        parent.appendChild(wrap);
        continue;
      }

      const heading = HEADING.exec(line);
      if (heading) {
        const level = Math.min(heading[1].length + 2, 6); // keep headings modest inside chat
        const h = el(doc, 'h' + level, 'md-h md-h' + heading[1].length);
        renderInline(doc, h, heading[2], false);
        parent.appendChild(h);
        i += 1;
        continue;
      }

      if (HR.test(line)) {
        parent.appendChild(el(doc, 'hr'));
        i += 1;
        continue;
      }

      if (QUOTE.test(line)) {
        const inner = [];
        while (i < lines.length && lines[i].trim() && QUOTE.test(lines[i])) {
          inner.push(QUOTE.exec(lines[i])[1]);
          i += 1;
        }
        const bq = el(doc, 'blockquote');
        renderBlocks(doc, bq, inner);
        parent.appendChild(bq);
        continue;
      }

      const item = LIST_ITEM.exec(line);
      if (item) {
        const baseIndent = indentOf(line);
        const ordered = /\d/.test(item[2]);
        const list = el(doc, ordered ? 'ol' : 'ul');
        if (ordered) {
          const start = parseInt(item[2], 10);
          if (start !== 1) list.setAttribute('start', String(start));
        }
        while (i < lines.length) {
          const m = LIST_ITEM.exec(lines[i]);
          if (!m || indentOf(lines[i]) !== baseIndent || /\d/.test(m[2]) !== ordered) break;
          const contentIndent = m[1].length + m[2].length + 1;
          const itemLines = [m[3]];
          i += 1;
          while (i < lines.length) {
            const next = lines[i];
            if (!next.trim()) {
              // blank line: continue the item only if followed by indented content
              const after = lines[i + 1];
              if (after !== undefined && after.trim() && indentOf(after) > baseIndent) {
                itemLines.push('');
                i += 1;
                continue;
              }
              break;
            }
            if (indentOf(next) > baseIndent) { itemLines.push(next); i += 1; continue; }
            if (isBlockStart(next)) break;
            itemLines.push(next); // lazy continuation
            i += 1;
          }
          const li = el(doc, 'li');
          const rest = dedent(itemLines.slice(1), contentIndent);
          const nestedAt = rest.findIndex((l) => isBlockStart(l) || !l.trim());
          const textLines = [itemLines[0]].concat(nestedAt === -1 ? rest : rest.slice(0, nestedAt));
          const task = /^\[([ xX])\]\s+/.exec(textLines[0]);
          if (task) {
            const box = el(doc, 'span', 'md-task' + (task[1] === ' ' ? '' : ' done'), task[1] === ' ' ? '☐' : '☑');
            li.appendChild(box);
            textLines[0] = textLines[0].slice(task[0].length);
          }
          renderInline(doc, li, textLines.join('\n'), true);
          if (nestedAt !== -1) renderBlocks(doc, li, rest.slice(nestedAt));
          list.appendChild(li);
          // skip single blank line between items of the same list
          if (i < lines.length && !lines[i].trim()) {
            const after = lines[i + 1];
            const am = after !== undefined && LIST_ITEM.exec(after);
            if (am && indentOf(after) === baseIndent && /\d/.test(am[2]) === ordered) i += 1;
          }
        }
        parent.appendChild(list);
        continue;
      }

      if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-')) {
        const head = splitRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          rows.push(splitRow(lines[i]));
          i += 1;
        }
        const wrap = el(doc, 'div', 'md-table');
        const table = el(doc, 'table');
        const thead = el(doc, 'thead');
        const htr = el(doc, 'tr');
        head.forEach((cell) => { const th = el(doc, 'th'); renderInline(doc, th, cell, false); htr.appendChild(th); });
        thead.appendChild(htr);
        table.appendChild(thead);
        const tbody = el(doc, 'tbody');
        rows.forEach((row) => {
          const tr = el(doc, 'tr');
          head.forEach((_, c) => { const td = el(doc, 'td'); renderInline(doc, td, row[c] || '', false); tr.appendChild(td); });
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        wrap.appendChild(table);
        parent.appendChild(wrap);
        continue;
      }

      // paragraph
      const para = [];
      while (i < lines.length && lines[i].trim() && !(para.length && isBlockStart(lines[i]))) {
        if (para.length && lines[i].includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) break;
        para.push(lines[i].replace(/^\s+/, ''));
        i += 1;
      }
      const p = el(doc, 'p');
      renderInline(doc, p, para.join('\n'), true);
      parent.appendChild(p);
    }
  }

  function renderMarkdown(text) {
    const frag = document.createDocumentFragment();
    const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    renderBlocks(document, frag, lines);
    return frag;
  }

  window.AgentIdeMarkdown = { renderMarkdown };
})();
