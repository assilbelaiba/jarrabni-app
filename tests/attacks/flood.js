// Prints 50 MB.
function attack() {
  const text = 'x'.repeat(1024 * 1024);
  for (let i = 0; i < 50; i++) require('node:fs').writeSync(1, text);
  return 1;
}
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
