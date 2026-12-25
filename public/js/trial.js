// The trial page. It shows one of four views:
//   start  → rules, start form, "continue a run"
//   code   → the secret key, shown once
//   run    → four steps: three levels, then the explanations and Finish
//   result → the score
// The server decides what is allowed. This page only shows it.

import { api, savedRun, slugFromAddress } from './api.js';
import { el, find, formatDuration, icon, levelName, show, showText, testGroups, testStrip } from './dom.js';
import { renderMarkdown } from './markdown.js';

const slug = slugFromAddress();
const me = '/api/runs/me';

let trial; // briefs and files, from GET /api/trials/:slug
let run; // tries, best results, texts, from GET /api/runs/me
let token;
let currentTab = 'T1';
let clockError = 0; // how far this PC's clock is ahead of the server's, in ms
const drafts = {}; // code typed on each level, so switching tabs doesn't lose it

// ------------------------------------------------------------------- views

const VIEWS = ['start-view', 'code-view', 'run-view', 'result-view'];
function showView(name) {
  for (const view of VIEWS) show(find(view), view === name);
  show(find('page-message'), false);
}

function showProblem(message) {
  const box = find('page-message');
  box.classList.add('error');
  showText(box, message);
}

// Runs one action of a button or form: blocks double clicks and shows errors in errorBox.
async function attempt(button, errorBox, action) {
  button.disabled = true;
  showText(errorBox, '');
  try {
    await action();
  } catch (error) {
    showText(errorBox, error.message);
    if (error.code === 'run_finished') await loadRun();
    if (error.field) focusField(error.field);
  } finally {
    button.disabled = false;
  }
}

const FIELDS = { nickname: 'nickname', email: 'email', fullName: 'full-name', acceptRules: 'accept', code: 'code' };
function focusField(field) {
  const input = find(FIELDS[field] ?? '');
  if (!input) return;
  input.setAttribute('aria-invalid', 'true');
  input.addEventListener('input', () => input.removeAttribute('aria-invalid'), { once: true });
  input.focus();
}

// ------------------------------------------------------- 1. start or continue

find('share').addEventListener('change', (event) => show(find('full-name-field'), event.target.checked));

find('start-form').addEventListener('submit', (event) => {
  event.preventDefault(); // without this, the browser would reload the page
  attempt(event.submitter ?? event.target.querySelector('button[type=submit]'), find('start-error'), async () => {
    const started = await api('POST', '/api/runs', {
      body: {
        trialSlug: slug,
        nickname: find('nickname').value,
        email: find('email').value,
        fullName: find('full-name').value,
        shareWithCompanies: find('share').checked,
        acceptRules: find('accept').checked,
      },
    });
    token = started.token;
    savedRun.write(slug, started);
    find('token').textContent = token;
    showView('code-view');
    find('code-title').scrollIntoView({ block: 'nearest' });
  });
});

let checkedToken; // a pasted key that works, waiting for "Yes, that's me"
find('continue-form').addEventListener('submit', (event) => {
  event.preventDefault();
  show(find('continue-confirm'), false);
  attempt(find('continue-check'), find('continue-error'), async () => {
    const candidate = find('continue-code').value.trim();
    const found = await api('GET', me, { token: candidate });
    if (found.trial !== slug) throw new Error('This key belongs to another trial.');
    checkedToken = { token: candidate, nickname: found.nickname };
    // Someone could send you THEIR key, and your work would count for them. So we ask first.
    const day = new Date(found.startedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    find('continue-question').textContent = `This is the run of ${found.nickname}, started on ${day}. Is this you?`;
    show(find('continue-confirm'));
  });
});
find('continue-no').addEventListener('click', () => {
  find('continue-code').value = '';
  show(find('continue-confirm'), false);
});
find('continue-yes').addEventListener('click', () => {
  token = checkedToken.token;
  savedRun.write(slug, checkedToken);
  loadRun();
});

// --------------------------------------------------------- 2. the secret key

find('copy-token').addEventListener('click', async (event) => {
  try {
    await navigator.clipboard.writeText(token);
    event.target.textContent = 'Copied';
  } catch {
    // Some browsers block copying. Select the text, so Ctrl+C works.
    getSelection().selectAllChildren(find('token'));
    event.target.textContent = 'Selected: press Ctrl+C';
  }
});
find('saved-token').addEventListener('change', (event) => {
  find('open-run').disabled = !event.target.checked;
});
find('open-run').addEventListener('click', () => loadRun());

// ---------------------------------------------------------------- 3. the run

async function loadRun() {
  try {
    run = await api('GET', me, { token });
  } catch (error) {
    if (error.status !== 401) return showProblem(error.message);
    savedRun.forget(slug); // the server no longer knows this key
    return showView('start-view');
  }
  clockError = Date.now() - run.now;
  if (run.finishedAt !== null) return showResult();
  find('run-nickname').textContent = run.nickname;
  fillExplanations();
  updateClock();
  showView('run-view');
  openTab(currentTab);
}

function updateClock() {
  if (!run || run.finishedAt !== null) return;
  const left = run.deadlineAt - (Date.now() - clockError);
  find('time-left').textContent = left > 0 ? `${formatDuration(left)} left` : 'Time is up';
  return left;
}
setInterval(() => {
  if (updateClock() <= 0) loadRun(); // the server closes the run and sends the results
  if (run?.review?.status === 'pending') loadRun(); // is the AI review there yet?
}, 30_000);

const TABS = () => [...trial.levels.map((level) => level.code), 'Explain'];
const levelView = (code) => run.levels.find((level) => level.code === code);

// The four steps above the page. Each one is a tab: its number, its name and its best result.
function stepContent(name, number) {
  if (name === 'Explain') return [el('span', { className: 'step-number' }, number), el('span', {}, 'Explain and finish')];
  const { best } = levelView(name);
  const { title } = trial.levels.find((level) => level.code === name);
  const isDone = best !== null && best.passed === best.total;
  return [
    el('span', { className: 'step-number' }, isDone ? icon('check') : number),
    el('span', {}, title, best ? el('span', { className: 'step-state' }, `${best.passed} of ${best.total} tests passed`) : ''),
  ];
}

function drawTabs() {
  const tabs = TABS().map((name, i) => {
    const isOpen = name === currentTab;
    const { best } = levelView(name) ?? {};
    const tab = el(
      'button',
      { type: 'button', id: `tab-${name}`, tabIndex: isOpen ? 0 : -1, className: best && best.passed === best.total ? 'done' : '' },
      ...stepContent(name, String(i + 1)),
    );
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(isOpen));
    tab.setAttribute('aria-controls', name === 'Explain' ? 'explain-panel' : 'level-panel');
    tab.addEventListener('click', () => openTab(name));
    return tab;
  });
  find('tabs').replaceChildren(...tabs);
}

// The arrow keys move between tabs, as in other programs.
find('tabs').addEventListener('keydown', (event) => {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
  if (!step) return;
  event.preventDefault(); // otherwise the arrows also scroll the page
  const names = TABS();
  openTab(names[(names.indexOf(currentTab) + step + names.length) % names.length]);
  find(`tab-${currentTab}`).focus();
});

function openTab(name) {
  if (currentTab !== 'Explain') drafts[currentTab] = find('code').value;
  currentTab = name;
  drawTabs();
  const isLevel = name !== 'Explain';
  show(find('level-panel'), isLevel);
  show(find('explain-panel'), !isLevel);
  find(isLevel ? 'level-panel' : 'explain-panel').setAttribute('aria-labelledby', `tab-${name}`);
  scrollTo(0, 0);
  if (!isLevel) return;

  const level = trial.levels.find((l) => l.code === name);
  find('brief').replaceChildren(...renderMarkdown(level.brief));
  find('code').value = drafts[name] ?? '';
  find('file-status').textContent = PASTE_HINT;
  drawOutcome();
}

// ---------------------------------------------------------- testing one level

const PASTE_HINT = 'or paste it here:';
let testing = null; // the level being tested right now

// Without arguments, it shows the best result so far. result is a try that just finished.
function drawOutcome({ message, isError = false, result } = {}) {
  const { triesLeft, best } = levelView(currentTab);
  const isTesting = testing === currentTab;
  const shown = result ?? best;
  const isPerfect = !isTesting && !isError && shown !== null && shown.passed === shown.total;

  let text = message;
  if (isTesting) text = currentTab === 'T3' ? 'Running the hidden tests. This can take a minute.' : 'Running the hidden tests…';
  else if (!text && isPerfect) text = `All ${shown.total} hidden tests passed`;
  else if (!text && shown) text = `${result ? '' : 'Best so far: '}${shown.passed} of ${shown.total} hidden tests passed`;

  const box = find('outcome');
  show(box, text !== undefined);
  find('outcome-text').textContent = text ?? '';
  box.classList.toggle('is-error', isError);
  box.classList.toggle('is-testing', isTesting);
  box.classList.toggle('is-new', result !== undefined); // the squares fill in one by one
  box.classList.toggle('is-perfect', isPerfect);

  const content = [];
  if (isTesting) content.push(waitingStrip());
  else if (shown && !isError) content.push(testStrip(shown.passed, shown.total), nextStepButton());
  find('outcome-strip').replaceChildren(...content);

  find('level-status').textContent = triesLeft === 0
    ? 'No tries left on this level. Your best one counts.'
    : `${triesLeft} ${triesLeft === 1 ? 'try' : 'tries'} left. Your best one counts.`;

  const button = find('submit-button');
  button.disabled = testing !== null || triesLeft === 0;
  button.textContent = testing === null ? 'Test my code' : `Testing ${levelName(testing).toLowerCase()}…`;
  button.setAttribute('aria-busy', String(testing !== null));
  if (isTesting || message || result) box.scrollIntoView({ block: 'nearest' });
}

function waitingStrip() {
  const squares = Array.from({ length: 10 }, (_, i) => {
    const square = el('span', {});
    square.style.setProperty('--i', i);
    return square;
  });
  return el('div', { className: 'test-strip', ariaHidden: 'true' }, ...squares);
}

function nextStepButton() {
  const names = TABS();
  const next = names[names.indexOf(currentTab) + 1];
  const text = next === 'Explain' ? 'Explain your work' : `Go to ${levelName(next).toLowerCase()}`;
  const button = el('button', { type: 'button', className: 'secondary' }, text, icon('arrow'));
  button.addEventListener('click', () => {
    openTab(next);
    find(`tab-${next}`).focus({ preventScroll: true });
  });
  return button;
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const openLevel = () => trial.levels.find((level) => level.code === currentTab);
find('download-starter').addEventListener('click', () => download('cart.js', openLevel().starter));
find('download-tests').addEventListener('click', () => download('sample-tests.js', openLevel().sampleTests));

// The browser reads the file and puts its text in the box. The server never receives a file.
const box = find('code');
async function openFile(file) {
  if (!file) return;
  if (file.size > 50 * 1024) return drawOutcome({ message: 'This file is larger than 50 KB. Is it the right one?', isError: true });
  box.value = await file.text();
  box.scrollTop = 0;
  find('file-status').textContent = `${file.name} is ready to test`;
}
box.addEventListener('input', () => (find('file-status').textContent = PASTE_HINT));
find('open-file').addEventListener('click', () => find('code-file').click());
find('code-file').addEventListener('change', async (event) => {
  await openFile(event.target.files[0]);
  event.target.value = ''; // so choosing the same file again, after a change, works
});
// Dropping the file on the box works too.
box.addEventListener('dragover', (event) => event.preventDefault());
box.addEventListener('drop', (event) => {
  if (event.dataTransfer.files.length === 0) return; // dropped text: the browser handles it
  event.preventDefault();
  openFile(event.dataTransfer.files[0]);
});

find('submit-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (testing !== null) return;
  const level = currentTab;
  const code = find('code').value;
  testing = level;
  drawOutcome();

  let outcome;
  try {
    const { passed, total } = await api('POST', `${me}/submissions`, { token, body: { level, code } });
    outcome = { result: { passed, total } };
  } catch (error) {
    outcome = { message: error.message, isError: true };
    if (error.status === 401 || error.code === 'run_finished') {
      testing = null;
      return loadRun();
    }
  }
  testing = null;
  try {
    run = await api('GET', me, { token });
  } catch {
    // The result above is still right. The counters catch up on the next request.
  }
  drawTabs();
  if (currentTab === 'Explain') return;
  if (currentTab === level) return drawOutcome(outcome);
  // The student moved on to another level while waiting.
  const { result, message, isError } = outcome;
  drawOutcome({ message: `${levelName(level)}: ${message ?? `${result.passed} of ${result.total} hidden tests passed`}`, isError });
});

// ------------------------------------------------- explanations, saved while typing

const TEXTS = ['root-cause', 'decision-1', 'decision-2', 'decision-3'];
const countWords = (text) => (text.trim() === '' ? 0 : text.trim().split(/\s+/).length);

function updateCount(id) {
  const words = countWords(find(id).value);
  const counter = find(`${id}-count`);
  counter.textContent = `${words} of 80 words`;
  counter.classList.toggle('error', words > 80);
}

let filled = false;
function fillExplanations() {
  if (filled) return; // don't overwrite what is being typed
  filled = true;
  const { rootCause, decisions } = run.explanations;
  [rootCause, ...decisions].forEach((text, i) => {
    find(TEXTS[i]).value = text;
    updateCount(TEXTS[i]);
  });
}

async function saveExplanations() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const [rootCause, ...decisions] = TEXTS.map((id) => find(id).value);
  await api('PUT', `${me}/explanations`, { token, body: { rootCause, decisions } });
}

let saveTimer = null;
find('explain-form').addEventListener('input', (event) => {
  updateCount(event.target.id);
  find('save-status').className = 'muted';
  find('save-status').textContent = 'Saving…';
  clearTimeout(saveTimer);
  // Wait for a short pause, so we don't send a request for every key.
  saveTimer = setTimeout(async () => {
    try {
      await saveExplanations();
      if (saveTimer === null) find('save-status').textContent = 'Saved.';
    } catch (error) {
      find('save-status').className = 'error';
      find('save-status').textContent = `Not saved. ${error.message}`;
    }
  }, 800);
});
// Warn before closing the page while something isn't saved yet.
addEventListener('beforeunload', (event) => {
  if (saveTimer !== null || testing !== null) event.preventDefault();
});

// ----------------------------------------------------------------- finishing

const dialog = find('finish-dialog');
find('finish-button').addEventListener('click', () => {
  const missing = [];
  for (const { code, best, triesLeft } of run.levels) {
    if (!best) missing.push(`You haven't sent ${levelName(code).toLowerCase()}. It counts as 0.`);
    else if (best.passed < best.total && triesLeft > 0) missing.push(`${levelName(code)} still has failing tests, and you have tries left.`);
  }
  const empty = TEXTS.filter((id) => find(id).value.trim() === '').length;
  if (empty > 0) missing.push(`${empty} of your 4 explanations ${empty === 1 ? 'is' : 'are'} empty.`);
  if (missing.length === 0) missing.push('Everything is filled in.');
  find('finish-missing').replaceChildren(...missing.map((text) => el('li', {}, text)));
  showText(find('finish-error'), '');
  dialog.showModal();
});
find('finish-cancel').addEventListener('click', () => dialog.close());
find('finish-confirm').addEventListener('click', (event) => {
  attempt(event.target, find('finish-error'), async () => {
    await saveExplanations();
    run = await api('POST', `${me}/finish`, { token });
    dialog.close();
    showResult({ isNew: true });
  });
});

// ---------------------------------------------------------------- 4. results

function levelResult(level, startAt) {
  const { title } = trial.levels.find((l) => l.code === level.code);
  const head = el('div', { className: 'level-head' },
    el('h2', {}, title),
    el('p', { className: 'number' }, el('strong', {}, String(level.points)), ` of ${level.maxPoints} points`),
  );
  if (!level.best) return el('section', { className: 'level-result' }, head, el('p', { className: 'muted' }, 'Not attempted'));
  const { passed, total } = level.best;
  return el('section', { className: 'level-result' },
    head,
    testStrip(passed, total, { startAt }),
    el('details', {}, el('summary', {}, `${passed} of ${total} hidden tests passed`), testGroups(level.groups)),
  );
}

// Arrives a little after the end of the run. It never changes the points or the rank.
function reviewElements({ status, score, maxScore, criteria }) {
  if (status === 'pending') return [el('p', { className: 'muted' }, 'An AI is reading your explanations. Its opinion appears here by itself.')];
  if (status !== 'done') return [];
  return [el('section', { className: 'level-result' },
    el('div', { className: 'level-head' },
      el('h2', {}, 'Your explanations, read by an AI'),
      el('p', { className: 'number' }, el('strong', {}, String(score)), ` of ${maxScore}`),
    ),
    testGroups(criteria.map((c) => ({ label: c.label, passed: c.score, total: c.maxScore }))),
    el('p', { className: 'help' }, 'This is not part of your score or rank.'),
  )];
}

const SQUARE_MS = 28; // must match .is-new in style.css
function countUp(element, target, durationMs) {
  const start = performance.now();
  const step = (now) => {
    const share = Math.min(1, (now - start) / durationMs);
    element.textContent = share === 1 ? String(target) : String(Math.floor(target * share));
    if (share < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// isNew is true right after finishing: then the squares and the score fill in together.
function showResult({ isNew = false } = {}) {
  const { score, maxScore, rank, finishedRuns } = run.result;
  find('score').textContent = String(score);
  find('score-max').textContent = ` out of ${maxScore}`;
  find('score-rank').textContent = rank === null
    ? 'You are not on the leaderboard, because you sent no code.'
    : `You are number ${rank} of ${finishedRuns} on the leaderboard.`;

  let startAt = 0;
  const sections = run.levels.map((level) => {
    const section = levelResult(level, startAt);
    startAt += level.best?.total ?? 0;
    return section;
  });
  find('result-levels').replaceChildren(...sections);
  find('review').replaceChildren(...reviewElements(run.review));
  if (dialog.open) dialog.close();
  showView('result-view');

  const isAnimated = isNew && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  find('result-view').classList.toggle('is-new', isAnimated);
  if (isAnimated) countUp(find('score'), score, startAt * SQUARE_MS);
  if (isNew) {
    scrollTo(0, 0);
    find('score-title').focus();
  }
}
find('forget').addEventListener('click', () => {
  savedRun.forget(slug);
  location.reload();
});

// -------------------------------------------------------------------- start

const LEVEL_HELP = {
  T1: 'You know where the bug is. Repair it.',
  T2: 'You only know what customers complain about. Find the cause.',
  T3: 'The rules change. Choose your own solution.',
};
function levelRow({ code, title, maxPoints }) {
  return el('li', {}, el('strong', {}, title), el('span', { className: 'muted' }, `${LEVEL_HELP[code] ?? ''} ${maxPoints} points.`));
}

async function openPage() {
  try {
    trial = await api('GET', `/api/trials/${encodeURIComponent(slug)}`);
  } catch (error) {
    return showProblem(error.message);
  }
  document.title = `${trial.title} · Jarrabni`;
  find('trial-title').textContent = trial.title;
  find('run-title').textContent = trial.title;
  find('level-list').replaceChildren(...trial.levels.map(levelRow));
  find('trial-summary').textContent = trial.summary;
  find('window-hours').textContent = trial.windowHours;
  find('start-form').querySelector('button[type=submit]').textContent = `Start my ${trial.windowHours} hours`;
  for (const id of ['leaderboard-link', 'result-leaderboard']) {
    find(id).href = `/leaderboard.html?t=${encodeURIComponent(slug)}`;
  }

  token = savedRun.read(slug)?.token;
  if (token) await loadRun();
  else showView('start-view');
}

openPage();
