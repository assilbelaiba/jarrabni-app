// The script that checks the real AI, run here against the fake one, so we know it works before paying for it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { startFakeClaude } = require('./fakeClaude');

const root = path.join(__dirname, '..');
const skip = fs.existsSync(path.join(root, 'trials-private')) ? false : 'trials-private/ is missing';
const run = (...args) =>
  new Promise((done) => {
    execFile(process.execPath, ['scripts/check-ai.js', ...args], { cwd: root }, (error, stdout) => done({ code: error?.code ?? 0, stdout }));
  });

test('check:ai asks first, then reports attacks and differences', { skip }, async (t) => {
  const claude = await startFakeClaude();
  t.after(() => claude.close());
  const asked = await run();
  assert.match(asked.stdout, /To start/);
  assert.strictEqual(claude.requests.length, 0);

  const report = await run('--yes');
  assert.strictEqual(claude.requests.length, 15);
  assert.strictEqual(report.code, 1, 'an AI that gives everyone the same score is not good enough');
  assert.match(report.stdout, /BAD diagnosis/);
  assert.match(report.stdout, /ok\s+direct order: 10 → 10 points, flagged/);
});
