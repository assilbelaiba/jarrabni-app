// This file runs in its OWN process, next to the student's code. Trust nothing here.
//
// It only turns inputs into outputs: it replays shopping steps on the student's cart and
// prints what came back. It never knows the expected answers. The parent compares.
//
// Input:  one line of JSON on stdin.
// Output: lines that start with a secret word (the nonce), so that anything the student's
//         code prints by itself is ignored.

// Replays one test case and returns every total and every applyCode answer.
function replay(cartModule, { products, ops }) {
  const outputs = [];
  let cart = cartModule.createCart();
  for (let i = 0; i < ops.length; i++) {
    const step = ops[i];
    if (step[0] === 'add') cartModule.addItem(cart, products[step[1]], step[2]);
    else if (step[0] === 'remove') cartModule.removeItem(cart, step[1]);
    else if (step[0] === 'code') outputs[outputs.length] = cartModule.applyCode(cart, step[1]);
    else if (step[0] === 'total') outputs[outputs.length] = cartModule.total(cart);
    else if (step[0] === 'newCart') cart = cartModule.createCart();
  }
  return outputs;
}

function main() {
  const fs = require('node:fs');
  const path = require('node:path');

  // Keep our own copies of these functions BEFORE the student's code loads,
  // because that code could replace them.
  const { readSync, writeSync } = fs;
  const { parse, stringify } = JSON;
  const { isFinite } = Number;
  const newBuffer = Buffer.alloc;
  const joinBuffers = Buffer.concat;
  const exit = process.reallyExit.bind(process);

  function readLine() {
    const parts = [];
    for (;;) {
      const chunk = newBuffer(65536);
      const size = readSync(0, chunk, 0, chunk.length, null);
      if (size === 0) break;
      parts.push(chunk.subarray(0, size));
      if (chunk[size - 1] === 10) break; // 10 is "\n": the line is complete
    }
    return joinBuffers(parts).toString('utf8');
  }

  const input = parse(readLine());
  const say = (message) => writeSync(1, `${input.nonce} ${stringify(message)}\n`);

  // JSON can't hold NaN, undefined or functions, so describe those with a word instead.
  function describe(value) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return isFinite(value) ? value : `${value}`;
    return `(${typeof value})`;
  }
  function describeAll(values) {
    const result = [];
    for (let i = 0; i < values.length; i++) result[i] = describe(values[i]);
    return result;
  }
  const errorName = (error) => (error instanceof Error ? `${error.name}` : 'Error').slice(0, 40);

  // The parent passes an empty environment, but Windows adds its own variables back
  // (the user's name, folders...). The student's code has no reason to see them.
  for (const name of Object.keys(process.env)) delete process.env[name];

  // A small obstacle, not a wall: Node's permissions don't stop a process from killing others.
  const blocked = () => {
    throw new Error('Not allowed here');
  };
  process.kill = blocked;
  process._debugProcess = blocked;

  // Nothing of the student's has run yet. Their time limit starts when the parent hears this.
  say({ ready: true });

  // Step 1: does the file load, and does it export the right functions?
  let cartModule;
  try {
    cartModule = require(path.join(process.cwd(), 'cart.js'));
  } catch (error) {
    // Loading happens before any test runs, so this message can't contain hidden inputs.
    say({ load: false, error: errorName(error), message: `${error?.message ?? ''}`.split('\n')[0].slice(0, 200) });
    exit(0);
  }
  const missing = input.functions.filter((name) => typeof cartModule?.[name] !== 'function');
  if (missing.length > 0) {
    say({ load: false, missing });
    exit(0);
  }
  say({ load: true });

  // Step 2, speed mode: wait for "go", so that starting Node isn't part of the measured time.
  if (input.mode === 'speed') {
    readLine();
    let answer;
    try {
      answer = { outputs: describeAll(replay(cartModule, input.cases[0])) };
    } catch (error) {
      answer = { error: errorName(error) };
    }
    say(answer);
    exit(0);
  }

  // Step 2, test mode: one line per test. An error in one test doesn't stop the others.
  for (let i = 0; i < input.cases.length; i++) {
    const testCase = input.cases[i];
    try {
      say({ id: testCase.id, outputs: describeAll(replay(cartModule, testCase)) });
    } catch (error) {
      say({ id: testCase.id, error: errorName(error) });
    }
  }
  say({ done: true });
  exit(0);
}

if (require.main === module) main();
else module.exports = { replay }; // The parent reuses replay() with the reference solution.
