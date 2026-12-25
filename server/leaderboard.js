// The ranking. It uses test points only, because those can be repeated and explained.

const db = require('./db');

// Read it from the inside out:
//   finished: runs that were finished, or whose deadline has passed
//   best:     each run's best points on each level
//   scores:   those points added up, plus the two tie-breakers
const ranking = db.prepare(`
  WITH finished AS (
    SELECT runs.id, students.nickname, COALESCE(runs.finished_at, runs.deadline_at) - runs.started_at AS time_taken
    FROM runs
    JOIN students ON students.id = runs.student_id
    JOIN trials ON trials.id = runs.trial_id
    WHERE trials.slug = @slug AND (runs.finished_at IS NOT NULL OR runs.deadline_at <= @now)
  ),
  best AS (
    SELECT run_id, level_id, MAX(points) AS points
    FROM submissions WHERE status = 'done'
    GROUP BY run_id, level_id
  ),
  scores AS (
    SELECT finished.id, finished.nickname, finished.time_taken,
           ROUND(SUM(best.points), 1) AS score,
           (SELECT COUNT(*) FROM submissions WHERE run_id = finished.id AND status = 'done') AS tries
    FROM finished JOIN best ON best.run_id = finished.id
    GROUP BY finished.id
  )
  SELECT RANK() OVER (ORDER BY score DESC, tries ASC, time_taken ASC) AS rank,
         id AS runId, nickname, score, tries, time_taken AS timeTaken
  FROM scores
  ORDER BY rank, nickname
`);

const getRanking = (slug) => ranking.all({ slug, now: Date.now() });

module.exports = { getRanking };
