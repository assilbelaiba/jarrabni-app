// What a company may see. Two rules apply to every query here:
//   1. only students who chose to share, and only once their run is finished
//   2. the email stays hidden until the company shortlists the student

const db = require('./db');
const { createToken, hashToken } = require('./auth');
const { getFlags } = require('./flags');
const { getReview } = require('./grader/reviews');
const { getRanking } = require('./leaderboard');
const { groupResults } = require('./runner/scoring');
const { trials } = require('./trials');

// ----------------------------------------------------------- access codes

const addCompany = db.prepare('INSERT INTO companies (name, access_code_hash, created_at) VALUES (?, ?, ?)');
const changeCode = db.prepare('UPDATE companies SET access_code_hash = ? WHERE name = ?');

function createCompany(name) {
  const code = createToken('com');
  addCompany.run(name, hashToken(code), Date.now());
  return code; // shown once, like the students' key
}

// The old code stops working at once. Returns null if there is no such company.
function replaceCode(name) {
  const code = createToken('com');
  return changeCode.run(hashToken(code), name).changes === 1 ? code : null;
}

// -------------------------------------------------------------- candidates

const findStudent = db.prepare(`
  SELECT students.full_name AS fullName, students.email, trials.slug,
         shortlist.status, COALESCE(shortlist.note, '') AS note
  FROM runs
  JOIN students ON students.id = runs.student_id
  JOIN trials ON trials.id = runs.trial_id
  LEFT JOIN shortlist ON shortlist.run_id = runs.id AND shortlist.company_id = @companyId
  WHERE runs.id = @runId AND runs.share_with_companies = 1
`);
const listTries = db.prepare(`
  SELECT submissions.id, levels.code AS level, try_number AS tryNumber, submissions.code,
         passed, total, points, submitted_at - runs.started_at AS after
  FROM submissions
  JOIN levels ON levels.id = submissions.level_id
  JOIN runs ON runs.id = submissions.run_id
  WHERE run_id = ? AND status = 'done'
  ORDER BY levels.code, try_number
`);
const listResults = db.prepare('SELECT category, passed FROM test_results WHERE submission_id = ?');
const listExplanations = db.prepare('SELECT kind, position, text FROM explanations WHERE run_id = ?');

// "Not attempted" and "0 points" mean different things, so points is null when nothing was sent.
function listLevels(runId, slug) {
  const tries = listTries.all(runId);
  return trials.get(slug).levels.map(({ code, title, maxPoints }) => {
    const mine = tries.filter((row) => row.level === code);
    const best = mine.reduce((top, row) => (top === null || row.points > top.points ? row : top), null);
    return { code, title, maxPoints, points: best?.points ?? null, best, tries: mine };
  });
}

function describe(row, companyId) {
  const student = findStudent.get({ runId: row.runId, companyId });
  if (!student) return null; // this student doesn't share
  const review = getReview(row.runId);
  return {
    student,
    review,
    levels: listLevels(row.runId, student.slug),
    summary: {
      runId: row.runId, rank: row.rank, nickname: row.nickname, fullName: student.fullName,
      score: row.score, tries: row.tries, timeTaken: row.timeTaken, status: student.status,
      flags: getFlags({ runId: row.runId, slug: student.slug, review }),
    },
  };
}

function listCandidates(slug, companyId) {
  return getRanking(slug).map((row) => describe(row, companyId)).filter(Boolean).map(({ summary, review, levels }) => ({
    ...summary,
    levels: levels.map(({ code, points, maxPoints }) => ({ code, points, maxPoints })),
    review: { status: review.status, score: review.score ?? null, maxScore: review.maxScore ?? null },
  }));
}

function getCandidate(runId, companyId) {
  const student = findStudent.get({ runId, companyId });
  if (!student) return null;
  const ranking = getRanking(student.slug);
  const row = ranking.find((r) => r.runId === runId); // unfinished runs aren't in the ranking
  if (!row) return null;

  const { summary, review, levels } = describe(row, companyId);
  const explanations = { rootCause: '', decisions: ['', '', ''] };
  for (const { kind, position, text } of listExplanations.all(runId)) {
    if (kind === 'root_cause') explanations.rootCause = text;
    else explanations.decisions[position - 1] = text;
  }
  const mayContact = student.status === 'shortlisted' || student.status === 'interview';
  return {
    ...summary,
    finishedRuns: ranking.length,
    maxScore: levels.reduce((sum, level) => sum + level.maxPoints, 0),
    email: mayContact ? student.email : null,
    note: student.note,
    review,
    explanations,
    changeRequest: trials.get(student.slug).levels.find((level) => level.hidden?.changeRequest)?.hidden.changeRequest ?? null,
    levels: levels.map(({ best, tries, ...level }) => ({
      ...level,
      submittedCode: best?.code ?? null,
      groups: best ? groupResults(level.code, listResults.all(best.id).map((r) => ({ ...r, passed: r.passed === 1 }))) : [],
      tries: tries.map(({ tryNumber, passed, total, points, after }) => ({ tryNumber, passed, total, points, after })),
    })),
  };
}

const saveDecision = db.prepare(`
  INSERT INTO shortlist (company_id, run_id, status, note, updated_at)
  VALUES (@companyId, @runId, @status, @note, @now)
  ON CONFLICT (company_id, run_id) DO UPDATE SET
    status = excluded.status, note = excluded.note, updated_at = excluded.updated_at
`);
const decide = (runId, companyId, { status, note }) => saveDecision.run({ runId, companyId, status, note, now: Date.now() });

module.exports = { createCompany, replaceCode, listCandidates, getCandidate, decide };
