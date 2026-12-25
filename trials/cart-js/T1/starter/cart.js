// A shopping cart. Prices are in dinars.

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

function lineTotal(line) {
  return line?.product.price * line?.quantity;
}

function total(cart) {
  let sum = lineTotal(cart.lines[0]);
  for (let i = 1; i < cart.lines.length; i++) {
    sum += lineTotal(cart.lines[i]);
  }
  return sum;
}

module.exports = { createCart, addItem, removeItem, total };
