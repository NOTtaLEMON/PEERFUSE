/**
 * Make the subject lists in the database agree with the profiles: adds missing entries and
 * deletes ones that no longer belong. Safe to run again at any time; it then finds nothing to do.
 *   node tools/build-subject-lists.js           only says what it would change
 *   node tools/build-subject-lists.js --write   makes the changes
 * Needs the Firebase CLI, signed in as an owner of the project (the database rules do not
 * apply to owners). Profiles are only held in memory; nothing about students is saved to disk.
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

global.window = global.window || {};
require('../js/catalog.js');
require('../js/subject-lists.js');
const { SubjectLists } = window;

/** Every entry that is in the database now, as paths below subjects/. */
function currentEntries(subjects) {
  return Object.entries(subjects || {}).flatMap(([subject, lists]) => Object.entries(lists)
    .flatMap(([list, students]) => Object.keys(students).map((uid) => `${subject}/${list}/${uid}`)));
}

/** Every entry the profiles ask for. */
function wantedEntries(profiles) {
  return Object.entries(profiles || {})
    .filter(([uid, raw]) => raw && typeof raw === 'object' && raw.uid === uid)
    .flatMap(([uid, raw]) => SubjectLists.entriesFor(uid, SubjectLists.skillsOf(raw)));
}

/** Only the differences: path -> true to add, null to delete. */
function planChanges(profiles, subjects) {
  const current = currentEntries(subjects);
  const already = new Set(current);
  const all = SubjectLists.changes(current, wantedEntries(profiles));
  return Object.fromEntries(Object.entries(all).filter(([entry, value]) => !(value && already.has(entry))));
}

/** Run one Firebase CLI command on the project's database and return what it prints. */
function firebase(...args) {
  // FIREBASE_CLI can name the CLI's firebase.js when "firebase" is not installed globally
  const cli = process.env.FIREBASE_CLI;
  const project = ['--project', process.env.FIREBASE_PROJECT || 'peerfuse'];
  const options = { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] };
  return cli ? execFileSync(process.execPath, ['--no-deprecation', cli, ...args, ...project], options)
    // On Windows "firebase" is a .cmd file, which only a shell can start; quotes keep paths whole
    : process.platform === 'win32'
      ? execFileSync(['firebase', ...args, ...project].map((part) => `"${part}"`).join(' '), { ...options, shell: true })
      : execFileSync('firebase', [...args, ...project], options);
}

/** Read the database, show the plan and, with --write, apply it. */
function main() {
  const profiles = JSON.parse(firebase('database:get', '/profiles'));
  const plan = planChanges(profiles, JSON.parse(firebase('database:get', '/subjects')));
  const values = Object.values(plan);
  console.log(`${Object.keys(profiles || {}).length} profiles. Entries to add: ${values.filter(Boolean).length}, to delete: ${values.filter((v) => !v).length}.`);
  if (!values.length) return;
  if (!process.argv.includes('--write')) {
    console.log('Nothing was changed. Run again with --write to apply this.');
    return;
  }
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'peerfuse-'));
  const file = path.join(folder, 'changes.json');
  try {
    fs.writeFileSync(file, JSON.stringify(plan));
    // "update" only touches the paths in the file; everything else under /subjects stays
    firebase('database:update', '/subjects', file, '--force');
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
  console.log('Done.');
}

if (require.main === module) main();
module.exports = { planChanges };
