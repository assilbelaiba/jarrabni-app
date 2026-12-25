const express = require('express');
const { requireCompany } = require('../auth');
const { getCandidate, listCandidates, decide } = require('../company');
const { findOpenTrial, trials } = require('../trials');
const validate = require('../validate');

const router = express.Router();
router.use(requireCompany); // nothing below works without an access code

const notFound = (res, message) => res.status(404).json({ error: 'not_found', message });

// GET /api/company/me: who is signed in, and which trials there are.
router.get('/me', (req, res) => {
  const open = [...trials.values()].filter((trial) => trial.isOpen);
  res.json({ name: req.company.name, trials: open.map(({ slug, title }) => ({ slug, title })) });
});

// GET /api/company/candidates?trial=cart-js
router.get('/candidates', (req, res) => {
  const trial = typeof req.query.trial === 'string' ? findOpenTrial(req.query.trial) : null;
  if (!trial) return notFound(res, 'There is no open trial at this address.');
  res.json(listCandidates(trial.slug, req.company.id));
});

// A student who doesn't share, a run that isn't finished and an id that doesn't exist all get
// the same answer. Otherwise a company could find out who chose not to share.
function requireCandidate(req, res, next) {
  const runId = /^\d{1,9}$/.test(req.params.id) ? Number(req.params.id) : null;
  req.candidate = runId && getCandidate(runId, req.company.id);
  if (!req.candidate) return notFound(res, 'There is no candidate at this address.');
  next();
}

// GET /api/company/runs/12: everything about one candidate.
router.get('/runs/:id', requireCandidate, (req, res) => {
  res.json(req.candidate);
});

// PUT /api/company/runs/12/shortlist { status, note }: answers with the updated candidate.
router.put('/runs/:id/shortlist', requireCandidate, (req, res) => {
  decide(req.candidate.runId, req.company.id, validate.shortlist(req.body));
  res.json(getCandidate(req.candidate.runId, req.company.id));
});

module.exports = router;
