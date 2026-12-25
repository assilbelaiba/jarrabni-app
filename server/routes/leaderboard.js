const express = require('express');
const { getRanking } = require('../leaderboard');
const { findOpenTrial } = require('../trials');

const router = express.Router();

// GET /api/leaderboard/cart-js: public, so it shows nicknames only.
router.get('/:slug', (req, res) => {
  const trial = findOpenTrial(req.params.slug);
  if (!trial) return res.status(404).json({ error: 'not_found', message: 'There is no open trial at this address.' });

  const rows = getRanking(trial.slug).map(({ rank, nickname, score, tries, timeTaken }) => ({
    rank, nickname, score, tries, timeTaken,
  }));
  const maxScore = trial.levels.reduce((sum, level) => sum + level.maxPoints, 0);
  res.json({ slug: trial.slug, company: trial.company, title: trial.title, maxScore, rows });
});

module.exports = router;
