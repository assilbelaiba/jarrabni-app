const express = require('express');
const { requireRun } = require('../auth');
const { createLimiter } = require('../rateLimit');
const { isFull } = require('../runner/queue');
const { runSubmission } = require('../runner/runTests');
const runs = require('../runs');
const { findOpenTrial, findLevel, canScore } = require('../trials');
const validate = require('../validate');

const router = express.Router();

// A whole class behind one school Wi-Fi shares an address. Raise both in .env for an event.
const registrations = createLimiter({
  limit: Number(process.env.REGISTRATIONS_PER_HOUR) || 20,
  windowMs: 60 * 60 * 1000,
});
const submissions = createLimiter({
  limit: Number(process.env.SUBMISSIONS_PER_MINUTE) || 10,
  windowMs: 60 * 1000,
});

// POST /api/runs: start a trial. Answers with the secret token, once.
router.post('/', registrations.middleware, (req, res) => {
  const trial = typeof req.body.trialSlug === 'string' ? findOpenTrial(req.body.trialSlug) : null;
  if (!trial) return res.status(404).json({ error: 'not_found', message: 'There is no open trial at this address.' });
  if (!canScore(trial)) {
    return res.status(503).json({ error: 'not_ready', message: 'This trial has no hidden tests on this server yet.' });
  }
  const student = validate.registration(req.body);
  res.status(201).json({ nickname: student.nickname, ...runs.startRun(trial.slug, student) });
});

// Everything below is about "me": the run that belongs to the token. No route takes a run id,
// so there is no id to change to reach someone else's run.
router.use('/me', requireRun);

// GET /api/runs/me: tries left, best results, saved texts.
router.get('/me', (req, res) => {
  res.json(runs.describeRun(req.run));
});

// POST /api/runs/me/submissions: test one level's code.
router.post('/me/submissions', submissions.middleware, async (req, res) => {
  const trial = findOpenTrial(req.run.slug);
  const level = trial && findLevel(trial, req.body.level);
  if (!level) throw new validate.InvalidField('level', 'Choose T1, T2 or T3.');
  const code = validate.code(req.body.code);
  if (isFull()) {
    return res.status(503).json({ error: 'busy', message: 'Many tests are waiting. Try again in a minute. No try was used.' });
  }

  const { id, triesLeft } = runs.openSubmission(req.run, level.code, code);
  let result;
  try {
    result = await runSubmission({ level, code });
    if (result.status === 'done') runs.saveResults(id, result);
  } finally {
    // Still marked as running? Then it was never scored, and the student gets the try back.
    runs.cancelSubmission.run(id);
  }

  if (result.status === 'invalid') {
    return res.status(422).json({ error: 'cannot_load', message: `${result.problem} No try was used.` });
  }
  // Counts only. Naming the failed tests would let students collect the hidden tests.
  res.json({ level: level.code, passed: result.passed, total: result.total, triesLeft });
});

// PUT /api/runs/me/explanations: saves the root cause and the three decisions as a draft.
router.put('/me/explanations', (req, res) => {
  runs.saveExplanations(req.run, validate.explanations(req.body));
  res.json({ saved: true });
});

// POST /api/runs/me/finish: locks the run and shows the results.
router.post('/me/finish', (req, res) => {
  const finishedAt = runs.finishRun(req.run);
  res.json(runs.describeRun({ ...req.run, finishedAt }));
});

module.exports = router;
