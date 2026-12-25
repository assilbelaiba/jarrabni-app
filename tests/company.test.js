process.env.DB_FILE = ':memory:';
process.env.ANTHROPIC_API_KEY = '';

const test = require('node:test');
const assert = require('node:assert');
const app = require('../server/app');
const db = require('../server/db');
const runs = require('../server/runs');
const { createCompany, replaceCode } = require('../server/company');

console.log = () => {};
let server;
let base;
const code = createCompany('Shop One');
const otherCode = createCompany('Shop Two');
test.before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((ready) => server.once('listening', ready));
  base = `http://127.0.0.1:${server.address().port}/api/company`;
});
test.after(() => server.close());

async function call(method, url, { token = code, body } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) };
  const response = await fetch(base + url, { method, headers, body: body && JSON.stringify(body) });
  const text = await response.text();
  return { status: response.status, text, json: JSON.parse(text) };
}

function makeRun(nickname, { shares = true, points = { T1: 10 }, finish = true } = {}) {
  runs.startRun('cart-js', { nickname, email: `${nickname}@example.com`, fullName: shares ? `Name ${nickname}` : null, shareWithCompanies: shares });
  const run = db.prepare('SELECT runs.id, trial_id AS trialId, finished_at AS finishedAt FROM runs JOIN students ON students.id = student_id WHERE nickname = ?').get(nickname);
  for (const [level, score] of Object.entries(points)) {
    const { id } = runs.openSubmission(run, level, `// ${nickname}`);
    const category = { T1: 'fix', T2: 'bug', T3: 'rules' }[level];
    runs.saveResults(id, { passed: 1, total: 1, points: score, seed: 1, results: [{ name: 'secret-name', category, passed: true }] });
  }
  runs.saveExplanations(run, { rootCause: 'cause', decisions: ['<img src=x onerror=alert(1)>', 'b', 'c'] });
  if (finish) runs.finishRun(run);
  return run.id;
}
const shared = makeRun('Shared', { points: { T1: 10, T2: 0 } });
const best = makeRun('Best', { points: { T1: 10, T2: 30, T3: 60 } });
const hidden = makeRun('Hidden', { shares: false, points: { T1: 10, T2: 30 } });
const open = makeRun('StillOpen', { finish: false });
const empty = makeRun('Empty', { points: {} });

test('without a valid code there is nothing to see', async () => {
  const studentKey = runs.startRun('cart-js', { nickname: 'Sneaky', email: 's@example.com', fullName: null, shareWithCompanies: false }).token;
  for (const token of [null, 'com_wrong', `com_${'a'.repeat(43)}`, studentKey]) {
    for (const url of ['/me', '/candidates?trial=cart-js', `/runs/${shared}`]) {
      assert.strictEqual((await call('GET', url, { token })).status, 401);
    }
  }
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM companies').all()).includes(code));
});

test('only finished runs of students who share are listed', async () => {
  const { json, text } = await call('GET', '/candidates?trial=cart-js');
  assert.deepStrictEqual(json.map((c) => [c.rank, c.fullName]), [[1, 'Name Best'], [3, 'Name Shared']]);
  assert.deepStrictEqual(json[1].levels.map((level) => level.points), [10, 0, null], '0 points is not the same as not attempted');
  assert.strictEqual(json[0].review.status, 'skipped');
  assert.doesNotMatch(text, /@example\.com|Hidden|secret-name/);
  assert.strictEqual((await call('GET', '/candidates')).status, 404);
  assert.strictEqual((await call('GET', '/candidates?trial=a&trial=b')).status, 404);
});

test('private, unfinished and unknown runs look the same', async () => {
  const answers = await Promise.all([hidden, open, empty, 9999, 'x', '1e1', '-1'].map((id) => call('GET', `/runs/${id}`)));
  for (const answer of answers) {
    assert.strictEqual(answer.status, 404);
    assert.strictEqual(answer.text, answers[0].text);
  }
  assert.strictEqual((await call('PUT', `/runs/${hidden}/shortlist`, { body: { status: 'interview', note: '' } })).status, 404);
});

test('the detail page has the work, but no test names', async () => {
  const { json, text } = await call('GET', `/runs/${best}`);
  assert.strictEqual(json.rank, 1);
  assert.strictEqual(json.finishedRuns, 3);
  assert.strictEqual(json.levels[2].submittedCode, '// Best');
  assert.strictEqual(json.levels[2].groups[0].label, 'Rules');
  assert.strictEqual(json.explanations.decisions[1], 'b');
  assert.strictEqual(json.email, null);
  assert.doesNotMatch(text, /secret-name|@example\.com/);
});

test('shortlisting shows the email, is kept, and stays private to the company', async () => {
  const url = `/runs/${best}/shortlist`;
  const saved = await call('PUT', url, { body: { status: 'shortlisted', note: 'Call her on Monday' } });
  assert.strictEqual(saved.json.email, 'Best@example.com');
  const again = await call('GET', `/runs/${best}`);
  assert.deepStrictEqual([again.json.status, again.json.note], ['shortlisted', 'Call her on Monday']);

  const other = await call('GET', `/runs/${best}`, { token: otherCode });
  assert.deepStrictEqual([other.json.status, other.json.note, other.json.email], [null, '', null]);

  const undone = await call('PUT', url, { body: { status: null, note: '' } });
  assert.strictEqual(undone.json.email, null);
  for (const body of [{ status: 'hired', note: '' }, { status: 'interview' }, { status: 'interview', note: 'x'.repeat(1001) }, {}]) {
    assert.strictEqual((await call('PUT', url, { body })).status, 400);
  }
});

test('a replaced code stops working', async () => {
  const fresh = replaceCode('shop two');
  assert.strictEqual((await call('GET', '/me', { token: otherCode })).status, 401);
  assert.strictEqual((await call('GET', '/me', { token: fresh })).json.name, 'Shop Two');
  assert.strictEqual(replaceCode('Nobody'), null);
});

test('deleting a student removes every trace', () => {
  db.prepare("DELETE FROM students WHERE nickname = 'Best'").run();
  for (const table of ['submissions', 'explanations', 'shortlist', 'ai_reviews']) {
    assert.strictEqual(db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE run_id = ?`).get(best).n, 0, table);
  }
});
