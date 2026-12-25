// Checks the hidden tests themselves: good solutions pass, bad ones lose the right points.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { runSubmission } = require('../server/runner/runTests');
const { replay } = require('../server/runner/child.cjs');
const { scoreLevel, CATEGORIES } = require('../server/runner/scoring');
const { trials, findLevel, canScore } = require('../server/trials');

const run = promisify(execFile);
const trial = trials.get('cart-js');
const skip = canScore(trial) ? false : 'trials-private/ is missing';
const reference = (level, name) =>
  fs.readFileSync(path.join(__dirname, '..', 'trials-private', 'cart-js', level, 'reference', name), 'utf8');
const failed = (result) => result.results.filter((r) => !r.passed).map((r) => r.name);

test('T1: the starter fails, the good solution passes', { skip }, async () => {
  const level = findLevel(trial, 'T1');
  const [starter, good] = await Promise.all([
    runSubmission({ level, code: level.starter, seed: 1 }),
    runSubmission({ level, code: reference('T1', 'good.js'), seed: 1 }),
  ]);
  assert.ok(starter.points < 5);
  assert.strictEqual(good.points, 10);
});

test('T2: fixing only the symptom is not enough', { skip }, async () => {
  const level = findLevel(trial, 'T2');
  const [starter, symptom, good] = await Promise.all([
    runSubmission({ level, code: level.starter, seed: 1 }),
    runSubmission({ level, code: reference('T2', 'symptom-fix.js'), seed: 1 }),
    runSubmission({ level, code: reference('T2', 'good.js'), seed: 1 }),
  ]);
  assert.ok(starter.points <= 15);
  assert.ok(symptom.points > starter.points && symptom.points < 25);
  assert.ok(failed(symptom).includes('bug-next-customer-without-code'));
  assert.strictEqual(good.points, 30);
});

test('T3: the hand-written answers match the reference solution', { skip }, () => {
  const { tests, good } = findLevel(trial, 'T3').hidden;
  for (const testCase of tests.fixed) {
    assert.deepStrictEqual(replay(good, structuredClone(testCase)), testCase.expected, testCase.id);
  }
});

test('a file that does not load gets a helpful message', { skip }, async () => {
  const level = findLevel(trial, 'T1');
  const submit = (code) => runSubmission({ level, code });
  const [typo, missing, esm] = await Promise.all([
    submit('function total( {'),
    submit('module.exports = { createCart() {}, addItem() {} };'),
    submit('export function total() {}'),
  ]);
  assert.match(typo.problem, /SyntaxError/);
  assert.match(missing.problem, /removeItem, total/);
  assert.match(esm.problem, /SyntaxError/);
});

test('an endless loop loses only the tests after it', { skip }, async () => {
  const level = findLevel(trial, 'T1');
  const code = `${reference('T1', 'good.js')}
    let calls = 0;
    module.exports.total = (cart) => { if (++calls > 4) for (;;); return total(cart); };`;
  const result = await runSubmission({ level, code, seed: 1, timeoutMs: 2000 });
  assert.ok(result.passed >= 2 && result.passed < result.total);
});

test('the sample tests catch T1, and pass on the T2 starter as the brief says', async () => {
  const sample = (levelCode) =>
    run(process.execPath, [path.join(__dirname, '..', 'trials', 'cart-js', levelCode, 'sample-tests.js')], {
      env: { ...process.env, NODE_TEST_CONTEXT: '', CART_FILE: path.join(__dirname, '..', 'trials', 'cart-js', levelCode, 'starter', 'cart.js') },
    }).then(() => 'pass', () => 'fail');
  assert.deepStrictEqual(await Promise.all([sample('T1'), sample('T2'), sample('T3')]), ['fail', 'pass', 'fail']);
});

test('points: the weights add up and partial work earns a share', () => {
  for (const level of trial.levels) {
    const sum = CATEGORIES[level.code].reduce((total, category) => total + category.points, 0);
    assert.strictEqual(sum, level.maxPoints);
  }
  const results = [
    { category: 'fix', passed: true },
    { category: 'fix', passed: false },
    { category: 'regression', passed: true },
  ];
  assert.deepStrictEqual(scoreLevel('T1', results), { passed: 2, total: 3, points: 7 });
});
