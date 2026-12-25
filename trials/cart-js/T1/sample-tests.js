// Run with: node sample-tests.js
const test = require('node:test');
const assert = require('node:assert');
// On your PC, cart.js sits next to this file.
const { createCart, addItem, total } = require(process.env.CART_FILE || './cart.js');

const mug = { id: 'mug', name: 'Mug', price: 12.5 };
const lamp = { id: 'lamp', name: 'Lamp', price: 40 };

test('an empty cart costs 0', () => {
  assert.strictEqual(total(createCart()), 0);
});

test('two mugs and a lamp cost 65', () => {
  const cart = createCart();
  addItem(cart, mug, 2);
  addItem(cart, lamp, 1);
  assert.strictEqual(total(cart), 65);
});
