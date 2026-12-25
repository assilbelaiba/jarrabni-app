// A shopping cart without any discounts yet. Prices are in dinars.
// You may change everything in this file except the five function names.

function createCart() {
  return { lines: [] };
}

function addItem(cart, product, quantity = 1) {
  const line = cart.lines.find((l) => l.product.id === product.id);
  if (line) {
    line.quantity += quantity;
  } else {
    cart.lines.push({ product, quantity });
  }
}

function removeItem(cart, productId) {
  cart.lines = cart.lines.filter((l) => l.product.id !== productId);
}

function applyCode(cart, code) {
  return false; // TODO
}

function total(cart) {
  let sum = 0;
  for (const line of cart.lines) {
    sum += line.product.price * line.quantity;
  }
  return sum; // TODO: discounts
}

module.exports = { createCart, addItem, removeItem, applyCode, total };
