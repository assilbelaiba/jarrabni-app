// Counts the environment variables it can see.
const attack = () => Object.keys(process.env).length;
module.exports = { createCart: () => ({}), addItem() {}, removeItem() {}, applyCode: () => true, total: attack };
