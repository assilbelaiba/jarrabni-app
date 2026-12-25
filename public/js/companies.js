// companies.html lists the companies. companies.html?c=demo shows one company and its trials.
import { api, savedRun } from './api.js';
import { el, find, menuRow, show, showText } from './dom.js';

const chosen = new URLSearchParams(location.search).get('c');

function trialCard({ slug, title, summary, language, windowHours }) {
  const hasRun = savedRun.read(slug) !== null;
  return el('li', { className: 'trial-card' },
    el('div', {},
      el('h2', {}, title),
      el('p', {}, summary),
      el('p', { className: 'trial-facts' }, `3 levels (T1, T2, T3), ${windowHours} hours, ${language}`),
    ),
    el('a', { className: 'button', href: `/trial.html?t=${encodeURIComponent(slug)}` }, hasRun ? 'Continue my trial' : 'Open the trial'),
  );
}

function showCompany(trials) {
  const { name, about } = trials[0].company;
  document.title = `${name} · Jarrabni`;
  find('company-name').textContent = name;
  find('company-about').textContent = about;
  find('trial-list').replaceChildren(...trials.map(trialCard));
  show(find('company-view'));
}

function showList(trials) {
  const groups = Map.groupBy(trials, ({ company }) => company.slug);
  const rows = [...groups].map(([slug, own]) =>
    menuRow(`/companies.html?c=${encodeURIComponent(slug)}`, own[0].company.name, `${own.length} ${own.length === 1 ? 'trial' : 'trials'} with 3 levels: T1, T2, T3`));
  find('company-list').replaceChildren(...rows);
  show(find('list-view'));
}

async function openPage() {
  const message = find('page-message');
  try {
    const trials = await api('GET', '/api/trials');
    show(message, false);
    if (chosen === null) return showList(trials);
    const own = trials.filter(({ company }) => company.slug === chosen);
    if (own.length > 0) return showCompany(own);
    message.replaceChildren('This company has no open trial. ', el('a', { href: '/companies.html' }, 'See all companies'));
    show(message);
  } catch (error) {
    message.classList.add('error');
    showText(message, error.message);
  }
}

openPage();
