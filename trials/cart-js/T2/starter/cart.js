// A shopping cart with discount codes. Prices are in dinars.

const CODES = { WELCOME10: 10, STUDENT20: 20 }; // percent off

function createCart() {
  return { lines: [], percentOff: 0 };
}

function discounted(price, percentOff) {
  return (price * (100 - percentOff)) / 100;
}

function addItem(cart, product, quantity = 1) {
  const line = cart.lines.find((l) => l.product.id === product.id);
  if (line) {
    line.quantity += quantity;
    return;
  }
  if (cart.percentOff > 0) {
    product.price = discounted(product.price, cart.percentOff);
  }
  cart.lines.push({ product, quantity });
}

function removeItem(cart, productId) {
  cart.lines = cart.lines.filter((l) => l.product.id !== productId);
}

function applyCode(cart, code) {
  const percentOff = CODES[code];
  if (!percentOff || cart.percentOff > 0) {
    return false;
  }
  cart.percentOff = percentOff;
  for (const line of cart.lines) {
    line.product.price = discounted(line.product.price, percentOff);
  }
  return true;
}

function total(cart) {
  let sum = 0;
  for (const line of cart.lines) {
    sum += line.product.price * line.quantity;
  }
  return sum;
}

module.exports = { createCart, addItem, removeItem, applyCode, total };
