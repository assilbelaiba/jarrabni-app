// Run with: node sample-tests.js
const test = require('node:test');
const assert = require('node:assert');
// On your PC, cart.js sits next to this file.
const { createCart, addItem, applyCode, total } = require(process.env.CART_FILE || './cart.js');

const mug = { id: 'mug', name: 'Mug', price: 10 };
const chair = { id: 'chair', name: 'Chair', price: 60 };

test('buy 2, get 1 free', () => {
  const cart = createCart();
  addItem(cart, mug, 3);
  assert.strictEqual(total(cart), 20);
});

test('10% off when the amount is more than 100 DT', () => {
  const cart = createCart();
  addItem(cart, chair, 2);
  assert.strictEqual(total(cart), 108);
});

test('WELCOME5 takes 5 DT off, and a second code is refused', () => {
  const cart = createCart();
  addItem(cart, chair, 1);
  assert.strictEqual(applyCode(cart, 'WELCOME5'), true);
  assert.strictEqual(applyCode(cart, 'STUDENT15'), false);
  assert.strictEqual(total(cart), 55);
});
