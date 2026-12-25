// The speed test measures time, so it runs alone: npm run test:speed
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { runSubmission } = require('../../server/runner/runTests');
const { trials, findLevel, canScore } = require('../../server/trials');

const trial = trials.get('cart-js');
const skip = canScore(trial) ? false : 'trials-private/ is missing';
const level = findLevel(trial, 'T3');
const reference = (name) =>
  fs.readFileSync(path.join(__dirname, '..', '..', 'trials-private', 'cart-js', 'T3', 'reference', name), 'utf8');
const clock = fs.readFileSync(path.join(__dirname, '..', 'attacks', 'clock.js'), 'utf8').replace(/^const attack.*$|^module.*$/gm, '');

async function score(code) {
  const result = await runSubmission({ level, code, seed: 1 });
  const { share, ratio } = result.results.find((r) => r.name === 'speed');
  return { points: result.points, share, ratio, failed: result.results.filter((r) => !r.passed).map((r) => r.name) };
}

test('correct and fast solutions get all 60 points', { skip }, async () => {
  for (const name of ['good.js', 'plain-object.js']) {
    const result = await score(reference(name));
    assert.strictEqual(result.points, 60, `${name}: ${JSON.stringify(result)}`);
  }
});

test('correct but slow code loses exactly the speed points, even if it fakes the clock', { skip }, async () => {
  const result = await score(clock + reference('naive.js'));
  assert.deepStrictEqual(result.failed, ['speed']);
  assert.strictEqual(result.points, 45);
});

test('decimal money loses points for precision, not for speed', { skip }, async () => {
  const result = await score(reference('float-money.js'));
  assert.strictEqual(result.share, 1);
  assert.ok(result.failed.includes('edge-half-millime-rounds-up'));
  assert.ok(result.points < 60);
});
