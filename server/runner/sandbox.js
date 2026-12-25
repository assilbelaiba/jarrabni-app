// Starts the child process with every limit we can set on it.
//
// These limits are seat belts, not walls: good enough for people you trust, on your own PC.
// Before strangers submit code, this file must be replaced by a Docker version
// (measured while building the runner).

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const CHILD_FILE = path.join(__dirname, 'child.cjs');
const TMP_FOLDER = path.join(__dirname, '..', '..', 'tmp');
const MAX_STDOUT = 1024 * 1024; // 1 MB
const MAX_STDERR = 64 * 1024; // 64 KB
const MEMORY_MB = 128;
const START_TIMEOUT_MS = 30_000; // starting Node takes 0.1 s, but a busy PC can need much longer

if (Number(process.versions.node.split('.')[0]) < 25) {
  throw new Error('The runner needs Node 25 or newer: older versions cannot block the network.');
}

// Writes the student's code into its own new folder and returns the folder's path.
function createWorkFolder(code) {
  const folder = path.join(TMP_FOLDER, crypto.randomUUID());
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'cart.js'), code);
  fs.writeFileSync(path.join(folder, 'package.json'), '{"type":"commonjs"}');
  return folder;
}

function deleteWorkFolder(folder) {
  // Windows can hold a file for a moment after a process dies, so retry.
  fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}

// A crash can leave folders behind. Called once when the server starts.
// Recent folders stay: another process, such as "npm test", may be using them right now.
function deleteOldWorkFolders(now = Date.now()) {
  if (!fs.existsSync(TMP_FOLDER)) return;
  for (const name of fs.readdirSync(TMP_FOLDER)) {
    const folder = path.join(TMP_FOLDER, name);
    const age = now - (fs.statSync(folder, { throwIfNoEntry: false })?.mtimeMs ?? now);
    if (age > 60 * 60 * 1000) deleteWorkFolder(folder);
  }
}

// Runs the child and calls onMessage for each line it sends.
// Resolves with the reason it stopped: 'done', 'timeout', 'output' or 'exit'.
// Rejects if the child never got ready. That is our problem, so the student must not lose a try.
function runChild({ folder, input, timeoutMs, onMessage, lowPriority = true }) {
  return new Promise((resolve, reject) => {
    const nonce = crypto.randomBytes(16).toString('hex');
    const child = spawn(
      process.execPath,
      [
        '--permission', // no files, network, processes or threads...
        `--allow-fs-read=${folder}`, // ...except reading this one folder
        `--max-old-space-size=${MEMORY_MB}`,
        CHILD_FILE,
      ],
      { cwd: folder, env: {}, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
    );

    if (lowPriority) {
      try {
        // The website stays quick while student code runs.
        os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
      } catch {
        // The child may already have ended. Its priority no longer matters.
      }
    }

    let reason = null;
    function stop(why) {
      if (reason) return;
      reason = why;
      child.kill('SIGKILL');
    }

    let isReady = false; // false until the child has started and the student's time begins
    let timer = setTimeout(() => stop('timeout'), START_TIMEOUT_MS);

    let received = 0;
    let unfinished = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text) => {
      if (reason) return;
      received += Buffer.byteLength(text);
      if (received > MAX_STDOUT) return stop('output');

      const lines = (unfinished + text).split('\n');
      unfinished = lines.pop();
      for (const line of lines) {
        if (!line.startsWith(`${nonce} `)) continue; // printed by the student's code
        let message;
        try {
          message = JSON.parse(line.slice(nonce.length + 1));
        } catch {
          continue;
        }
        if (!isReady) {
          isReady = true;
          clearTimeout(timer);
          timer = setTimeout(() => stop('timeout'), timeoutMs);
          continue;
        }
        const isLast = onMessage(message, {
          send: (value) => child.stdin.write(value),
          // The speed test restarts the clock once the child is ready.
          restartTimer: (ms) => {
            clearTimeout(timer);
            timer = setTimeout(() => stop('timeout'), ms);
          },
        });
        if (isLast) return stop('done');
      }
    });

    let errorBytes = 0;
    child.stderr.on('data', (chunk) => {
      errorBytes += chunk.length;
      if (errorBytes > MAX_STDERR) stop('output');
    });

    child.stdin.on('error', () => {}); // the child may stop before it has read everything
    child.on('error', () => stop('exit'));
    child.on('close', () => {
      clearTimeout(timer);
      if (isReady) resolve(reason ?? 'exit');
      else reject(new Error(`The runner could not start a test process (${reason ?? 'exit'})`));
    });

    child.stdin.write(`${JSON.stringify({ ...input, nonce })}\n`);
  });
}

module.exports = { createWorkFolder, deleteWorkFolder, deleteOldWorkFolders, runChild };
