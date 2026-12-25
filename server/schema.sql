-- The tables. "IF NOT EXISTS" makes it safe to run this file on every start.
-- Times are milliseconds since 1970, the same numbers Date.now() gives.

CREATE TABLE IF NOT EXISTS students (
  id         INTEGER PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,
  nickname   TEXT NOT NULL UNIQUE COLLATE NOCASE,  -- "Sami" and "sami" count as the same name
  full_name  TEXT,                                 -- only filled in if the student shares with companies
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS trials (
  id           INTEGER PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  style        TEXT NOT NULL,
  language     TEXT NOT NULL,
  window_hours INTEGER NOT NULL,
  is_open      INTEGER NOT NULL CHECK (is_open IN (0, 1))
);

CREATE TABLE IF NOT EXISTS levels (
  id         INTEGER PRIMARY KEY,
  trial_id   INTEGER NOT NULL REFERENCES trials(id),
  code       TEXT NOT NULL,
  kind       TEXT NOT NULL,
  max_points INTEGER NOT NULL,
  max_tries  INTEGER NOT NULL,
  UNIQUE (trial_id, code)
);

-- One student taking one trial. The UNIQUE rule is what enforces "one run per email per trial".
CREATE TABLE IF NOT EXISTS runs (
  id                   INTEGER PRIMARY KEY,
  student_id           INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  trial_id             INTEGER NOT NULL REFERENCES trials(id),
  token_hash           TEXT NOT NULL UNIQUE,       -- never the token itself
  share_with_companies INTEGER NOT NULL CHECK (share_with_companies IN (0, 1)),
  started_at           INTEGER NOT NULL,
  deadline_at          INTEGER NOT NULL,
  finished_at          INTEGER,                    -- empty while the run is open
  UNIQUE (student_id, trial_id)
);

CREATE TABLE IF NOT EXISTS submissions (
  id           INTEGER PRIMARY KEY,
  run_id       INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  level_id     INTEGER NOT NULL REFERENCES levels(id),
  try_number   INTEGER NOT NULL,
  code         TEXT NOT NULL,
  code_hash    TEXT NOT NULL,                      -- finds identical code in different runs
  status       TEXT NOT NULL CHECK (status IN ('running', 'done')),
  passed       INTEGER,
  total        INTEGER,
  points       REAL,
  seed         INTEGER,                            -- repeats the same random carts if a score is questioned
  submitted_at INTEGER NOT NULL,
  UNIQUE (run_id, level_id, try_number)
);
CREATE INDEX IF NOT EXISTS submissions_by_hash ON submissions (code_hash);

CREATE TABLE IF NOT EXISTS test_results (
  id            INTEGER PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  category      TEXT NOT NULL,
  passed        INTEGER NOT NULL CHECK (passed IN (0, 1)),
  time_ms       INTEGER
);
CREATE INDEX IF NOT EXISTS test_results_by_submission ON test_results (submission_id);

-- The T2 root cause (position 1) and the three decisions (positions 1 to 3).
CREATE TABLE IF NOT EXISTS explanations (
  run_id   INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  kind     TEXT NOT NULL CHECK (kind IN ('root_cause', 'decision')),
  position INTEGER NOT NULL,
  text     TEXT NOT NULL,
  PRIMARY KEY (run_id, kind, position)
);

-- The AI's opinion on the explanations of one finished run. It never changes the ranking.
-- No row yet means the review hasn't been tried.
CREATE TABLE IF NOT EXISTS ai_reviews (
  run_id         INTEGER PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
  status         TEXT NOT NULL CHECK (status IN ('pending', 'done', 'failed')),
  attempts       INTEGER NOT NULL,
  next_try_at    INTEGER,                          -- after an error, wait until this time
  error          TEXT,                             -- for the organizer, never shown on a page
  input_hash     TEXT,                             -- the same material gets the same review, for free
  rubric_version TEXT,
  model          TEXT,                             -- empty when no AI was needed
  result_json    TEXT,
  score          INTEGER,
  graded_at      INTEGER
);
CREATE INDEX IF NOT EXISTS ai_reviews_by_input ON ai_reviews (input_hash);

-- How many times we called the AI each day, so a flood of fake students can't run up the bill.
CREATE TABLE IF NOT EXISTS ai_usage (
  day   TEXT PRIMARY KEY,                          -- 2026-12-23
  calls INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS companies (
  id               INTEGER PRIMARY KEY,
  name             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  access_code_hash TEXT NOT NULL UNIQUE,           -- never the code itself
  created_at       INTEGER NOT NULL
);

-- What one company decided about one run. Many companies can look at many runs, so this table
-- sits between the two: a many-to-many relationship. Other companies never see it.
CREATE TABLE IF NOT EXISTS shortlist (
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  run_id     INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  status     TEXT CHECK (status IN ('shortlisted', 'interview', 'not_now')),
  note       TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (company_id, run_id)
);
