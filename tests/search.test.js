/**
 * Buddy search and profile saving, run against a small in-memory stand-in for Firebase.
 * Run: node --test tests/search.test.js
 */
const test = require('node:test');
const assert = require('node:assert');

// ---------- Stand-in for the Firebase SDK ----------

let store = {};
let reads = []; // every path that was downloaded

/** Split a database path into its keys. */
const keys = (path) => String(path || '').split('/').filter(Boolean);
/** Value stored at a path, or null. */
const valueAt = (path) => keys(path).reduce((node, key) => node?.[key] ?? null, store);
/** Store a value at a path; null deletes it. */
function writeAt(path, value) {
  const parts = keys(path);
  const last = parts.pop();
  const parent = parts.reduce((node, key) => (node[key] ??= {}), store);
  if (value === null) delete parent[last]; else parent[last] = value;
}
/** The part of a Firebase reference that the site uses in these tests. */
const ref = (path = '') => ({
  once: async () => { reads.push(path); return { val: () => structuredClone(valueAt(path)) }; },
  update: async (values) => Object.entries(values).forEach(([key, value]) => writeAt(`${path}/${key}`, value)),
  set: async (value) => writeAt(path, value),
  remove: async () => writeAt(path, null),
  on: (event, handler) => handler,
  off() {},
  orderByKey() { return this; },
  limitToLast() { return this; },
  onDisconnect: () => ({ remove: async () => {}, cancel: async () => {} })
});

global.window = { location: { hostname: 'test', search: '' } };
global.firebase = { initializeApp: () => ({}), auth: () => ({}), database: Object.assign(() => ({ ref }), { ServerValue: { TIMESTAMP: 1 } }) };
['config', 'core', 'catalog', 'matching', 'subject-lists'].forEach((name) => require(`../js/${name}.js`));
global.Catalog = window.Catalog;
global.SubjectLists = window.SubjectLists;
require('../js/data.js');
const { planChanges } = require('../tools/build-subject-lists.js');
const { PF, Catalog, SubjectLists, Matching } = { ...window };
const SUBJECTS = Catalog.domains.flatMap((domain) => domain.subjects.map((subject) => subject.id));

// ---------- Made-up students ----------

/** Repeatable random numbers, so a failure can be reproduced. */
function randomFrom(seed) {
  let state = seed;
  return () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648; };
}
/** One item of a list, picked with the given random numbers. */
const pick = (random, list) => list[Math.floor(random() * list.length)];

/** Profiles over a few subjects, some in the old format and some with a far-away time zone. */
function makeProfiles(count, random, subjects) {
  return Object.fromEntries(Array.from({ length: count }, (_, i) => {
    const uid = `u${i}`;
    const mixed = [...subjects].map((id) => [random(), Catalog.label(id).toLowerCase()]).sort((a, b) => a[0] - b[0]).map(([, name]) => name);
    const [s1, s2, w1, w2] = mixed;
    const skills = random() < 0.2 ? { strength1: s1, strength2: s2, weakness1: w1, weakness2: w2 }
      : { strengths: random() < 0.5 ? [s1] : [s1, s2], weaknesses: random() < 0.5 ? [w1] : [w1, w2] };
    return [uid, {
      uid, username: `Student ${i}`, ...skills,
      availability: pick(random, ['6AM-10AM', '10AM-2PM', '2PM-6PM', '6PM-10PM']),
      timeZone: pick(random, ['UTC+05:30 (India)', 'UTC+05:30 (India)', 'UTC+09:00', 'UTC-06:30']),
      preferredMode: pick(random, ['Chat', 'Video', null]), primaryGoal: pick(random, ['Exams', 'Projects', null]),
      levels: { [Catalog.resolve(s1)]: pick(random, [25, 75]) }
    }];
  }));
}

/** Put profiles in the stand-in database and fill the lists the way the one-time script does. */
function fillDatabase(profiles) {
  store = { profiles };
  Object.entries(planChanges(profiles, null)).forEach(([path, value]) => writeAt(`subjects/${path}`, value));
}

/** The search as it was before the lists: score every profile there is. */
function searchEveryProfile(me, subjectId, options) {
  /** A stored profile in the shape the matching score reads. */
  const shape = (raw) => {
    const { strong, learning } = SubjectLists.skillsOf(raw);
    return { ...raw, strong, learning };
  };
  /** Add the lowercase skill names the score compares. */
  const named = (p) => ({ ...p, strengths: p.strong.map((id) => Catalog.label(id).toLowerCase()), weaknesses: p.learning.map((id) => Catalog.label(id).toLowerCase()) });
  const own = shape(store.profiles[me]);
  if (!own.strong.includes(subjectId) && !own.learning.includes(subjectId)) own.learning.push(subjectId);
  const everyone = Object.keys(store.profiles).sort().map((uid) => named(shape(store.profiles[uid])));
  /** Ten best students for one pairing. */
  const search = (skillPairing) => (Matching.findBestMatch({ ...named(own), ...options, skillPairing }, everyone) || [])
    .filter((m) => m.breakdown.matchedSkills.some((s) => s.skill === Catalog.label(subjectId).toLowerCase()) && m.score > -100).slice(0, 10);
  const first = search(options.skillPairing);
  if (first.length || options.skillPairing !== 'complementary') return { matches: first, widened: false };
  const wider = search('both');
  return { matches: wider, widened: wider.length > 0 };
}
/** What a student would see: who, in which order, with which score. */
const seen = ({ matches, widened }) => ({ widened, matches: matches.map((m) => [m.user.uid, m.score, m.breakdown.reasons]) });
/** Profiles downloaded since the last reset. */
const downloaded = () => reads.filter((path) => path.startsWith('profiles')).length;

// ---------- Tests ----------

test('the lists give the same matches as searching every profile', async () => {
  const random = randomFrom(7);
  let widened = 0; let found = 0; let searches = 0;
  for (const [count, subjects] of [[12, SUBJECTS.slice(0, 12)], [60, SUBJECTS.slice(0, 8)], [150, SUBJECTS]]) {
    fillDatabase(makeProfiles(count, random, subjects));
    for (let i = 0; i < 12; i += 1) {
      const me = `u${i}`;
      await PF.data.signedIn({ uid: me, displayName: 'x' });
      for (const skillPairing of ['complementary', 'same', 'both']) {
        for (const timeImportance of ['must', 'flexible']) {
          for (const subjectId of [...PF.data.state.profile.strong, ...PF.data.state.profile.learning, pick(random, subjects)]) {
            const options = { skillPairing, timeImportance };
            const result = seen(await PF.data.findBuddies(subjectId, options));
            assert.deepEqual(result, seen(searchEveryProfile(me, subjectId, options)), `${me} ${subjectId} ${skillPairing} ${timeImportance}`);
            searches += 1; widened += result.widened; found += result.matches.length > 0;
          }
        }
      }
    }
  }
  // The comparison only means something if it covered found, widened and empty searches
  assert.ok(widened > 20 && found > 200 && found < searches, `${searches} searches, ${found} with matches, ${widened} widened`);
});

test('a search never downloads all profiles, nor anyone off the lists', async () => {
  fillDatabase(makeProfiles(300, randomFrom(3), SUBJECTS));
  await PF.data.signedIn({ uid: 'u0', displayName: 'x' });
  const subjectId = PF.data.state.profile.learning[0];
  reads = [];
  await PF.data.findBuddies(subjectId, { skillPairing: 'same' });
  const listed = Object.keys(store.subjects[subjectId].weaknesses).filter((uid) => uid !== 'u0');
  assert.ok(!reads.includes('profiles'));
  assert.equal(downloaded(), listed.length);
  assert.ok(listed.length > 0 && listed.length < 60);
});

test('widening a search does not download the same student twice', async () => {
  store = { profiles: {
    a: { uid: 'a', username: 'A', strengths: ['calculus'], weaknesses: ['data structures'], availability: '6PM-10PM' },
    b: { uid: 'b', username: 'B', strengths: ['data structures'], weaknesses: ['algorithms'], availability: '6AM-10AM' },
    c: { uid: 'c', username: 'C', strengths: ['algorithms'], weaknesses: ['data structures'], availability: '6PM-10PM' }
  }, subjects: { 'data-structures': { strengths: { b: true }, weaknesses: { a: true, c: true } } } };
  await PF.data.signedIn({ uid: 'a', displayName: 'A' });
  reads = [];
  const { matches, widened } = await PF.data.findBuddies('data-structures', { skillPairing: 'complementary', timeImportance: 'must' });
  assert.deepEqual([widened, matches.map((m) => m.user.uid)], [true, ['c']]);
  assert.equal(downloaded(), 2);
});

test('saving a profile adds new list entries and deletes dropped ones', async () => {
  store = { profiles: {} };
  await PF.data.signedIn({ uid: 'diya', displayName: 'Diya' });
  await PF.data.saveProfile({ name: 'Diya', strong: ['data-structures', 'operating-systems'], learning: ['calculus'], availability: '6PM-10PM' });
  assert.deepEqual(store.subjects, {
    'data-structures': { strengths: { diya: true } }, 'operating-systems': { strengths: { diya: true } }, calculus: { weaknesses: { diya: true } }
  });
  await PF.data.saveProfile({ name: 'Diya', strong: ['data-structures'], learning: ['calculus'], availability: '6AM-10AM' });
  assert.deepEqual(store.subjects['operating-systems'].strengths, {});
  assert.equal(store.subjects['data-structures'].strengths.diya, true);
  assert.equal(store.profiles.diya.availability, '6AM-10AM');
});

test('an outdated list entry never becomes a match', async () => {
  store = { profiles: {
    a: { uid: 'a', username: 'A', strengths: ['calculus'], weaknesses: ['data structures'] },
    b: { uid: 'b', username: 'B', strengths: ['algorithms'], weaknesses: ['thermodynamics'] }
  }, subjects: { 'data-structures': { strengths: { b: true, deleted: true } } } };
  await PF.data.signedIn({ uid: 'a', displayName: 'A' });
  assert.deepEqual(await PF.data.findBuddies('data-structures', { skillPairing: 'complementary' }), { matches: [], widened: false });
});

test('the one-time script adds what is missing, deletes what is outdated and can run twice', () => {
  const profiles = {
    a: { uid: 'a', strengths: ['DSA', 'knitting'], weaknesses: ['calculus'] },
    old: { uid: 'old', strength1: 'OS', weakness1: 'calculus' },
    empty: { uid: 'empty' }
  };
  const subjects = { calculus: { strengths: { a: true }, weaknesses: { a: true } }, algorithms: { weaknesses: { gone: true } } };
  assert.deepEqual(planChanges(profiles, subjects), {
    'data-structures/strengths/a': true, 'operating-systems/strengths/old': true, 'calculus/weaknesses/old': true,
    'calculus/strengths/a': null, 'algorithms/weaknesses/gone': null
  });
  store = { subjects };
  Object.entries(planChanges(profiles, subjects)).forEach(([path, value]) => writeAt(`subjects/${path}`, value));
  assert.deepEqual(planChanges(profiles, store.subjects), {});
});

test('every subject id is allowed by the database rules', () => {
  SUBJECTS.forEach((id) => assert.match(id, /^[a-z0-9-]{2,60}$/));
});
