// Small jobs for the organizer. Safe to use while the server is running.
//   npm run admin                                  shows this list
const USAGE = `
  npm run admin -- companies                      list the companies
  npm run admin -- add-company "Name"             create a company and show its access code once
  npm run admin -- new-code "Name"                replace a lost or leaked access code
  npm run admin -- students                       list the students
  npm run admin -- delete-student email           show what would be deleted
  npm run admin -- delete-student email --yes     delete the student and all their work for good`;

const db = require('../server/db');
const { createCompany, replaceCode } = require('../server/company');

const [command, value, confirmation] = process.argv.slice(2);
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

function showCode(name, code) {
  console.log(`${name}'s access code, shown only now:\n\n  ${code}\n\nThey enter it on /company.html. Send it privately.`);
}

const commands = {
  companies() {
    const companies = db.prepare('SELECT name, created_at AS createdAt FROM companies ORDER BY name').all();
    for (const { name, createdAt } of companies) console.log(`${name}, since ${day(createdAt)}`);
    if (companies.length === 0) console.log('No company yet.');
  },
  'add-company'() {
    const name = value?.trim();
    if (!name || name.length > 60) throw new Error('Give a name of at most 60 characters, in quotes.');
    if (db.prepare('SELECT 1 FROM companies WHERE name = ?').get(name)) throw new Error(`${name} already exists. Use new-code to replace its code.`);
    showCode(name, createCompany(name));
  },
  'new-code'() {
    const code = replaceCode(value ?? '');
    if (!code) throw new Error('There is no company with this name.');
    showCode(value, code);
  },
  students() {
    const students = db.prepare(`
      SELECT nickname, email, runs.started_at AS startedAt, runs.finished_at AS finishedAt, share_with_companies AS shares
      FROM students JOIN runs ON runs.student_id = students.id ORDER BY started_at
    `).all();
    for (const s of students) {
      console.log(`${s.nickname}, ${s.email}, started ${day(s.startedAt)}, ${s.finishedAt ? 'finished' : 'open'}, ${s.shares ? 'shares' : 'private'}`);
    }
    if (students.length === 0) console.log('No student yet.');
  },
  'delete-student'() {
    const email = (value ?? '').trim().toLowerCase();
    const student = db.prepare('SELECT id, nickname FROM students WHERE email = ?').get(email);
    if (!student) throw new Error('There is no student with this email.');
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM submissions JOIN runs ON runs.id = run_id WHERE student_id = ?').get(student.id);
    if (confirmation !== '--yes') {
      console.log(`This would delete ${student.nickname} (${email}), their run and ${n} submissions. Add --yes to do it. It can't be undone.`);
      return;
    }
    // ON DELETE CASCADE in schema.sql removes the runs, submissions, texts, reviews and decisions too.
    db.prepare('DELETE FROM students WHERE id = ?').run(student.id);
    db.pragma('wal_checkpoint(TRUNCATE)'); // also empties the log file next to the database
    console.log(`Deleted ${student.nickname} and all their work.`);
  },
};

try {
  if (Object.hasOwn(commands, command ?? '')) commands[command]();
  else console.log(USAGE);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
