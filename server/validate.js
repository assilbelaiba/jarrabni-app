// Checks everything that comes from outside. The browser checks too, but anyone can skip
// the browser and call the API directly, so these are the checks that count.
//
// Order matters: type first, then length, then the pattern.

class InvalidField extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}

function text(value, field, { max, pattern, message }) {
  if (typeof value !== 'string') throw new InvalidField(field, message);
  const clean = value.trim().normalize('NFC');
  if (clean.length > max || !pattern.test(clean)) throw new InvalidField(field, message);
  return clean;
}

const RESERVED = new Set(['admin', 'organizer', 'moderator', 'company', 'platform']);

function registration(body) {
  const nickname = text(body.nickname, 'nickname', {
    max: 20,
    pattern: /^[A-Za-z0-9_.-]{3,20}$/,
    message: 'Use 3 to 20 letters, digits, dots, dashes or underscores.',
  });
  if (RESERVED.has(nickname.toLowerCase())) throw new InvalidField('nickname', 'This nickname is reserved.');

  const email = text(body.email, 'email', {
    max: 254,
    pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    message: 'Enter a valid email address.',
  }).toLowerCase();

  if (body.acceptRules !== true) throw new InvalidField('acceptRules', 'Accept the rules to start.');
  if (typeof body.shareWithCompanies !== 'boolean') {
    throw new InvalidField('shareWithCompanies', 'Choose whether companies may see your work.');
  }

  // Only ask for a real name when a company will see it.
  const fullName = body.shareWithCompanies
    ? text(body.fullName, 'fullName', {
        max: 80,
        pattern: /^[\p{L}\p{M}' .-]{2,80}$/u,
        message: 'Enter your full name, so companies know who you are.',
      })
    : null;

  return { nickname, email, fullName, shareWithCompanies: body.shareWithCompanies };
}

const MAX_CODE_BYTES = 50 * 1024;

function code(value) {
  if (typeof value !== 'string' || value.trim() === '') throw new InvalidField('code', 'Paste your code or choose a file.');
  if (value.includes('\u0000')) throw new InvalidField('code', 'This is not a text file.');
  if (Buffer.byteLength(value, 'utf8') > MAX_CODE_BYTES) throw new InvalidField('code', 'Your file is larger than 50 KB.');
  return value;
}

const MAX_WORDS = 80;
const MAX_CHARACTERS = 700;

function explanation(value, field) {
  if (typeof value !== 'string') throw new InvalidField(field, 'Send text.');
  // Keep line breaks and tabs, remove the other invisible control characters.
  const clean = value.replace(/[^\P{Cc}\n\t]/gu, '').trim();
  const words = clean === '' ? 0 : clean.split(/\s+/).length;
  if (words > MAX_WORDS || clean.length > MAX_CHARACTERS) {
    throw new InvalidField(field, `Keep it under ${MAX_WORDS} words and ${MAX_CHARACTERS} characters.`);
  }
  return clean;
}

function explanations(body) {
  if (!Array.isArray(body.decisions) || body.decisions.length !== 3) {
    throw new InvalidField('decisions', 'Send exactly three decisions.');
  }
  return {
    rootCause: explanation(body.rootCause, 'rootCause'),
    decisions: body.decisions.map((decision, i) => explanation(decision, `decision${i + 1}`)),
  };
}

const DECISIONS = ['shortlisted', 'interview', 'not_now', null]; // null: not decided yet
const MAX_NOTE = 1000;

function shortlist(body) {
  if (!DECISIONS.includes(body.status)) throw new InvalidField('status', 'Choose one of the listed decisions.');
  if (typeof body.note !== 'string' || body.note.length > MAX_NOTE) {
    throw new InvalidField('note', `Keep the note under ${MAX_NOTE} characters.`);
  }
  return { status: body.status, note: body.note.trim() };
}

module.exports = { InvalidField, registration, code, explanations, shortlist };
