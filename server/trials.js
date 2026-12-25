// Loads every trial from disk once, when the server starts, and keeps it in memory.
//
// Routes look trials up by slug in this list. They never build a file path from the URL,
// so nobody can ask for "../trials-private/..." and get the hidden tests.

const fs = require('node:fs');
const path = require('node:path');

const PUBLIC_FOLDER = path.join(__dirname, '..', 'trials');
const PRIVATE_FOLDER = path.join(__dirname, '..', 'trials-private');

function loadLevel(slug, level) {
  const folder = path.join(PUBLIC_FOLDER, slug, level.code);
  const read = (...parts) => fs.readFileSync(path.join(folder, ...parts), 'utf8');
  return {
    ...level,
    brief: read('brief.md'),
    starter: read('starter', 'cart.js'),
    sampleTests: read('sample-tests.js'),
    hidden: loadHidden(slug, level.code),
  };
}

// Returns null when the private folder is missing, for example in a fresh copy of the repo.
// The site still works then, but it can't score anything.
function loadHidden(slug, levelCode) {
  const folder = path.join(PRIVATE_FOLDER, slug, levelCode);
  if (!fs.existsSync(path.join(folder, 'hidden.js'))) return null;
  const goodFile = path.join(folder, 'reference', 'good.js');
  const optional = (name) => {
    const file = path.join(folder, name);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : null;
  };
  return {
    tests: require(path.join(folder, 'hidden.js')),
    good: require(goodFile),
    goodCode: fs.readFileSync(goodFile, 'utf8'),
    rootCause: optional('root-cause.md'), // T2: what the AI compares the student's answer with
    changeRequest: optional('change-request.md'), // T3: a question for the interview
  };
}

// Who each trial belongs to. trial.json names a company by its key in this file.
const companies = JSON.parse(fs.readFileSync(path.join(PUBLIC_FOLDER, 'companies.json'), 'utf8'));

function companyOf({ slug, company }) {
  if (!Object.hasOwn(companies, company)) throw new Error(`trials/${slug}: "${company}" is not in companies.json`);
  return { slug: company, ...companies[company] };
}

const trials = new Map();
for (const slug of fs.readdirSync(PUBLIC_FOLDER)) {
  const file = path.join(PUBLIC_FOLDER, slug, 'trial.json');
  if (!fs.existsSync(file)) continue;
  const trial = JSON.parse(fs.readFileSync(file, 'utf8'));
  trials.set(trial.slug, { ...trial, company: companyOf(trial), levels: trial.levels.map((level) => loadLevel(slug, level)) });
}

function findOpenTrial(slug) {
  const trial = trials.get(slug);
  return trial?.isOpen ? trial : null;
}

const findLevel = (trial, levelCode) => trial.levels.find((level) => level.code === levelCode) ?? null;
const canScore = (trial) => trial.levels.every((level) => level.hidden !== null);

module.exports = { trials, findOpenTrial, findLevel, canScore };
