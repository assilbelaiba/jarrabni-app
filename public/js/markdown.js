// Shows the briefs, which are written in Markdown. It knows only what they use: headings,
// paragraphs, lists, code blocks, **bold** and `code`. It builds elements and never HTML text.

import { el } from './dom.js';

function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/).map((part) => {
    if (part.startsWith('**')) return el('strong', {}, part.slice(2, -2));
    if (part.startsWith('`')) return el('code', {}, part.slice(1, -1));
    if (part.length > 2 && part.startsWith('*')) return el('em', {}, part.slice(1, -1));
    return part;
  });
}

const LIST_ITEM = /^(\s*)(-|\d+\.)\s+(.*)$/;

// Reads one list, and calls itself for a list inside a list.
function readList(lines, start) {
  const [, indent, marker] = LIST_ITEM.exec(lines[start]);
  const list = el(marker === '-' ? 'ul' : 'ol');
  let i = start;
  while (i < lines.length) {
    const match = LIST_ITEM.exec(lines[i]);
    if (!match || match[1].length < indent.length) break;
    if (match[1].length > indent.length) {
      const inner = readList(lines, i);
      list.lastElementChild.append(inner.list);
      i = inner.next;
    } else {
      list.append(el('li', {}, ...inline(match[3])));
      i++;
    }
  }
  return { list, next: i };
}

export function renderMarkdown(source) {
  const lines = source.split(/\r?\n/);
  const result = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      i++;
    } else if (line.startsWith('```')) {
      const end = lines.indexOf('```', i + 1);
      result.push(el('pre', {}, el('code', {}, lines.slice(i + 1, end).join('\n'))));
      i = end + 1;
    } else if (line.startsWith('#')) {
      const [, marks, text] = /^(#+)\s+(.*)$/.exec(line);
      result.push(el(marks.length === 1 ? 'h2' : 'h3', {}, ...inline(text)));
      i++;
    } else if (LIST_ITEM.test(line)) {
      const { list, next } = readList(lines, i);
      result.push(list);
      i = next;
    } else {
      const start = i;
      while (i < lines.length && lines[i].trim() !== '' && !LIST_ITEM.test(lines[i]) && !lines[i].startsWith('```')) i++;
      result.push(el('p', {}, ...inline(lines.slice(start, i).join(' '))));
    }
  }
  return result;
}
