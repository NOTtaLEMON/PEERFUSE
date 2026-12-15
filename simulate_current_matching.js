/**
 * Simulation of the CURRENT matching formula (js/matching.js) on 500 synthetic
 * student profiles, using the same option lists as simulate_matching.py.
 * Run: node simulate_current_matching.js
 * Prints one JSON line per setting so the numbers can be copied into the paper.
 */
const path = require('path');

const SUBJECTS = ['Math', 'Physics', 'Chemistry', 'Biology', 'Computer Science',
  'English', 'History', 'Economics', 'Statistics', 'Data Structures',
  'Algorithms', 'Calculus', 'Linear Algebra', 'Psychology', 'Philosophy'];
const AVAILABILITY = ['6AM-10AM', '10AM-2PM', '2PM-6PM', '6PM-10PM', 'Late night (10PM+)'];
const MODES = ['Online Meeting (Video)', 'Chat Only', 'In-Person', 'Hybrid'];
const GOALS = ['Clear basics', 'Improve internals', 'Prepare for semester end exams', 'Project collaboration', 'Other'];
const FREQUENCIES = ['Once a week', '2-3 times a week', 'Monthly once', 'As needed'];
const LENGTHS = ['30 minutes', '1 hour', '1-2 hours', '2+ hours', 'Flexible'];
const PARTNERS = ['Same year/level', 'Senior student', 'Junior student', 'No preference'];
const ZONES = ['UTC-08:00', 'UTC-05:00', 'UTC+00:00', 'UTC+01:00', 'UTC+05:30', 'UTC+08:00'];
const PERSONALITIES = ['Focused & Structured', 'Casual & Flexible', 'Competitive', 'Collaborative', 'Independent learner'];

// Small seeded random generator (mulberry32) so every run gives the same profiles
function makeRandom(seed) {
  return function random() {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Pick one item, or n distinct items, from a list
function pick(random, list) { return list[Math.floor(random() * list.length)]; }
// Pick n distinct items from a list
function sample(random, list, n) {
  const copy = [...list];
  const out = [];
  while (out.length < n) out.push(copy.splice(Math.floor(random() * copy.length), 1)[0]);
  return out;
}

// One random student profile, same shape as a saved PeerFuse profile
function generateUser(random, id) {
  const strengths = sample(random, SUBJECTS, 1 + Math.floor(random() * 2));
  const weaknesses = sample(random, SUBJECTS.filter(s => !strengths.includes(s)), 1 + Math.floor(random() * 2));
  return {
    id, name: `User${id}`, strengths, weaknesses,
    availability: pick(random, AVAILABILITY), preferredMode: pick(random, MODES),
    primaryGoal: pick(random, GOALS), preferredFrequency: pick(random, FREQUENCIES),
    sessionLength: pick(random, LENGTHS), partnerPreference: pick(random, PARTNERS),
    timeZone: pick(random, ZONES), studyPersonality: pick(random, PERSONALITIES)
  };
}

// Load matching.js fresh with a given availability base weight
function loadMatching(availabilityWeight) {
  global.window = { PEERFUSE_CONFIG: { app: { matchingWeights: {
    compPerMatch: 40, sameSkillPerMatch: 40, availability: availabilityWeight, preferredMode: 15,
    primaryGoal: 12, preferredFrequency: 12, partnerPreference: 10, sessionLength: 10,
    timeZone: 10, studyPersonality: 10 } } } };
  const file = path.join(__dirname, 'js', 'matching.js');
  delete require.cache[require.resolve(file)];
  require(file);
  return global.window.Matching;
}

// Score every pair for one setting and summarise the results
function runSetting(label, availabilityWeight, skillPairing, timeImportance, users) {
  const M = loadMatching(availabilityWeight);
  const tiers = { 'Excellent Match': 0, 'Great Match': 0, 'Good Match': 0, 'Fair Match': 0, 'Low Compatibility': 0 };
  let viable = 0, total = 0, sumScore = 0, sumPct = 0, sameSlotViable = 0, maxScore = 0;
  const best = new Map();
  for (let i = 0; i < users.length; i++) {
    const a = { ...users[i], skillPairing, timeImportance };
    for (let j = 0; j < users.length; j++) {
      if (i === j) continue;
      const b = users[j];
      const r = M.getScoreBreakdown(a, b);
      total++;
      if (r.skillCount === 0 || r.excluded || r.total <= -400) continue;
      viable++;
      maxScore = r.maxScore;
      sumScore += r.total;
      sumPct += r.total / r.maxScore;
      tiers[M.getMatchQualityBadge(r.total, r.maxScore).text]++;
      if (a.availability === b.availability) sameSlotViable++;
      const prev = best.get(i);
      if (!prev || r.total > prev.score) best.set(i, { score: r.total, sameSlot: a.availability === b.availability, max: r.maxScore });
    }
  }
  const tops = [...best.values()];
  const pct = (n, d) => +(100 * n / d).toFixed(1);
  return {
    setting: label, maxScore,
    viablePairsPct: pct(viable, total),
    avgScore: +(sumScore / viable).toFixed(1),
    avgPctOfMax: +(100 * sumPct / viable).toFixed(1),
    excellentPct: pct(tiers['Excellent Match'], viable),
    greatPct: pct(tiers['Great Match'], viable),
    goodPct: pct(tiers['Good Match'], viable),
    fairPct: pct(tiers['Fair Match'], viable),
    lowPct: pct(tiers['Low Compatibility'], viable),
    usablePct: pct(viable - tiers['Low Compatibility'], viable),
    usersWithMatchPct: pct(tops.length, users.length),
    topMatchSameSlotPct: pct(tops.filter(t => t.sameSlot).length, tops.length),
    topMatchAvgPctOfMax: +(100 * tops.reduce((s, t) => s + t.score / t.max, 0) / tops.length).toFixed(1)
  };
}

const random = makeRandom(42);
const users = Array.from({ length: 500 }, (_, i) => generateUser(random, i + 1));

const settings = [
  ['Earlier weighting (time 30)', 30, 'complementary', 'important'],
  ['Current default (time 50)', 50, 'complementary', 'important'],
  ['Timing very important (75)', 50, 'complementary', 'very'],
  ['Timing must match', 50, 'complementary', 'must'],
  ['Timing flexible (20)', 50, 'complementary', 'flexible'],
  ['Same-skills mode', 50, 'same', 'important'],
  ['Either-skills mode', 50, 'both', 'important']
];
for (const s of settings) console.log(JSON.stringify(runSetting(...s, users)));
