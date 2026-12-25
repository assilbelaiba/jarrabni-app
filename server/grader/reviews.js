// Decides which runs need an AI review, asks for them one by one in the background, and stores them.
// A student never waits for this, and the platform works without it.

const crypto = require('node:crypto');
const db = require('../db');
const { trials } = require('../trials');
const { groupResults } = require('../runner/scoring');
const { CRITERIA, MAX_SCORE, RUBRIC_VERSION, model, grade, isSetupProblem } = require('./grade');

const MINUTE = 60_000;
const WAIT_AFTER_ERROR = [1 * MINUTE, 5 * MINUTE]; // then a third try, then a person has to read it
const isEnabled = () => /^sk-/.test(process.env.ANTHROPIC_API_KEY ?? '');
const dailyLimit = () => Number(process.env.AI_DAILY_LIMIT ?? 50);

// --------------------------------------------------- what the AI gets to see

const listExplanations = db.prepare('SELECT kind, position, text FROM explanations WHERE run_id = ?');
const bestSubmission = db.prepare(`
  SELECT submissions.id, submissions.code FROM submissions
  JOIN levels ON levels.id = submissions.level_id
  WHERE run_id = ? AND levels.code = ? AND status = 'done'
  ORDER BY points DESC, try_number LIMIT 1
`);
const listResults = db.prepare('SELECT category, passed FROM test_results WHERE submission_id = ?');

// Students sometimes sign their code. Names and emails stay with us.
function removePersonalData(text, { email, fullName }) {
  let clean = text;
  for (const secret of [email, fullName]) {
    if (secret) clean = clean.replace(new RegExp(RegExp.escape(secret), 'giu'), '[removed]');
  }
  return clean;
}

function collectWork(run) {
  const work = { rootCause: '', decisions: ['', '', ''], code: '', results: [] };
  for (const { kind, position, text } of listExplanations.all(run.id)) {
    if (kind === 'root_cause') work.rootCause = removePersonalData(text, run);
    else work.decisions[position - 1] = removePersonalData(text, run);
  }
  for (const level of ['T2', 'T3']) {
    const best = bestSubmission.get(run.id, level);
    if (!best) continue;
    if (level === 'T3') work.code = removePersonalData(best.code, run);
    const tests = listResults.all(best.id).map((r) => ({ ...r, passed: r.passed === 1 }));
    work.results.push(...groupResults(level, tests).map((group) => ({ level, ...group })));
  }
  return work;
}

function findAssignment(slug) {
  const levels = trials.get(slug)?.levels ?? [];
  const [t2, t3] = ['T2', 'T3'].map((code) => levels.find((level) => level.code === code));
  if (!t2?.hidden?.rootCause || !t3) return null; // trials-private/ is missing
  return { briefs: [t2.brief, t3.brief], rootCause: t2.hidden.rootCause };
}

// --------------------------------------------------------------- the queue

// Finished runs that have no review yet, or whose waiting time after an error is over.
const findNext = db.prepare(`
  SELECT runs.id, trials.slug, students.email, students.full_name AS fullName,
         COALESCE(ai_reviews.attempts, 0) AS attempts
  FROM runs
  JOIN students ON students.id = runs.student_id
  JOIN trials ON trials.id = runs.trial_id
  LEFT JOIN ai_reviews ON ai_reviews.run_id = runs.id
  WHERE (runs.finished_at IS NOT NULL OR runs.deadline_at <= @now)
    AND (ai_reviews.run_id IS NULL OR (ai_reviews.status = 'pending' AND ai_reviews.next_try_at <= @now))
    AND NOT EXISTS (SELECT 1 FROM submissions WHERE run_id = runs.id AND status = 'running')
  ORDER BY COALESCE(runs.finished_at, runs.deadline_at) LIMIT 1
`);
const findSameInput = db.prepare(`
  SELECT result_json AS resultJson, score, model FROM ai_reviews
  WHERE input_hash = ? AND status = 'done' AND run_id <> ? LIMIT 1
`);
// The run can disappear while we wait for the AI, if the student's data is deleted.
// Then there is nothing to insert, and nothing is saved.
const save = db.prepare(`
  INSERT INTO ai_reviews (run_id, status, attempts, next_try_at, error, input_hash, rubric_version, model,
                          result_json, score, graded_at)
  SELECT id, @status, @attempts, @nextTryAt, @error, @inputHash, '${RUBRIC_VERSION}', @model, @resultJson, @score, @now
  FROM runs WHERE id = @runId
  ON CONFLICT (run_id) DO UPDATE SET
    status = excluded.status, attempts = excluded.attempts, next_try_at = excluded.next_try_at,
    error = excluded.error, input_hash = excluded.input_hash, rubric_version = excluded.rubric_version,
    model = excluded.model, result_json = excluded.result_json, score = excluded.score, graded_at = excluded.graded_at
`);
const saveReview = (values) =>
  save.run({
    nextTryAt: null, error: null, inputHash: null, model: null, resultJson: null, score: null, now: Date.now(), ...values,
  });

const today = () => new Date().toISOString().slice(0, 10);
const countCalls = db.prepare('SELECT calls FROM ai_usage WHERE day = ?');
const addCall = db.prepare(
  'INSERT INTO ai_usage (day, calls) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET calls = calls + 1',
);
const isOverLimit = () => (countCalls.get(today())?.calls ?? 0) >= dailyLimit();

let pausedUntil = 0;

function nothingWritten() {
  const criteria = CRITERIA.map(({ id }) => ({ id, score: 0, evidence: '', reason: 'The student wrote nothing.' }));
  return { criteria, flags: [], summary: 'The student explained neither the bug nor any decision.', questions: [] };
}

// Reviews one run. Returns false when there is nothing to do right now.
async function reviewNext() {
  if (!isEnabled() || Date.now() < pausedUntil) return false;
  const run = findNext.get({ now: Date.now() });
  if (!run) return false;

  const work = collectWork(run);
  if ([work.rootCause, ...work.decisions].every((text) => text === '')) {
    saveReview({ runId: run.id, status: 'done', attempts: 0, resultJson: JSON.stringify(nothingWritten()), score: 0 });
    return true;
  }

  const inputHash = crypto.createHash('sha256').update(JSON.stringify([RUBRIC_VERSION, model(), run.slug, work])).digest('hex');
  const same = findSameInput.get(inputHash, run.id);
  if (same) {
    saveReview({ runId: run.id, status: 'done', attempts: 0, inputHash, ...same });
    return true;
  }

  const assignment = findAssignment(run.slug);
  if (!assignment || isOverLimit()) return false;

  const attempts = run.attempts + 1;
  addCall.run(today());
  try {
    const { model: usedModel, usage, ...result } = await grade(assignment, work);
    const score = result.criteria.reduce((sum, criterion) => sum + criterion.score, 0);
    saveReview({ runId: run.id, status: 'done', attempts, inputHash, model: usedModel, resultJson: JSON.stringify(result), score });
    console.log(`AI review of run ${run.id}: ${usage.input_tokens} tokens in, ${usage.output_tokens} out`);
  } catch (error) {
    if (isSetupProblem(error)) {
      pausedUntil = Date.now() + 10 * MINUTE;
      console.error(`AI reviews are paused for 10 minutes. Check ANTHROPIC_API_KEY, AI_MODEL and your credit. (${error.status})`);
      return false;
    }
    const wait = WAIT_AFTER_ERROR[attempts - 1];
    console.error(`AI review of run ${run.id} failed, try ${attempts}: ${error.message}`);
    saveReview({
      runId: run.id, attempts, inputHash, error: error.message.slice(0, 500),
      status: wait ? 'pending' : 'failed', nextTryAt: wait ? Date.now() + wait : null,
    });
  }
  return true;
}

let isWorking = false;
async function emptyQueue() {
  if (isWorking) return; // one review at a time
  isWorking = true;
  try {
    while (await reviewNext());
  } catch (error) {
    console.error(error);
  } finally {
    isWorking = false;
  }
}

function start() {
  console.log(isEnabled() ? `AI reviews are on (${model()}, at most ${dailyLimit()} a day)` : 'AI reviews are off: no ANTHROPIC_API_KEY');
  setInterval(emptyQueue, 30_000).unref();
  emptyQueue();
}

// ------------------------------------------------------- reading the result

const findReview = db.prepare('SELECT status, model, result_json AS resultJson, score FROM ai_reviews WHERE run_id = ?');

// status: done, pending (on its way), failed (a person has to read the texts) or skipped (no AI here).
function getReview(runId) {
  const row = findReview.get(runId);
  if (row?.status === 'done') {
    const { criteria, ...rest } = JSON.parse(row.resultJson);
    const labels = new Map(CRITERIA.map(({ id, label }) => [id, label]));
    return {
      status: 'done', score: row.score, maxScore: MAX_SCORE, model: row.model, ...rest,
      criteria: criteria.map((criterion) => ({ ...criterion, label: labels.get(criterion.id), maxScore: 3 })),
    };
  }
  if (row?.status === 'failed') return { status: 'failed' };
  return { status: isEnabled() ? 'pending' : 'skipped' };
}

// Students see their scores only. The reasons could give away the T2 bug, and the trial stays open for others.
function getReviewForStudent(runId) {
  const { status, score, maxScore, criteria } = getReview(runId);
  if (status !== 'done') return { status };
  return { status, score, maxScore, criteria: criteria.map(({ label, score, maxScore }) => ({ label, score, maxScore })) };
}

module.exports = { start, reviewNext, getReview, getReviewForStudent, collectWork, findAssignment };
