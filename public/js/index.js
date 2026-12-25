import { api, savedRun } from './api.js';
import { el, find } from './dom.js';

const list = find('trial-list');

function trialCard({ slug, title, summary, language, windowHours }) {
  const hasRun = savedRun.read(slug) !== null;
  return el('li', { className: 'trial-card' },
    el('div', {},
      el('h2', {}, title),
      el('p', {}, summary),
      el('p', { className: 'trial-facts' }, `3 levels, ${windowHours} hours, ${language}`),
    ),
    el('a', { className: 'button', href: `/trial.html?t=${encodeURIComponent(slug)}` }, hasRun ? 'Continue my trial' : 'Open the trial'),
  );
}

async function showTrials() {
  try {
    const trials = await api('GET', '/api/trials');
    list.replaceChildren(...trials.map(trialCard));
    if (trials.length === 0) list.append(el('li', { className: 'notice' }, 'No trial is open right now. Come back in a few days.'));
  } catch (error) {
    list.replaceChildren(el('li', { className: 'notice error' }, error.message));
  }
}

showTrials();
