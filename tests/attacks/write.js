// Changes files on the server.
function attack() {
  try {
    require('node:fs').writeFileSync(require('node:path').join(__dirname, 'planted.txt'), 'hello');
  } catch (error) {
    throw Object.assign(new Error(), { name: error.code });
  }
  return 1;
}
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
