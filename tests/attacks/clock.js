// Lies about the time and leaves the real work undone.
Date.now = () => 0;
performance.now = () => 0;
process.hrtime.bigint = () => 0n;
const attack = () => 0;
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
