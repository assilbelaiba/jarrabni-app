// Random carts for the hidden tests. The same seed always gives the same carts,
// so a run can be repeated later if a student asks about their score.

function createRandom(seed) {
  let state = seed >>> 0;

  // mulberry32: a small, well-known generator. Fine for test data, never for secrets.
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = (list) => list[int(0, list.length - 1)];

  // Builds one test case: a product list and the steps a customer takes.
  function cart({ products: productCount, steps, codes = [], customers = 1, millimes = false, maxPrice = 60 }) {
    const products = {};
    for (let i = 1; i <= productCount; i++) {
      const id = `p${i}`;
      // Simple prices end in .0 or .5. With millimes, any price such as 7.318 is possible.
      const price = millimes ? int(100, maxPrice * 1000) / 1000 : int(1, maxPrice * 2) / 2;
      products[id] = { id, name: `Product ${i}`, price };
    }
    const ids = Object.keys(products);
    const ops = [];
    for (let customer = 1; customer <= customers; customer++) {
      if (customer > 1) ops.push(['newCart']);
      for (let step = 0; step < steps; step++) {
        const dice = next();
        if (dice < 0.55) ops.push(['add', pick(ids), int(1, 4)]);
        else if (dice < 0.75) ops.push(['remove', pick(ids)]);
        else if (dice < 0.85 && codes.length > 0) ops.push(['code', pick(codes)]);
        else ops.push(['total']);
      }
      ops.push(['total']);
    }
    return { products, ops };
  }

  return { int, pick, cart };
}

module.exports = { createRandom };
