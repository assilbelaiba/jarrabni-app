// Small helpers for building the page.

export const find = (id) => document.getElementById(id);

// el('p', { className: 'help' }, 'Some text', otherElement) makes <p class="help">…</p>.
// Text is always added as text, never as HTML. So if a student types <img onerror=...>
// as a nickname, visitors see those characters, and nothing runs.
export function el(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

export function show(element, isVisible = true) {
  element.hidden = !isVisible;
}

export function showText(element, text) {
  element.textContent = text;
  show(element, text !== '');
}

// 3 h 05 min
export function formatDuration(ms) {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${String(minutes % 60).padStart(2, '0')} min` : `${minutes} min`;
}

// An icon from icons.svg. It is decoration: the text next to it says the same thing.
export function icon(name) {
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `/icons.svg#${name}`);
  svg.append(use);
  return svg;
}

// One big row of a menu: a name, a short text and an arrow.
export function menuRow(href, title, text) {
  return el('li', {}, el('a', { href }, el('strong', {}, title), el('span', {}, text), icon('arrow')));
}

// The row on top of a trial and of its leaderboard: back to the company, the trial, the leaderboard.
export function showTrialNav({ slug, company }) {
  find('company-link').textContent = `Back to ${company.name}`;
  find('company-link').href = `/companies.html?c=${encodeURIComponent(company.slug)}`;
  find('trial-link').href = `/trial.html?t=${encodeURIComponent(slug)}`;
  find('leaderboard-link').href = `/leaderboard.html?t=${encodeURIComponent(slug)}`;
  show(find('trial-nav'));
}

// One square per hidden test: first the passed ones, then the others. We only know how many
// passed, so the order says nothing about which. --i lets the CSS fill them in one by one.
export function testStrip(passed, total, { startAt = 0 } = {}) {
  const squares = Array.from({ length: total }, (_, i) => {
    const square = el('span', { className: i < passed ? 'pass' : 'fail' });
    square.style.setProperty('--i', startAt + i);
    return square;
  });
  const strip = el('div', { className: 'test-strip', ariaLabel: `${passed} of ${total} tests passed` }, ...squares);
  strip.setAttribute('role', 'img');
  return strip;
}

// The server calls the levels T1, T2 and T3. People see "Level 1".
export const levelName = (code) => `Level ${code.slice(1)}`;

// The groups of hidden tests of one level: a name and how many passed.
export function testGroups(groups) {
  return el('ul', { className: 'test-groups' }, ...groups.map(({ id, label, passed, total }) => {
    const text = id === 'speed' ? (passed === total ? 'fast enough' : 'too slow') : `${passed} of ${total}`;
    return el('li', {}, el('span', {}, label), el('span', { className: 'number' }, text));
  }));
}
