// Never stops.
function attack() {
  for (;;) {}
}
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
