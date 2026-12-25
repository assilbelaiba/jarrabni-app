const express = require('express');
const { trials, findOpenTrial } = require('../trials');

const router = express.Router();

// GET /api/trials: the list on the home page.
router.get('/', (req, res) => {
  const openTrials = [...trials.values()].filter((trial) => trial.isOpen);
  res.json(
    openTrials.map(({ slug, title, style, language, windowHours, summary }) => ({
      slug, title, style, language, windowHours, summary,
    })),
  );
});

// GET /api/trials/cart-js: the briefs and the files to download.
// Each field is named here on purpose. Sending the whole object would send the hidden tests too.
router.get('/:slug', (req, res) => {
  const trial = findOpenTrial(req.params.slug);
  if (!trial) return res.status(404).json({ error: 'not_found', message: 'There is no open trial at this address.' });

  const { slug, title, style, language, windowHours, summary } = trial;
  const levels = trial.levels.map((level) => ({
    code: level.code,
    kind: level.kind,
    title: level.title,
    maxPoints: level.maxPoints,
    maxTries: level.maxTries,
    brief: level.brief,
    starter: level.starter,
    sampleTests: level.sampleTests,
  }));
  res.json({ slug, title, style, language, windowHours, summary, levels });
});

module.exports = router;
