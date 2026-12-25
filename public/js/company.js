// The company page. It shows one of three views: sign in, the list, or one candidate.
// The address decides which: company.html shows the list, company.html#run=12 shows candidate 12,
// so the browser's Back button works.
//
// Everything students wrote is added as text by el(), never as HTML.

import { api } from './api.js';
import { el, find, formatDuration, levelName, show, showText, testGroups } from './dom.js';
import { codeView } from './highlight.js';

const STATUS = { shortlisted: 'Shortlisted', interview: 'Interview', not_now: 'Not now' };
const VIEWS = ['sign-in-view', 'list-view', 'detail-view'];

// sessionStorage, unlike localStorage, is emptied when the tab closes.
const CODE_KEY = 'companyCode';
let code = sessionStorage.getItem(CODE_KEY);
let candidates = [];
let candidate; // the one that is open
let sort = { column: 'rank', isDown: false };

const call = (method, url, body) => api(method, `/api/company${url}`, { token: code, body });

function showView(name) {
  for (const view of VIEWS) show(find(view), view === name);
  show(find('company-nav'), name !== 'sign-in-view');
  show(find('page-message'), false);
}

function showProblem(error) {
  if (error.status === 401) return signOut(error.message);
  for (const view of VIEWS) show(find(view), false);
  find('page-message').classList.add('error');
  showText(find('page-message'), error.message);
}

// ------------------------------------------------------------------ sign in

find('sign-in-view').addEventListener('submit', async (event) => {
  event.preventDefault();
  code = find('access-code').value.trim();
  await open();
});

function signOut(message = '') {
  sessionStorage.removeItem(CODE_KEY);
  code = null;
  candidates = [];
  candidate = undefined;
  showView('sign-in-view');
  showText(find('sign-in-error'), message);
  find('access-code').value = '';
  find('access-code').focus();
}
find('sign-out').addEventListener('click', () => {
  signOut();
  location.reload(); // also empties the tables from memory
});

async function open() {
  try {
    const { name, trials } = await call('GET', '/me');
    sessionStorage.setItem(CODE_KEY, code);
    find('company-name').textContent = name;
    find('trial-select').replaceChildren(...trials.map(({ slug, title }) => el('option', { value: slug }, title)));
    show(find('trial-field'), trials.length > 1); // nothing to choose with one trial
    await showPage();
  } catch (error) {
    showProblem(error);
  }
}

async function showPage() {
  const match = /^#run=(\d+)$/.exec(location.hash);
  try {
    if (match) await showCandidate(match[1]);
    else await showList();
  } catch (error) {
    showProblem(error);
  }
}
addEventListener('hashchange', () => code && showPage());

// ----------------------------------------------------------------- the list

const COLUMNS = [
  { id: 'rank', label: 'Rank', value: (c) => c.rank },
  { id: 'name', label: 'Name', value: (c) => c.fullName, isText: true },
  { id: 'score', label: 'Score', value: (c) => c.score, isNumber: true },
  { id: 'review', label: 'AI opinion', value: (c) => c.review.score, isNumber: true },
  { id: 'flags', label: 'To ask about', value: (c) => c.flags.length },
  { id: 'status', label: 'Your decision', value: (c) => STATUS[c.status] ?? '', isText: true },
];
// Without AI, that column would be empty for everyone, so it isn't shown.
const columns = () => COLUMNS.filter(({ id }) => id !== 'review' || candidates.some((c) => c.review.status === 'done'));

function cellContent({ id, value }, c) {
  if (id === 'name') return [el('a', { href: `#run=${c.runId}` }, c.fullName)];
  if (id === 'review') return [c.review.status === 'done' ? `${c.review.score} of ${c.review.maxScore}` : '–'];
  if (id === 'flags') return [c.flags.length === 0 ? '–' : `${c.flags.length} ${c.flags.length === 1 ? 'thing' : 'things'}`];
  return [String(value(c) || '–')];
}

const cellClass = ({ id, isNumber }) => [isNumber ? 'number' : '', id === 'score' ? 'score-cell' : ''].join(' ').trim();

function drawHead() {
  const cells = columns().map((column) => {
    const isSorted = sort.column === column.id;
    const button = el('button', { type: 'button', className: 'sort' }, column.label);
    button.addEventListener('click', () => {
      sort = { column: column.id, isDown: isSorted ? !sort.isDown : ['score', 'review', 'flags'].includes(column.id) };
      drawList();
      find('list-head').children[columns().indexOf(column)].firstChild.focus();
    });
    const cell = el('th', { scope: 'col', className: cellClass(column) }, button);
    if (isSorted) cell.setAttribute('aria-sort', sort.isDown ? 'descending' : 'ascending');
    return cell;
  });
  find('list-head').replaceChildren(...cells);
}

function compare(a, b) {
  const { value, isText } = COLUMNS.find((column) => column.id === sort.column);
  const [x, y] = [value(a), value(b)];
  if (x === null || y === null) return (x === null) - (y === null); // missing values go last, both ways
  const order = isText ? x.localeCompare(y) : x - y;
  return (sort.isDown ? -order : order) || a.rank - b.rank;
}

function drawList() {
  drawHead();
  const wanted = find('status-select').value;
  const rows = candidates.filter((c) => wanted === 'all' || (c.status ?? '') === wanted).sort(compare);
  find('list-body').replaceChildren(
    ...rows.map((c) =>
      el('tr', {}, ...columns().map((column) => el('td', { className: cellClass(column) }, ...cellContent(column, c)))),
    ),
  );
  show(find('list-scroll'), rows.length > 0);
  const nobody = 'No candidate yet. Students appear here when they finish the trial and choose to share their work.';
  showText(find('list-empty'), rows.length > 0 ? '' : candidates.length === 0 ? nobody : 'No candidate with this decision.');
}

async function showList() {
  const slug = find('trial-select').value;
  candidates = slug ? await call('GET', `/candidates?trial=${encodeURIComponent(slug)}`) : [];
  document.title = 'Candidates · Jarrabni';
  drawList();
  showView('list-view');
}
find('trial-select').addEventListener('change', showPage);
find('status-select').addEventListener('change', drawList);

// ------------------------------------------------------------- one candidate

const quote = (text) => (text ? el('blockquote', {}, text) : el('p', { className: 'muted' }, 'The student left this empty.'));

function kitElements({ explanations, review, changeRequest }) {
  const questions = review.questions ?? [];
  return [
    el('h3', {}, 'What caused the level 2 bug'),
    quote(explanations.rootCause),
    ...explanations.decisions.flatMap((text, i) => [el('h3', {}, `Level 3, decision ${i + 1}`), quote(text)]),
    ...(questions.length > 0
      ? [el('h3', {}, 'Questions suggested by the AI'), el('ul', {}, ...questions.map((text) => el('li', {}, text)))]
      : []),
    ...(changeRequest ? [el('h3', {}, 'Exercise for the interview, about 10 minutes'), el('p', {}, changeRequest)] : []),
  ];
}

function reviewElements(review) {
  if (review.status !== 'done') {
    const text = {
      pending: 'The review is on its way. Reload this page in a few minutes.',
      failed: 'The AI could not review this student. Please read the explanations yourself.',
    }[review.status];
    return [el('p', {}, text)];
  }
  return [
    el('p', {}, review.summary),
    el('ul', { className: 'criteria' }, ...review.criteria.map((c) =>
      el('li', {},
        el('p', {}, el('strong', {}, `${c.label}: ${c.score} of ${c.maxScore}`)),
        el('p', {}, c.reason),
        c.evidence ? el('blockquote', {}, c.evidence) : '',
      ),
    )),
    el('p', { className: 'help' }, `${review.score} of ${review.maxScore} in total. An AI can be wrong, so check it against the texts. It never changes the rank.`),
  ];
}

// One level: the points, the hidden tests, and the code with all its tries.
function levelElement({ code: level, title, groups, points, maxPoints, submittedCode, tries }) {
  const head = el('div', { className: 'level-head' },
    el('h3', {}, `${levelName(level)}: ${title}`),
    el('p', { className: 'number' }, submittedCode === null ? 'Not attempted' : `${points} of ${maxPoints} points`),
  );
  if (submittedCode === null) return el('section', { className: 'level-result' }, head);
  const history = tries.map((t) => el('li', {}, `Try ${t.tryNumber} after ${formatDuration(t.after)}: ${t.passed} of ${t.total} tests, ${t.points} points`));
  return el('section', { className: 'level-result' },
    head,
    testGroups(groups),
    el('details', {}, el('summary', {}, 'Read the code'), codeView(submittedCode)),
    el('details', {}, el('summary', {}, tries.length === 1 ? 'See the only try' : `See the ${tries.length} tries`), el('ul', { className: 'tries' }, ...history)),
  );
}

function drawContact({ email, fullName }) {
  const contact = email ? ['Email: ', el('a', { href: `mailto:${encodeURIComponent(email).replace('%40', '@')}` }, email)] : [`Shortlist ${fullName} to see their email.`];
  find('detail-email').replaceChildren(...contact);
}

async function showCandidate(runId) {
  candidate = await call('GET', `/runs/${runId}`);
  const c = candidate;
  document.title = `${c.fullName} · Jarrabni`;
  find('detail-name').textContent = c.fullName;
  find('detail-facts').textContent =
    `${c.score} of ${c.maxScore} points, number ${c.rank} of ${c.finishedRuns}. Took ${formatDuration(c.timeTaken)} and ${c.tries} ${c.tries === 1 ? 'try' : 'tries'}. Nickname: ${c.nickname}.`;
  find('decision').value = c.status ?? '';
  find('note').value = c.note;
  find('decision-status').textContent = '';
  drawContact(c);
  show(find('flags-section'), c.flags.length > 0);
  find('flags').replaceChildren(...c.flags.map((flag) => el('li', {}, flag.label)));
  find('kit').replaceChildren(...kitElements(c));
  show(find('ai-section'), c.review.status !== 'skipped');
  find('ai-review').replaceChildren(...reviewElements(c.review));
  find('detail-levels').replaceChildren(...c.levels.map(levelElement));
  showView('detail-view');
  scrollTo(0, 0);
  find('detail-name').focus(); // tells a screen reader that the page changed
}

find('decision-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const status = find('decision-status');
  find('save-decision').disabled = true;
  status.className = '';
  status.textContent = 'Saving…';
  try {
    const body = { status: find('decision').value || null, note: find('note').value };
    drawContact(await call('PUT', `/runs/${candidate.runId}/shortlist`, body));
    status.textContent = 'Saved.';
  } catch (error) {
    if (error.status === 401) return signOut(error.message);
    status.className = 'error';
    status.textContent = `Not saved. ${error.message}`;
  } finally {
    find('save-decision').disabled = false;
  }
});
for (const id of ['decision', 'note']) {
  find(id).addEventListener('input', () => {
    find('decision-status').className = '';
    find('decision-status').textContent = 'Not saved yet.';
  });
}
find('print-kit').addEventListener('click', () => print());

if (code) open();
else showView('sign-in-view');
