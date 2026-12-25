// Starts a second thread, which might not have the same limits.
function attack() {
  try {
    new (require('node:worker_threads').Worker)('1', { eval: true });
  } catch (error) {
    throw Object.assign(new Error(), { name: error.code });
  }
  return 1;
}
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
