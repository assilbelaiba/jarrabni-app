// Kills the server.
function attack() {
  process.kill(process.ppid);
  return 1;
}
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
