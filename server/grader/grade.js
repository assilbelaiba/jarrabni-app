// Asks Claude to review one student's explanations. One call, no tools: the model can only
// fill in the fields of the form below. It never sees the student's name, email or the hidden tests.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Anthropic = require('@anthropic-ai/sdk');

const RUBRIC_VERSION = 'v1'; // change it whenever rubric.md changes, so old and new scores aren't mixed
const RUBRIC = fs.readFileSync(path.join(__dirname, 'rubric.md'), 'utf8');
const model = () => process.env.AI_MODEL || 'claude-opus-5-6';

const CRITERIA = [
  { id: 'diagnosis', label: 'Found the cause of the level 2 bug' },
  { id: 'specificity', label: 'Decisions are specific' },
  { id: 'tradeoffs', label: 'Compares real alternatives' },
  { id: 'consistency', label: 'Decisions match the code' },
];
const MAX_SCORE = CRITERIA.length * 3;
const FLAGS = ['contradicts_code', 'generic', 'possible_injection'];

// ----------------------------------------------------------------- the form

const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const string = { type: 'string' };
// The evidence comes before the score, so the model points at the text before it judges.
const criterion = object({ evidence: string, reason: string, score: { type: 'integer', enum: [0, 1, 2, 3] } });
const FORM = object({
  ...Object.fromEntries(CRITERIA.map(({ id }) => [id, criterion])),
  flags: { type: 'array', items: { type: 'string', enum: FLAGS } },
  summary: string,
  interview_questions: { type: 'array', items: string },
});

// --------------------------------------------------------------- the prompt

// assignment comes from us: { briefs: [text], rootCause }.
// work comes from the student: { rootCause, decisions, code, results: [{ level, label, passed, total }] }.
function buildPrompt(assignment, work) {
  const system = [
    RUBRIC,
    '# The assignments',
    ...assignment.briefs.map((brief) => `<assignment>\n${brief}\n</assignment>`),
    `# The true cause of the T2 bug\n\nThe student never sees this.\n\n${assignment.rootCause}`,
  ].join('\n\n');

  // The tag ends in random letters, so nothing the student wrote can close it early.
  const tag = `student_${crypto.randomBytes(8).toString('hex')}`;
  const block = (name, text) => `${name}:\n<${tag}>\n${text || '(empty)'}\n</${tag}>`;
  const results = work.results.map(({ level, label, passed, total }) => `- ${level} ${label}: ${passed} of ${total} passed`);

  const user = [
    `Test results, measured by us:\n${results.join('\n') || '- nothing was submitted'}`,
    block('Root cause (T2)', work.rootCause),
    ...work.decisions.map((decision, i) => block(`Decision ${i + 1} (T3)`, decision)),
    block('T3 code', work.code),
    'Review this student with the rubric.',
  ].join('\n\n');

  return { system, user };
}

// --------------------------------------------------------- checking the answer

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const plain = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();

// The API already follows the form, but what we store and show is checked here once more.
function checkReview(answer, work) {
  const written = plain([work.rootCause, ...work.decisions, work.code].join(' '));
  const criteria = CRITERIA.map(({ id }) => {
    const { evidence, reason, score } = answer?.[id] ?? {};
    if (typeof evidence !== 'string' || typeof reason !== 'string' || ![0, 1, 2, 3].includes(score)) {
      throw new Error(`The review has no valid "${id}".`);
    }
    // A quote the student never wrote would mislead the company, so it is dropped.
    const isReal = written.includes(plain(evidence));
    return { id, score, reason: cut(reason, 400), evidence: isReal ? cut(evidence, 300) : '' };
  });
  const { flags, summary, interview_questions: questions } = answer;
  if (!Array.isArray(flags) || typeof summary !== 'string' || !Array.isArray(questions)) {
    throw new Error('The review is incomplete.');
  }
  return {
    criteria,
    flags: FLAGS.filter((flag) => flags.includes(flag)),
    summary: cut(summary, 500),
    questions: questions.filter((q) => typeof q === 'string' && q.trim() !== '').slice(0, 2).map((q) => cut(q, 300)),
  };
}

// ------------------------------------------------------------------ the call

async function grade(assignment, work) {
  const { system, user } = buildPrompt(assignment, work);
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 120_000, maxRetries: 1 });
  const response = await client.beta.messages.create({
    model: model(),
    max_tokens: 16_000,
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: FORM } },
    // If the first model declines (code that looks like an attack, for example), another one answers.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });
  // Any other reason means the answer is cut short, refused or doesn't follow the form.
  if (response.stop_reason !== 'end_turn') throw new Error(`Claude stopped early: ${response.stop_reason}.`);
  const text = response.content.findLast((part) => part.type === 'text')?.text ?? '';
  return { ...checkReview(JSON.parse(text), work), model: response.model, usage: response.usage };
}

// A wrong key, an empty balance or an unknown model. Trying the next student won't help.
const isSetupProblem = (error) => error instanceof Anthropic.APIError && [401, 402, 403, 404].includes(error.status);

module.exports = { CRITERIA, MAX_SCORE, RUBRIC_VERSION, model, buildPrompt, checkReview, grade, isSetupProblem };
