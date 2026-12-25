// Turns test results into points. Each category is worth a fixed number of points, and
// you get the share you passed: 3 of 4 tests in a 20-point category give 15 points.
// So a category with many small tests can't outweigh an important one.

const CATEGORIES = {
  T1: [
    { id: 'fix', label: 'The bug is fixed', points: 6 },
    { id: 'regression', label: 'Normal carts still work', points: 4 },
  ],
  T2: [
    { id: 'bug', label: 'The bug is gone', points: 20 },
    { id: 'regression', label: 'Everything else still works', points: 10 },
  ],
  T3: [
    { id: 'rules', label: 'Rules', points: 20 },
    { id: 'edge', label: 'Edge cases', points: 15 },
    { id: 'random', label: 'Random carts', points: 10 },
    { id: 'speed', label: 'Speed', points: 15 },
  ],
};

const oneDecimal = (number) => Math.round(number * 10) / 10;

// results: [{ name, category, passed, share }]. share is only used by the speed test,
// which can earn half of its points.
function scoreLevel(levelCode, results) {
  let points = 0;
  for (const category of CATEGORIES[levelCode]) {
    const tests = results.filter((result) => result.category === category.id);
    if (tests.length === 0) continue;
    const earned = tests.reduce((sum, test) => sum + (test.share ?? (test.passed ? 1 : 0)), 0);
    points += (category.points * earned) / tests.length;
  }
  return {
    passed: results.filter((result) => result.passed).length,
    total: results.length,
    points: oneDecimal(points),
  };
}

// For students after they finish: "Rules 4/4", never the names of the tests.
function groupResults(levelCode, results) {
  return CATEGORIES[levelCode].map((category) => {
    const tests = results.filter((result) => result.category === category.id);
    return {
      id: category.id,
      label: category.label,
      passed: tests.filter((test) => test.passed).length,
      total: tests.length,
    };
  });
}

module.exports = { CATEGORIES, scoreLevel, groupResults };
