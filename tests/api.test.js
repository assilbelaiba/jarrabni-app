// Talks to the real server over HTTP, with a database that only lives in memory.
process.env.DB_FILE = ':memory:';
process.env.REGISTRATIONS_PER_HOUR = '1000';
process.env.SUBMISSIONS_PER_MINUTE = '1000';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const app = require('../server/app');
const db = require('../server/db');
const { trials, canScore } = require('../server/trials');

const skip = canScore(trials.get('cart-js')) ? false : 'trials-private/ is missing';
const privateFile = (...parts) => path.join(__dirname, '..', 'trials-private', 'cart-js', ...parts);
const good = (level) => fs.readFileSync(privateFile(level, 'reference', 'good.js'), 'utf8');
const starter = (level) => trials.get('cart-js').levels.find((l) => l.code === level).starter;

console.log = () => {}; // the request log would drown the test report

let server;
let base;
test.before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((ready) => server.once('listening', ready));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

async function call(method, url, { token, body, headers = {} } = {}) {
  const response = await fetch(base + url, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, text, json: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : null };
}

let counter = 0;
const person = (changes = {}) => {
  counter++;
  return {
    trialSlug: 'cart-js', nickname: `student${counter}`, email: `student${counter}@example.com`,
    fullName: 'Test Student', acceptRules: true, shareWithCompanies: true, ...changes,
  };
};
const start = async (changes) => (await call('POST', '/api/runs', { body: person(changes) })).json.token;
const submit = (token, level, code) => call('POST', '/api/runs/me/submissions', { token, body: { level, code } });

test('the trial list and detail never contain hidden data', async () => {
  const list = await call('GET', '/api/trials');
  assert.strictEqual(list.status, 200);
  assert.deepStrictEqual(list.json.map((t) => t.slug), ['cart-js']);
  assert.strictEqual(list.json[0].company.slug, 'demo');

  const detail = await call('GET', '/api/trials/cart-js');
  assert.deepStrictEqual(detail.json.levels.map((l) => l.code), ['T1', 'T2', 'T3']);
  for (const secret of ['"hidden"', 'edge-empty', 'toMillimes']) {
    assert.ok(!detail.text.includes(secret), `the answer contains "${secret}"`);
  }
});

test('odd addresses lead nowhere', async () => {
  const addresses = [
    '/api/trials/..%2Ftrials-private%2Fcart-js', '/api/trials/nope', '/api/trials/__proto__', '/api/nope',
    '/api/leaderboard/x%27%20UNION%20SELECT%20email,2,3,4,5%20FROM%20students--',
    '/..%2f.env', '/.env', '/data/platform.db', '/trials-private/cart-js/T1/hidden.js',
  ];
  for (const address of addresses) assert.strictEqual((await call('GET', address)).status, 404, address);
  assert.strictEqual((await call('GET', '/api/trials/%E0%A4%A')).status, 400);
});

test('security headers are set', async () => {
  const { headers } = await call('GET', '/api/trials');
  const policy = headers.get('content-security-policy');
  assert.match(policy, /script-src 'self'/);
  assert.match(policy, /require-trusted-types-for 'script'/);
  assert.doesNotMatch(policy, /unsafe-inline|upgrade-insecure-requests/);
  assert.strictEqual(headers.get('cache-control'), 'no-store');
  assert.strictEqual(headers.get('x-powered-by'), null);
});

test('registration refuses bad input', { skip }, async () => {
  const bad = [
    { nickname: 'ab' }, { nickname: '<img src=x>' }, { nickname: ['a', 'b', 'c'] }, { nickname: 'admin' },
    { email: 'nope' }, { email: { length: 5 } }, { acceptRules: 'true' }, { shareWithCompanies: 1 }, { fullName: '' },
  ];
  for (const changes of bad) {
    const answer = await call('POST', '/api/runs', { body: person(changes) });
    assert.strictEqual(answer.status, 400, JSON.stringify(changes));
    assert.strictEqual(answer.json.field, Object.keys(changes)[0]);
  }
  assert.strictEqual((await call('POST', '/api/runs', { body: '{broken' })).status, 400);
  assert.strictEqual((await call('POST', '/api/runs', { body: 'a=1', headers: { 'Content-Type': 'text/plain' } })).status, 415);
  assert.strictEqual((await call('POST', '/api/runs', { body: '', headers: { 'Content-Type': 'application/json' } })).status, 404);
});

test('one run per email, one owner per nickname', { skip }, async () => {
  const first = person({ email: "o'brien@example.com", nickname: 'Brien' });
  assert.strictEqual((await call('POST', '/api/runs', { body: first })).status, 201);
  const again = await call('POST', '/api/runs', { body: { ...first, email: " O'BRIEN@example.com " } });
  assert.strictEqual(again.json.error, 'run_exists');
  const copy = await call('POST', '/api/runs', { body: person({ nickname: 'bRIEN' }) });
  assert.strictEqual(copy.json.error, 'nickname_taken');
});

test('the token is needed, and only its hash is stored', { skip }, async () => {
  assert.strictEqual((await call('GET', '/api/runs/me')).status, 401);
  assert.strictEqual((await call('GET', '/api/runs/me', { token: `stu_${'a'.repeat(43)}` })).status, 401);
  const token = await start();
  assert.match(token, /^stu_[\w-]{43}$/);
  assert.strictEqual((await call('GET', '/api/runs/me', { token })).status, 200);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM runs').all()).includes(token));
});

test('three tries, counts only, and the best try counts', { skip }, async () => {
  const token = await start();
  const first = await submit(token, 'T1', good('T1'));
  assert.deepStrictEqual(first.json, { level: 'T1', passed: 10, total: 10, triesLeft: 2 });

  const same = await submit(token, 'T1', good('T1').replaceAll('\n', '\r\n  '));
  assert.strictEqual(same.json.error, 'same_code');

  const broken = await submit(token, 'T1', 'this is not code');
  assert.strictEqual(broken.status, 422);

  const second = await submit(token, 'T1', starter('T1'));
  assert.strictEqual(second.json.triesLeft, 1);
  await submit(token, 'T1', `${starter('T1')} // third`);
  const fourth = await submit(token, 'T1', `${starter('T1')} // fourth`);
  assert.strictEqual(fourth.json.error, 'no_tries_left');

  const { json } = await call('GET', '/api/runs/me', { token });
  assert.deepStrictEqual(json.levels[0], { code: 'T1', triesUsed: 3, triesLeft: 0, best: { passed: 10, total: 10 } });
  assert.strictEqual(json.result, undefined);
});

test('submissions refuse bad input', { skip }, async () => {
  const token = await start();
  for (const body of [{ level: 'T9', code: 'x' }, { level: 'T1', code: '' }, { level: 'T1', code: { length: 5 } }, { level: 'T1', code: 'a\u0000b' }, { level: 'T1', code: 'x'.repeat(51_201) }]) {
    assert.strictEqual((await call('POST', '/api/runs/me/submissions', { token, body })).status, 400);
  }
  const huge = await call('POST', '/api/runs/me/submissions', { token, body: { level: 'T1', code: 'x'.repeat(5_000_000) } });
  assert.strictEqual(huge.status, 413);
});

test('explanations are saved and limited', { skip }, async () => {
  const token = await start();
  const save = (rootCause, decisions) => call('PUT', '/api/runs/me/explanations', { token, body: { rootCause, decisions } });
  assert.strictEqual((await save('The price is changed.', ['a', '<b>b</b>', ''])).status, 200);
  assert.strictEqual((await save('word '.repeat(81), ['', '', ''])).status, 400);
  assert.strictEqual((await save('x'.repeat(701), ['', '', ''])).status, 400);
  assert.strictEqual((await save('', ['', ''])).status, 400);
  const { json } = await call('GET', '/api/runs/me', { token });
  assert.deepStrictEqual(json.explanations, { rootCause: 'The price is changed.', decisions: ['a', '<b>b</b>', ''] });
});

test('finishing locks the run and fills the leaderboard', { skip }, async () => {
  const winner = await start({ nickname: 'Winner' });
  const second = await start({ nickname: 'Second' });
  const idle = await start({ nickname: 'Idle' });
  await Promise.all([submit(winner, 'T1', good('T1')), submit(second, 'T1', starter('T1'))]);
  await submit(winner, 'T2', good('T2'));

  const result = await call('POST', '/api/runs/me/finish', { token: winner, body: {} });
  assert.deepStrictEqual(result.json.result, { score: 40, maxScore: 100, rank: 1, finishedRuns: 1 });
  assert.deepStrictEqual(result.json.levels[0].groups[0], { id: 'fix', label: 'The bug is fixed', passed: 4, total: 4 });
  assert.deepStrictEqual(result.json.levels[2].groups, []);
  await call('POST', '/api/runs/me/finish', { token: second, body: {} });
  await call('POST', '/api/runs/me/finish', { token: idle, body: {} });

  assert.strictEqual((await submit(winner, 'T3', good('T3'))).json.error, 'run_finished');
  const board = await call('GET', '/api/leaderboard/cart-js');
  assert.deepStrictEqual(board.json.rows.map((r) => [r.rank, r.nickname]), [[1, 'Winner'], [2, 'Second']]);
  assert.ok(!board.text.includes('@example.com') && !board.text.includes('Test Student'));
});

test('a missed deadline finishes the run', { skip }, async () => {
  const token = await start({ nickname: 'Late' });
  await submit(token, 'T1', good('T1'));
  db.prepare(`UPDATE runs SET deadline_at = started_at + 1 WHERE student_id = (SELECT id FROM students WHERE nickname = 'Late')`).run();
  assert.strictEqual((await submit(token, 'T1', starter('T1'))).json.error, 'run_finished');
  const board = await call('GET', '/api/leaderboard/cart-js');
  assert.ok(board.json.rows.some((r) => r.nickname === 'Late'));
});

test('the run tells the page what time it is on the server', { skip }, async () => {
  const token = await start();
  const { json } = await call('GET', '/api/runs/me', { token });
  assert.ok(Math.abs(json.now - Date.now()) < 5000);
});
