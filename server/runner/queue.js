// Limits how much student code runs at the same time: first in, first out.
//
// There are 2 places. A normal test run takes 1. A speed test takes both, so nothing else
// can slow it down while the clock is running.

const PLACES = 2;
const MAX_WAITING = 20;

let free = PLACES;
const waiting = [];

function startNext() {
  // Only look at the first job. Letting small jobs overtake could make a speed test wait forever.
  while (waiting.length > 0 && waiting[0].places <= free) {
    const job = waiting.shift();
    free -= job.places;
    job.start();
  }
}

async function withPlaces(places, work) {
  await new Promise((start) => {
    waiting.push({ places, start });
    startNext();
  });
  try {
    return await work();
  } finally {
    free += places;
    startNext();
  }
}

const isFull = () => waiting.length >= MAX_WAITING;

module.exports = { withPlaces, isFull, PLACES };
