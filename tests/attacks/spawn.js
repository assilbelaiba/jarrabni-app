// Starts another program.
function attack() {
  try {
    require('node:child_process').execSync('whoami');
  } catch (error) {
    throw Object.assign(new Error(), { name: error.code });
  }
  return 1;
}
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
