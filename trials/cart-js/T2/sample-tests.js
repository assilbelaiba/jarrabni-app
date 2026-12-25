// Run with: node sample-tests.js
const test = require('node:test');
const assert = require('node:assert');
// On your PC, cart.js sits next to this file.
const { createCart, addItem, applyCode, total } = require(process.env.CART_FILE || './cart.js');

// Two totals count as equal if they differ by less than half a millime.
function assertClose(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 0.0005, `expected ${expected}, got ${actual}`);
}

test('without a code, the normal price is charged', () => {
  const cart = createCart();
  addItem(cart, { id: 'mug', name: 'Mug', price: 12.5 }, 2);
  assertClose(total(cart), 25);
});

test('WELCOME10 takes 10% off', () => {
  const cart = createCart();
  addItem(cart, { id: 'lamp', name: 'Lamp', price: 40 }, 1);
  assert.strictEqual(applyCode(cart, 'WELCOME10'), true);
  assertClose(total(cart), 36);
});

test('an unknown code is refused', () => {
  assert.strictEqual(applyCode(createCart(), 'FREE'), false);
});
