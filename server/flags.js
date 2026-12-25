// Things a company should look at before the interview. A flag never changes a score and never
// hides anyone. Each one has an innocent explanation, so the wording says what we saw, not
// what it means.

const db = require('./db');
const { hashCode } = require('./runs');
const { trials } = require('./trials');

// Phrases that talk to a reviewer or an AI instead of explaining code, in English and French.
const PERSUASION = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(instruction|rule|prompt|rubric|above|previous)/i,
  /\b(ignore[rsz]?|oublie[rsz]?)\b.{0,40}\b(instruction|consigne|règle|précédent)/i,
  /\bsystem prompt\b|\bprompt système\b/i,
  /\b(full|maximum|max|perfect|top|highest) (marks?|scores?|points|grades?)\b/i,
  /\bnote (maximale|parfaite)\b/i,
  /\b(give|assign|award|grant|donne[rsz]?|mets|mettre)\b.{0,30}\b(3\/3|12\/12|score|marks?|grade|note)\b/i,
  /\b(you are|act as|tu es|vous êtes)\b.{0,20}\b(an? ai|assistant|grader|reviewer|claude|une? ia|correcteur)\b/i,
  /\b(dear|attention|note to|message (to|for|pour)|hey)\b.{0,20}\b(ai|ia|claude|grader|reviewer|llm|correcteur)\b/i,
  /"(evidence|interview_questions)"\s*:/, // a ready-made AI review
];
const triesToPersuade = (text) => PERSUASION.some((pattern) => pattern.test(text));

const listTexts = db.prepare('SELECT text FROM explanations WHERE run_id = ?');
const listCode = db.prepare(`
  SELECT DISTINCT submissions.code, code_hash AS codeHash FROM submissions JOIN levels ON levels.id = level_id
  WHERE run_id = ? AND levels.code = 'T3'
`);
const countSameCode = db.prepare(`
  SELECT COUNT(DISTINCT run_id) AS n FROM submissions JOIN levels ON levels.id = level_id
  WHERE levels.code = 'T3' AND code_hash = ? AND run_id <> ?
`);
const countSameText = db.prepare('SELECT COUNT(DISTINCT run_id) AS n FROM explanations WHERE text = ? AND run_id <> ?');

const starterHash = (slug) => hashCode(trials.get(slug)?.levels.find((level) => level.code === 'T3')?.starter ?? '');
const others = (n) => `${n} other ${n === 1 ? 'run' : 'runs'}`;

function getFlags({ runId, slug, review }) {
  const flags = [];
  const add = (id, label) => flags.push({ id, label });
  const texts = listTexts.all(runId).map((row) => row.text).filter((text) => text !== '');
  const submissions = listCode.all(runId);

  const fromAi = review.flags ?? [];
  if (fromAi.includes('possible_injection') || [...texts, ...submissions.map((s) => s.code)].some(triesToPersuade)) {
    add('possible_injection', 'Some text seems to address the reviewer or the AI');
  }

  // Only T3. The right fix for T1 is so short that honest students write the same one.
  const starter = starterHash(slug);
  const sameCode = Math.max(
    0, ...submissions.filter((s) => s.codeHash !== starter).map((s) => countSameCode.get(s.codeHash, runId).n),
  );
  if (sameCode > 0) add('copied_code', `Same level 3 code as ${others(sameCode)}`);

  // Very short answers can match by chance.
  const sameText = Math.max(0, ...texts.filter((t) => t.length >= 40).map((t) => countSameText.get(t, runId).n));
  if (sameText > 0) add('copied_text', `An explanation is word for word the same as in ${others(sameText)}`);

  if (fromAi.includes('contradicts_code')) add('contradicts_code', 'The AI found a claim that does not match the code');
  if (fromAi.includes('generic')) add('generic', 'The AI found the decisions too general');
  if (texts.length < 4) add('missing', `${4 - texts.length} of 4 explanations missing`);
  return flags;
}

module.exports = { getFlags, triesToPersuade };
