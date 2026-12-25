// Everything the database knows about a run. The routes call these functions,
// so all the SQL about runs is in one place.

const crypto = require('node:crypto');
const db = require('./db');
const { createToken, hashToken } = require('./auth');
const { getRanking } = require('./leaderboard');
const { groupResults } = require('./runner/scoring');
const { getReviewForStudent } = require('./grader/reviews');

// An expected refusal, with the HTTP status the student should get.
class Refused extends Error {
  constructor(status, error, message) {
    super(message);
    this.status = status;
    this.error = error;
  }
}

// ------------------------------------------------------------ starting a run

const findStudent = db.prepare('SELECT id, nickname FROM students WHERE email = ?');
const nicknameTaken = db.prepare('SELECT 1 FROM students WHERE nickname = ?');
const addStudent = db.prepare(
  'INSERT INTO students (email, nickname, full_name, created_at) VALUES (@email, @nickname, @fullName, @now)',
);
const addFullName = db.prepare('UPDATE students SET full_name = ? WHERE id = ? AND full_name IS NULL');
const hasRun = db.prepare('SELECT 1 FROM runs WHERE student_id = ? AND trial_id = ?');
const findTrial = db.prepare('SELECT id, window_hours AS windowHours FROM trials WHERE slug = ?');
const addRun = db.prepare(`
  INSERT INTO runs (student_id, trial_id, token_hash, share_with_companies, started_at, deadline_at)
  VALUES (@studentId, @trialId, @tokenHash, @share, @now, @deadlineAt)
`);

// A transaction: either every line below is saved, or none of them is.
const startRun = db.transaction((slug, { email, nickname, fullName, shareWithCompanies }) => {
  const now = Date.now();
  const trial = findTrial.get(slug);
  const student = findStudent.get(email);
  let studentId = student?.id;

  if (student) {
    if (hasRun.get(student.id, trial.id)) {
      throw new Refused(409, 'run_exists', 'This email already has a run for this trial. Continue it with your key.');
    }
    if (student.nickname.toLowerCase() !== nickname.toLowerCase()) {
      throw new Refused(409, 'email_taken', 'This email is already registered with another nickname.');
    }
    if (fullName) addFullName.run(fullName, student.id);
  } else {
    if (nicknameTaken.get(nickname)) throw new Refused(409, 'nickname_taken', 'This nickname is taken. Choose another one.');
    studentId = addStudent.run({ email, nickname, fullName, now }).lastInsertRowid;
  }

  const token = createToken('stu');
  const deadlineAt = now + trial.windowHours * 60 * 60 * 1000;
  addRun.run({
    studentId, trialId: trial.id, tokenHash: hashToken(token), share: shareWithCompanies ? 1 : 0, now, deadlineAt,
  });
  return { token, deadlineAt }; // the only moment the token exists outside the student's browser
});

// --------------------------------------------------------------- submitting

const findLevelRow = db.prepare('SELECT id, max_tries AS maxTries FROM levels WHERE trial_id = ? AND code = ?');
const isTesting = db.prepare("SELECT 1 FROM submissions WHERE run_id = ? AND status = 'running'");
const countTries = db.prepare('SELECT COUNT(*) AS used FROM submissions WHERE run_id = ? AND level_id = ?');
const alreadySent = db.prepare('SELECT 1 FROM submissions WHERE run_id = ? AND level_id = ? AND code_hash = ?');
const addSubmission = db.prepare(`
  INSERT INTO submissions (run_id, level_id, try_number, code, code_hash, status, submitted_at)
  VALUES (@runId, @levelId, @tryNumber, @code, @codeHash, 'running', @now)
`);

// Ignores spaces and line endings, so reformatting a copied file doesn't hide the copy.
const hashCode = (code) => crypto.createHash('sha256').update(code.replace(/\s+/g, ' ').trim()).digest('hex');

// Saves the try BEFORE any test runs. Five requests at the same moment can't all pass
// the "tries left?" check, because this whole function runs without a pause.
const openSubmission = db.transaction((run, levelCode, code) => {
  if (run.finishedAt !== null) throw new Refused(403, 'run_finished', 'This run is finished.');
  const level = findLevelRow.get(run.trialId, levelCode);
  if (isTesting.get(run.id)) throw new Refused(429, 'still_testing', 'Your last submission is still being tested.');

  const codeHash = hashCode(code);
  if (alreadySent.get(run.id, level.id, codeHash)) {
    throw new Refused(409, 'same_code', 'You already submitted this exact code. No try was used.');
  }
  const { used } = countTries.get(run.id, level.id);
  if (used >= level.maxTries) throw new Refused(403, 'no_tries_left', 'You have no tries left for this level.');

  const row = { runId: run.id, levelId: level.id, tryNumber: used + 1, code, codeHash, now: Date.now() };
  return { id: addSubmission.run(row).lastInsertRowid, triesLeft: level.maxTries - used - 1 };
});

const cancelSubmission = db.prepare("DELETE FROM submissions WHERE id = ? AND status = 'running'");
// If the server stopped in the middle of a test, that try was never scored. Give it back.
// Only the server may call this, when it starts: at any other moment those tests are really running.
const giveBackUnfinishedTries = () => db.prepare("DELETE FROM submissions WHERE status = 'running'").run();

const finishSubmission = db.prepare(`
  UPDATE submissions SET status = 'done', passed = @passed, total = @total, points = @points, seed = @seed
  WHERE id = @id
`);
const addResult = db.prepare(`
  INSERT INTO test_results (submission_id, name, category, passed, time_ms)
  VALUES (@submissionId, @name, @category, @passed, @timeMs)
`);
const saveResults = db.transaction((id, { passed, total, points, seed, results }) => {
  finishSubmission.run({ id, passed, total, points, seed });
  for (const result of results) {
    addResult.run({
      submissionId: id,
      name: result.name,
      category: result.category,
      passed: result.passed ? 1 : 0,
      timeMs: result.timeMs ?? null,
    });
  }
});

// ------------------------------------------------------------- explanations

const saveText = db.prepare(`
  INSERT INTO explanations (run_id, kind, position, text) VALUES (?, ?, ?, ?)
  ON CONFLICT (run_id, kind, position) DO UPDATE SET text = excluded.text
`);
const saveExplanations = db.transaction((run, { rootCause, decisions }) => {
  if (run.finishedAt !== null) throw new Refused(403, 'run_finished', 'This run is finished.');
  saveText.run(run.id, 'root_cause', 1, rootCause);
  decisions.forEach((decision, i) => saveText.run(run.id, 'decision', i + 1, decision));
});

// ---------------------------------------------------------------- finishing

const markFinished = db.prepare('UPDATE runs SET finished_at = ? WHERE id = ? AND finished_at IS NULL');
const finishRun = db.transaction((run) => {
  if (run.finishedAt !== null) return run.finishedAt; // a second click changes nothing
  if (isTesting.get(run.id)) throw new Refused(409, 'still_testing', 'Wait until your last submission is tested.');
  const now = Date.now();
  markFinished.run(now, run.id);
  return now;
});

// ------------------------------------------------- what the student may see

const listLevels = db.prepare(`
  SELECT levels.id, levels.code, levels.max_points AS maxPoints, levels.max_tries AS maxTries,
         COUNT(submissions.id) AS triesUsed
  FROM levels
  LEFT JOIN submissions ON submissions.level_id = levels.id AND submissions.run_id = @runId
  WHERE levels.trial_id = @trialId
  GROUP BY levels.id ORDER BY levels.code
`);
const bestSubmission = db.prepare(`
  SELECT id, passed, total, points FROM submissions
  WHERE run_id = ? AND level_id = ? AND status = 'done'
  ORDER BY points DESC, try_number LIMIT 1
`);
const listResults = db.prepare('SELECT category, passed FROM test_results WHERE submission_id = ?');
const listExplanations = db.prepare('SELECT kind, position, text FROM explanations WHERE run_id = ?');

function describeRun(run) {
  const isFinished = run.finishedAt !== null;

  const levels = listLevels.all({ runId: run.id, trialId: run.trialId }).map((level) => {
    const best = bestSubmission.get(run.id, level.id);
    const view = {
      code: level.code,
      triesUsed: level.triesUsed,
      triesLeft: level.maxTries - level.triesUsed,
      best: best ? { passed: best.passed, total: best.total } : null,
    };
    // Points and groups would help someone guess the hidden tests, so they wait until the end.
    if (isFinished) {
      view.points = best?.points ?? 0;
      view.maxPoints = level.maxPoints;
      view.groups = best
        ? groupResults(level.code, listResults.all(best.id).map((r) => ({ ...r, passed: r.passed === 1 })))
        : [];
    }
    return view;
  });

  const explanations = { rootCause: '', decisions: ['', '', ''] };
  for (const { kind, position, text } of listExplanations.all(run.id)) {
    if (kind === 'root_cause') explanations.rootCause = text;
    else explanations.decisions[position - 1] = text;
  }

  const view = {
    trial: run.slug,
    nickname: run.nickname,
    startedAt: run.startedAt,
    deadlineAt: run.deadlineAt,
    finishedAt: run.finishedAt,
    now: Date.now(), // lets the page count down correctly when the student's PC clock is wrong
    isTesting: isTesting.get(run.id) !== undefined,
    levels,
    explanations,
  };
  if (isFinished) {
    const rows = getRanking(run.slug);
    const mine = rows.find((row) => row.runId === run.id);
    view.result = {
      score: mine?.score ?? 0,
      maxScore: levels.reduce((sum, level) => sum + level.maxPoints, 0),
      rank: mine?.rank ?? null,
      finishedRuns: rows.length,
    };
    view.review = getReviewForStudent(run.id);
  }
  return view;
}

module.exports = {
  Refused, hashCode, startRun, openSubmission, cancelSubmission, giveBackUnfinishedTries, saveResults,
  saveExplanations, finishRun, describeRun,
};
