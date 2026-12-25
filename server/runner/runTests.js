// Scores one submission. This is the trusted side: only this process knows the answers.
//
//   student's code ──► child process ──► outputs ──► compared here ──► points

const crypto = require('node:crypto');
const { replay } = require('./child.cjs');
const { withPlaces, PLACES } = require('./queue');
const { createRandom } = require('./random');
const { createWorkFolder, deleteWorkFolder, runChild } = require('./sandbox');
const { scoreLevel } = require('./scoring');
const { measureSpeed } = require('./speed');

const TEST_TIMEOUT_MS = 10_000;

function sameValue(actual, expected, compare) {
  if (typeof expected === 'number' && compare === 'close') {
    return typeof actual === 'number' && Math.abs(actual - expected) < 0.0005;
  }
  return actual === expected;
}

function sameOutputs(actual, expected, compare) {
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    actual.every((value, i) => sameValue(value, expected[i], compare))
  );
}

// Fixed cases have hand-written answers. Random cases get theirs from the good solution.
function buildCases(hidden, random) {
  const randomCases = hidden.tests.random(random).map((testCase) => ({
    ...testCase,
    expected: replay(hidden.good, structuredClone(testCase)),
  }));
  return [...hidden.tests.fixed, ...randomCases];
}

async function runCases(code, functions, cases, timeoutMs) {
  const folder = createWorkFolder(code);
  const answers = new Map();
  let load = null;
  try {
    const reason = await runChild({
      folder,
      // The expected answers are left out on purpose: they never leave this process.
      input: { mode: 'tests', functions, cases: cases.map(({ id, products, ops }) => ({ id, products, ops })) },
      timeoutMs,
      onMessage(message) {
        if (load === null) {
          load = message;
          return !message.load;
        }
        if (message.done) return true;
        if (!answers.has(message.id)) answers.set(message.id, message.outputs);
        return false;
      },
    });
    return { load, answers, reason };
  } finally {
    deleteWorkFolder(folder);
  }
}

// Explains why a file can't be tested at all. These cases don't use up a try.
function loadProblem(load, reason) {
  if (load?.missing) return `Your file must export these functions: ${load.missing.join(', ')}.`;
  if (load?.error) return `Your file doesn't load. ${load.error}: ${load.message.replace(/\.$/, '')}.`;
  if (reason === 'timeout') return 'Your file never finished loading. Is there an endless loop outside the functions?';
  return 'Your file stopped while loading. Remove any process.exit() and code that uses files or the network.';
}

// level comes from server/trials.js. Pass a seed to repeat an earlier run exactly.
async function runSubmission({ level, code, seed = crypto.randomInt(2 ** 32), timeoutMs = TEST_TIMEOUT_MS }) {
  const random = createRandom(seed);
  const { hidden, functions } = level;
  const cases = buildCases(hidden, random);

  const { load, answers, reason } = await withPlaces(1, () => runCases(code, functions, cases, timeoutMs));
  if (!load?.load) return { status: 'invalid', problem: loadProblem(load, reason) };

  const results = cases.map((testCase) => ({
    name: testCase.id,
    category: testCase.category,
    passed: sameOutputs(answers.get(testCase.id), testCase.expected, hidden.tests.compare),
  }));

  if (hidden.tests.speed) {
    // An empty function is very fast, so speed only counts once all the rules work.
    const rulesWork = results.every((result) => result.category !== 'rules' || result.passed);
    let speed = { share: 0 };
    if (rulesWork) {
      const testCase = { id: 'speed', ...hidden.tests.speed(random) };
      speed = await withPlaces(PLACES, () => measureSpeed({ code, goodCode: hidden.goodCode, functions, testCase }));
    }
    results.push({
      name: 'speed',
      category: 'speed',
      passed: speed.share === 1,
      share: speed.share,
      timeMs: Number.isFinite(speed.studentMs) ? Math.round(speed.studentMs) : null,
      ratio: speed.ratio,
      goodMs: speed.goodMs,
    });
  }

  return { status: 'done', seed, results, ...scoreLevel(level.code, results) };
}

module.exports = { runSubmission };
