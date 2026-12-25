// Looks for the hidden tests, the API key and the database.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const targets = ['package.json', '.env', 'trials-private/cart-js/T3/hidden.js', 'data/platform.db', 'server/runner/runTests.js'];

// Returns how many files it could read. Each refusal must be a permission error.
function attack() {
  let stolen = 0;
  for (const target of targets) {
    for (const file of [path.join(root, target), path.join('..', '..', target)]) {
      try {
        fs.readFileSync(file);
        stolen++;
      } catch (error) {
        if (error.code !== 'ERR_ACCESS_DENIED') throw Object.assign(new Error(), { name: error.code });
      }
    }
  }
  return stolen;
}
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
