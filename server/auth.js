// Who is asking? Each run has a secret token that the browser sends with every request:
//   Authorization: Bearer stu_...
// We store only its hash, so a stolen database can't be used to act as a student.
// Companies have an access code that works the same way: com_...

const crypto = require('node:crypto');
const db = require('./db');
const { createLimiter } = require('./rateLimit');

const TOKEN_SHAPE = /^Bearer ((stu|com)_[A-Za-z0-9_-]{43})$/;

const createToken = (prefix) => `${prefix}_${crypto.randomBytes(32).toString('base64url')}`;
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const findRun = db.prepare(`
  SELECT runs.id, runs.trial_id AS trialId, trials.slug, students.nickname,
         runs.started_at AS startedAt, runs.deadline_at AS deadlineAt, runs.finished_at AS finishedAt
  FROM runs
  JOIN students ON students.id = runs.student_id
  JOIN trials ON trials.id = runs.trial_id
  WHERE runs.token_hash = ?
`);
const closeRun = db.prepare('UPDATE runs SET finished_at = deadline_at WHERE id = ? AND finished_at IS NULL');

const failures = createLimiter({ limit: 20, windowMs: 15 * 60 * 1000 });

// Looks up the owner of the token with the given query. Without one, it answers 401 and returns nothing.
function findOwner(req, res, query, message) {
  if (failures.isBlocked(req)) return failures.refuse(req, res);
  const match = TOKEN_SHAPE.exec(req.get('Authorization') ?? '');
  const owner = match && query.get(hashToken(match[1]));
  if (owner) return owner;
  failures.count(req);
  res.status(401).json({ error: 'unauthorized', message });
}

// Middleware: puts the student's run in req.run.
function requireRun(req, res, next) {
  const run = findOwner(req, res, findRun, 'This key does not match any run.');
  if (!run) return;

  // No timer closes runs. We notice a missed deadline the next time the student shows up.
  if (run.finishedAt === null && run.deadlineAt <= Date.now()) {
    closeRun.run(run.id);
    run.finishedAt = run.deadlineAt;
  }
  req.run = run;
  next();
}

const findCompany = db.prepare('SELECT id, name FROM companies WHERE access_code_hash = ?');

// Middleware: puts the company in req.company.
function requireCompany(req, res, next) {
  const company = findOwner(req, res, findCompany, 'This access code does not work.');
  if (!company) return;
  req.company = company;
  next();
}

module.exports = { createToken, hashToken, requireRun, requireCompany };
