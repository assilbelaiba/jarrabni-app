// Runs hostile files against the runner. Each attack must fail, and the parent must survive.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { createWorkFolder, deleteWorkFolder, deleteOldWorkFolders, runChild } = require('../server/runner/sandbox');

const functions = ['createCart', 'addItem', 'removeItem', 'applyCode', 'total'];

// Runs one attack file and returns everything the parent heard, plus the reason it stopped.
async function attack(name, timeoutMs = 5000) {
  const folder = createWorkFolder(fs.readFileSync(path.join(__dirname, 'attacks', name), 'utf8'));
  const messages = [];
  try {
    const reason = await runChild({
      folder,
      input: { mode: 'tests', functions, cases: [{ id: 'attack', products: {}, ops: [['total']] }] },
      timeoutMs,
      onMessage(message) {
        messages.push(message);
        return message.done === true;
      },
    });
    const planted = fs.existsSync(path.join(folder, 'planted.txt'));
    return { reason, messages, planted, answer: messages.find((m) => m.id === 'attack') };
  } finally {
    deleteWorkFolder(folder);
  }
}

test('cleaning up keeps the folders that are in use', () => {
  const folder = createWorkFolder('');
  deleteOldWorkFolders();
  assert.ok(fs.existsSync(folder));
  fs.utimesSync(folder, 0, 0); // pretend it is from 1970
  deleteOldWorkFolders();
  assert.ok(!fs.existsSync(folder));
});

test('attacks on the runner', { concurrency: 2 }, async (t) => {
  await Promise.all([
    t.test('an endless loop is killed', async () => {
      assert.strictEqual((await attack('loop.js', 1500)).reason, 'timeout');
    }),
    t.test('a file that never finishes loading is killed', async () => {
      const result = await attack('loop-while-loading.js', 1500);
      assert.strictEqual(result.reason, 'timeout');
      assert.deepStrictEqual(result.messages, []);
    }),
    t.test('a timer cannot keep the process alive', async () => {
      assert.strictEqual((await attack('async-loop.js')).reason, 'done');
    }),
    t.test('a memory bomb crashes alone', async () => {
      const result = await attack('heap-bomb.js', 10_000);
      assert.strictEqual(result.reason, 'exit');
      assert.strictEqual(result.answer, undefined);
    }),
    t.test('50 MB of output is cut off', async () => {
      assert.strictEqual((await attack('flood.js')).reason, 'output');
    }),
    t.test('starting a program is refused', async () => {
      assert.strictEqual((await attack('spawn.js')).answer.error, 'ERR_ACCESS_DENIED');
    }),
    t.test('starting a thread is refused', async () => {
      assert.strictEqual((await attack('worker.js')).answer.error, 'ERR_ACCESS_DENIED');
    }),
    t.test('files outside the work folder cannot be read', async () => {
      assert.deepStrictEqual((await attack('read-secrets.js')).answer, { id: 'attack', outputs: [0] });
    }),
    t.test('the environment holds no secrets', async () => {
      assert.deepStrictEqual((await attack('read-env.js')).answer, { id: 'attack', outputs: [0] });
    }),
    t.test('files cannot be written', async () => {
      const result = await attack('write.js');
      assert.strictEqual(result.answer.error, 'ERR_ACCESS_DENIED');
      assert.strictEqual(result.planted, false);
    }),
    t.test('nothing reaches the network', async () => {
      let visitors = 0;
      const listener = net.createServer((socket) => {
        visitors++;
        socket.destroy();
      });
      await new Promise((ready) => listener.listen(38123, '127.0.0.1', ready));
      await attack('net.js');
      listener.close();
      assert.strictEqual(visitors, 0);
    }),
    t.test('the server process cannot be killed', async () => {
      assert.strictEqual((await attack('kill-parent.js')).answer.error, 'Error');
    }),
    t.test('printed results are ignored', async () => {
      const result = await attack('fake-results.js');
      assert.strictEqual(result.reason, 'exit');
      assert.deepStrictEqual(result.messages, []);
    }),
  ]);
});
