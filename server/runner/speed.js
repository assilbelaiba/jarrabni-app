// Is the student's cart fast? We compare it with our own good solution, measured at the
// same moment on the same input, so a slow or busy PC affects both sides.
//
// - The parent holds the clock. The child could lie about its own time.
// - Noise only ever adds time, so the fastest of 3 runs is the fairest number.
// - Measured on 2026-12-22: correct solutions take 1 to 6 times the reference's time, and code
//   that searches the whole cart on every add takes about 500 times. The limits sit in that
//   gap, so small jitters don't change the verdict.

const { createWorkFolder, deleteWorkFolder, runChild } = require('./sandbox');

const PAIRS = 3;
const FULL_POINTS_RATIO = 20; // up to 20 times slower than the reference: full points
const HALF_POINTS_RATIO = 60; // up to 60 times slower: half the points
const TOO_SLOW_LIMIT = 2; // stop after 2 runs that go far beyond the limit
const LOAD_TIMEOUT_MS = 10_000;
const LONGEST_RUN_MS = 10_000;

// Checks that the run did the real work. Rounding mistakes already cost points in the other
// tests, so differences under 0.05 DT are fine here.
function didTheWork(outputs, expected) {
  return (
    outputs.length === expected.length &&
    outputs.every((value, i) =>
      typeof expected[i] === 'number' ? Math.abs(value - expected[i]) < 0.05 : value === expected[i],
    )
  );
}

// Times one run. Resolves with { ms, outputs }, or null if it failed or was too slow.
async function measure(code, functions, testCase, limitMs) {
  const folder = createWorkFolder(code);
  let startedAt;
  let result = null;
  try {
    await runChild({
      folder,
      input: { mode: 'speed', functions, cases: [testCase] },
      timeoutMs: LOAD_TIMEOUT_MS,
      lowPriority: false, // nothing else runs now, and other programs would distort the time
      onMessage(message, { send, restartTimer }) {
        if (startedAt === undefined) {
          if (!message.load) return true;
          restartTimer(limitMs);
          startedAt = process.hrtime.bigint();
          send('go\n');
          return false;
        }
        const ms = Number(process.hrtime.bigint() - startedAt) / 1e6;
        if (message.outputs) result = { ms, outputs: message.outputs };
        return true;
      },
    });
  } finally {
    deleteWorkFolder(folder);
  }
  return result;
}

// share: 1 = full points, 0.5 = half, 0 = none.
async function measureSpeed({ code, goodCode, functions, testCase }) {
  let bestGood = Infinity;
  let bestStudent = Infinity;
  let tooSlow = 0;

  for (let pair = 0; pair < PAIRS; pair++) {
    const good = await measure(goodCode, functions, testCase, LONGEST_RUN_MS);
    if (!good) throw new Error('The reference solution failed its own speed test');
    bestGood = Math.min(bestGood, good.ms);

    // No need to wait longer than this: beyond it, the run earns nothing anyway.
    const limitMs = Math.min(LONGEST_RUN_MS, good.ms * HALF_POINTS_RATIO * 1.2);
    const student = await measure(code, functions, testCase, limitMs);
    if (!student) {
      tooSlow += 1;
      if (tooSlow === TOO_SLOW_LIMIT) break;
      continue;
    }
    if (!didTheWork(student.outputs, good.outputs)) {
      return { share: 0, ratio: null, studentMs: student.ms, goodMs: good.ms }; // fast but wrong
    }
    bestStudent = Math.min(bestStudent, student.ms);
  }

  const ratio = bestStudent / bestGood;
  let share = 0;
  if (ratio <= FULL_POINTS_RATIO) share = 1;
  else if (ratio <= HALF_POINTS_RATIO) share = 0.5;
  return { share, ratio, studentMs: bestStudent, goodMs: bestGood };
}

module.exports = { measureSpeed };
