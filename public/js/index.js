// The menu is plain HTML. This only adds a shortcut for a student who already started.
import { api, savedRun } from './api.js';
import { menuRow } from './dom.js';

async function addShortcut() {
  const trials = await api('GET', '/api/trials');
  const started = trials.filter(({ slug }) => savedRun.read(slug));
  const rows = started.map(({ slug, title, company }) =>
    menuRow(`/trial.html?t=${encodeURIComponent(slug)}`, 'Continue my trial', `${title}, ${company.name}`));
  document.getElementById('menu').prepend(...rows);
}

addShortcut().catch(() => {}); // the menu works without it
