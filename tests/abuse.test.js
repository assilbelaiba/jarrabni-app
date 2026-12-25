// Its own file, because these tests use up the request limits on purpose.
process.env.DB_FILE = ':memory:';
process.env.REGISTRATIONS_PER_HOUR = '3';

const test = require('node:test');
const assert = require('node:assert');
const app = require('../server/app');
const db = require('../server/db');
const { trials, canScore } = require('../server/trials');

const skip = canScore(trials.get('cart-js')) ? false : 'trials-private/ is missing';
console.log = () => {};

let server;
let base;
test.before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((ready) => server.once('listening', ready));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const post = (url, body, token) =>
  fetch(base + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
const register = (i) =>
  post('/api/runs', {
    trialSlug: 'cart-js', nickname: `bot${i}`, email: `bot${i}@example.com`, acceptRules: true, shareWithCompanies: false,
  });

test('five submissions at the same moment use one try', { skip }, async () => {
  const { token } = await (await register(1)).json();
  const { starter } = trials.get('cart-js').levels[0];
  const answers = await Promise.all(
    [1, 2, 3, 4, 5].map((i) => post('/api/runs/me/submissions', { level: 'T1', code: `${starter} // ${i}` }, token)),
  );
  assert.deepStrictEqual(answers.map((a) => a.status).sort(), [200, 429, 429, 429, 429]);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM submissions').get().n, 1);
});

test('a script cannot register endlessly', { skip }, async () => {
  const statuses = [];
  for (let i = 2; i <= 5; i++) statuses.push((await register(i)).status);
  assert.deepStrictEqual(statuses, [201, 201, 429, 429]);
});

test('guessing tokens gets blocked', async () => {
  const guess = () => fetch(`${base}/api/runs/me`, { headers: { Authorization: `Bearer stu_${'x'.repeat(43)}` } });
  const statuses = [];
  for (let i = 0; i < 21; i++) statuses.push((await guess()).status);
  assert.strictEqual(statuses[19], 401);
  assert.strictEqual(statuses[20], 429);
});
