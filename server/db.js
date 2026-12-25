// Opens the database file, creates the tables, and copies the trials into them.

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { trials } = require('./trials');

// The tests use DB_FILE=":memory:", a database that disappears when the program ends.
const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'platform.db');
if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });

const db = new Database(file);
db.pragma('journal_mode = WAL'); // reading and writing don't block each other
db.pragma('foreign_keys = ON'); // SQLite ignores REFERENCES unless you ask
db.pragma('secure_delete = ON'); // deleted personal data is overwritten, not just hidden
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// trial.json is the source. Each start updates the tables to match it.
const saveTrial = db.prepare(`
  INSERT INTO trials (slug, title, style, language, window_hours, is_open)
  VALUES (@slug, @title, @style, @language, @windowHours, @isOpen)
  ON CONFLICT (slug) DO UPDATE SET
    title = excluded.title, style = excluded.style, language = excluded.language,
    window_hours = excluded.window_hours, is_open = excluded.is_open
  RETURNING id
`);
const saveLevel = db.prepare(`
  INSERT INTO levels (trial_id, code, kind, max_points, max_tries)
  VALUES (@trialId, @code, @kind, @maxPoints, @maxTries)
  ON CONFLICT (trial_id, code) DO UPDATE SET
    kind = excluded.kind, max_points = excluded.max_points, max_tries = excluded.max_tries
`);
db.transaction(() => {
  for (const { slug, title, style, language, windowHours, isOpen, levels } of trials.values()) {
    const { id: trialId } = saveTrial.get({ slug, title, style, language, windowHours, isOpen: isOpen ? 1 : 0 });
    for (const { code, kind, maxPoints, maxTries } of levels) {
      saveLevel.run({ trialId, code, kind, maxPoints, maxTries });
    }
  }
})();

module.exports = db;
