/**
 * Matching Algorithm Module
 * Implements the peer matching logic based on complementary skills and preferences
 */

/**
 * Parse UTC offset from timezone string (e.g., "UTC+05:30 (India)" -> 5.5)
 * @param {string} timezone - Timezone string
 * @returns {number} UTC offset in hours
 */
function parseUTCOffset(timezone) {
  if (typeof timezone !== 'string') return 0;
  const match = timezone.match(/UTC([+-])(\d{1,2}):(\d{2})/);
  if (!match) return 0;
  const sign = match[1] === '+' ? 1 : -1;
  const hours = parseInt(match[2]);
  const minutes = parseInt(match[3]);
  return sign * (hours + minutes / 60);
}

/**
 * Check if timezones are compatible based on availability overlap
 * @param {string} tzA - User A's timezone
 * @param {string} tzB - User B's timezone
 * @param {string} availA - User A's availability window
 * @param {string} availB - User B's availability window
 * @returns {Object} {compatible: boolean, score: number}
 */
function checkTimezoneCompatibility(tzA, tzB, availA, availB) {
  const offsetA = parseUTCOffset(tzA);
  const offsetB = parseUTCOffset(tzB);
  // Clocks wrap around: UTC+09 and UTC-08 are 7 hours apart, not 17
  const rawDiff = Math.abs(offsetA - offsetB);
  const timeDiff = Math.min(rawDiff, 24 - rawDiff);

  // If timezones are 12 hours apart, incompatible (opposite sides of world)
  if (timeDiff >= 12) {
    return { compatible: false, score: -500 }; // Heavy penalty
  }

  // Same timezone = perfect
  if (timeDiff === 0) {
    return { compatible: true, score: 10 };
  }

  // Within 1-3 hours: check if availability windows can overlap
  if (timeDiff <= 3) {
    // Map availability to approximate hours
    const availMap = {
      '6am-10am': 8,
      '10am-2pm': 12,
      '2pm-6pm': 16,
      '6pm-10pm': 20,
      'late night (10pm+)': 23
    };

    const normAvailA = (availA || '').toLowerCase().trim();
    const normAvailB = (availB || '').toLowerCase().trim();
    const hourA = availMap[normAvailA] || 12;
    const hourB = availMap[normAvailB] || 12;

    // Adjust hourB to user A's timezone
    const adjustedHourB = hourB - (offsetB - offsetA);

    // Check if there's overlap potential (within 2 hours)
    const hourDiff = Math.abs(hourA - adjustedHourB);
    if (hourDiff <= 2) {
      return { compatible: true, score: 8 }; // Close timezone + overlapping availability
    } else {
      return { compatible: true, score: 3 }; // Close timezone but different hours
    }
  }

  // 4-11 hours apart: possible but difficult
  if (timeDiff <= 11) {
    return { compatible: true, score: 0 }; // No bonus, no penalty
  }

  return { compatible: false, score: -500 };
}

// Unified matching weights (skills-first configuration)
const MATCHING_WEIGHTS = window.PEERFUSE_CONFIG?.app?.matchingWeights || {
  compPerMatch: 40,
  sameSkillPerMatch: 40,
  availability: 50,
  preferredMode: 15,
  primaryGoal: 12,
  preferredFrequency: 12,
  partnerPreference: 10,
  sessionLength: 10,
  timeZone: 10,
  studyPersonality: 10
};

// Time-of-day slots in order, so neighbouring slots can earn partial credit
const TIME_SLOTS = ['6am-10am', '10am-2pm', '2pm-6pm', '6pm-10pm', 'late night (10pm+)'];

// How much the time-of-day weight is scaled by the user's "How important is timing?" answer.
// 'must' also removes anyone in a different slot from the results.
const TIME_IMPORTANCE_MULTIPLIER = { must: 1.5, very: 1.5, important: 1, flexible: 0.4 };

// Cap on skill points, whichever pairing mode is chosen
const MAX_SKILL_SCORE = 80;

/**
 * Score a pair of users and explain the score. This is the single source of
 * truth: calculateMatchScore and getScoreBreakdown both read from it, so the
 * number and the reasons shown to users can't drift apart.
 *
 * Formula (A is the student searching, B is a candidate):
 *   Score = Skills + Time + Σ(preference weights that match) + TimeZone − penalties
 *   Skills = min(80, 40 × matching skills [× 1.2 when both scored < 50% in the quiz])
 *            where "matching skills" depends on A's choice:
 *            complementary → B strong where A is weak, or the reverse
 *            same          → both weak in it (learn together) or both strong in it
 *            both          → either kind counts
 *   Time   = 50 × importance multiplier (same slot) or half of that (neighbouring slot)
 * @param {Object} userA - Searching user, may carry skillPairing and timeImportance
 * @param {Object} userB - Candidate user
 * @returns {Object} {score, maxScore, reasons, complementaryCount, skillCount, matchedSkills, excluded}
 */
function evaluatePair(userA, userB) {
  const weights = MATCHING_WEIGHTS;

  // Normalize strings for comparison
  const norm = (s) => (s || '').toString().toLowerCase().trim();
  const normArr = (arr) => (
    Array.isArray(arr)
      ? arr.map(s => norm(s)).filter(Boolean)
      : []
  );

  const aStrengths = normArr(userA.strengths);
  const aWeaknesses = normArr(userA.weaknesses);
  const bStrengths = normArr(userB.strengths);
  const bWeaknesses = normArr(userB.weaknesses);

  // The searching user's priorities from the Find Buddy form (defaults keep old behaviour)
  const skillPairing = ['complementary', 'same', 'both'].includes(userA.skillPairing)
    ? userA.skillPairing : 'complementary';
  const timeImportance = TIME_IMPORTANCE_MULTIPLIER[userA.timeImportance] !== undefined
    ? userA.timeImportance : 'important';
  const timeWeight = Math.round(weights.availability * TIME_IMPORTANCE_MULTIPLIER[timeImportance]);

  // Quiz flags are saved flat on the profile (preQuizStrugglingInStrengths /
  // preQuizStrugglingInWeaknesses); the nested preQuizResults shape is kept as a fallback
  // A quiz taken on this exact subject (levels, 0-100) is better evidence than either
  const isStruggling = (user, which, skill) => {
    const level = (user.levels || {})[skill.replace(/[^a-z0-9]+/g, '-')];
    if (typeof level === 'number') return level < 50;
    const flat = user['preQuizStrugglingIn' + which];
    if (flat !== undefined) return flat === true;
    return (user.preQuizResults || {})['strugglingIn' + which] === true;
  };

  let score = 0;
  let matchCount = 0; // Track total number of matching factors
  let excluded = false; // True when a "must" rule rules this candidate out
  const reasons = [];

  // 1. Time of day (major factor, weight set by the user's timing importance)
  const slotA = TIME_SLOTS.indexOf(norm(userA.availability));
  const slotB = TIME_SLOTS.indexOf(norm(userB.availability));
  if (slotA !== -1 && slotA === slotB) {
    score += timeWeight;
    matchCount++;
    reasons.push(`✓ Same time of day: ${userA.availability} (+${timeWeight})`);
  } else if (timeImportance === 'must') {
    excluded = true;
  } else if (slotA !== -1 && slotB !== -1 && Math.abs(slotA - slotB) === 1) {
    const half = Math.round(timeWeight / 2);
    score += half;
    matchCount++;
    reasons.push(`✓ Neighbouring time slots: ${userA.availability} / ${userB.availability} (+${half})`);
  }

  // 2. Skills, counted the way the user asked for
  // If both people scored <50% on the side that connects them, they're at a
  // similar level, which is good for peer learning: 20% bonus per match.
  const skillLabels = [];
  const matchedSkills = []; // {skill, kind}: kind is they-teach, you-teach, both-learning or both-strong
  let complementaryCount = 0;
  let skillScore = 0;
  let similarLevelBonus = false;

  // Skills are stored lowercase; show them as "Organic Chemistry" in reasons
  const titleCase = (text) => text.replace(/\b\w/g, (c) => c.toUpperCase());

  const addSkill = (label, perMatch, bothStruggling, skill, kind) => {
    skillLabels.push(label);
    matchedSkills.push({ skill, kind });
    if (skillScore >= MAX_SKILL_SCORE) return;
    let matchScore = perMatch;
    if (bothStruggling) {
      matchScore *= 1.2;
      similarLevelBonus = true;
    }
    skillScore += Math.min(matchScore, MAX_SKILL_SCORE - skillScore);
  };

  if (skillPairing !== 'same') {
    // A's weaknesses that match B's strengths
    aWeaknesses.forEach(weakness => {
      if (bStrengths.includes(weakness)) {
        complementaryCount++;
        addSkill(`They can teach you ${titleCase(weakness)}`, weights.compPerMatch,
          isStruggling(userA, 'Weaknesses', weakness) && isStruggling(userB, 'Strengths', weakness),
          weakness, 'they-teach');
      }
    });
    // B's weaknesses that match A's strengths
    bWeaknesses.forEach(weakness => {
      if (aStrengths.includes(weakness)) {
        complementaryCount++;
        addSkill(`You can teach them ${titleCase(weakness)}`, weights.compPerMatch,
          isStruggling(userB, 'Weaknesses', weakness) && isStruggling(userA, 'Strengths', weakness),
          weakness, 'you-teach');
      }
    });
  }

  if (skillPairing !== 'complementary') {
    const sameWeight = weights.sameSkillPerMatch ?? weights.compPerMatch;
    // Both want to learn the same subject: study it together
    aWeaknesses.forEach(skill => {
      if (bWeaknesses.includes(skill)) {
        addSkill(`You're both learning ${titleCase(skill)}`, sameWeight,
          isStruggling(userA, 'Weaknesses', skill) && isStruggling(userB, 'Weaknesses', skill),
          skill, 'both-learning');
      }
    });
    // Both strong in the same subject: push each other further
    aStrengths.forEach(skill => {
      if (bStrengths.includes(skill)) {
        addSkill(`You're both strong in ${titleCase(skill)}`, sameWeight,
          isStruggling(userA, 'Strengths', skill) && isStruggling(userB, 'Strengths', skill),
          skill, 'both-strong');
      }
    });
  }

  const skillCount = skillLabels.length;
  if (skillCount > 0) {
    score += skillScore;
    reasons.push(`✓ ${skillLabels.join('; ')} (+${skillScore})`);
    if (similarLevelBonus) {
      reasons.push('✓ Similar quiz level on these skills (20% bonus included)');
    }
  }
  // Note: Pairs with 0 matching skills are filtered out in findBestMatch

  // 3. Other preference matches
  if (norm(userA.preferredMode) && norm(userA.preferredMode) === norm(userB.preferredMode)) {
    score += weights.preferredMode;
    matchCount++;
    reasons.push(`✓ Same mode: ${userA.preferredMode} (+${weights.preferredMode})`);
  }

  if (norm(userA.primaryGoal) && norm(userA.primaryGoal) === norm(userB.primaryGoal)) {
    score += weights.primaryGoal;
    matchCount++;
    reasons.push(`✓ Same goal: ${userA.primaryGoal} (+${weights.primaryGoal})`);
  }

  if (norm(userA.preferredFrequency) && norm(userA.preferredFrequency) === norm(userB.preferredFrequency)) {
    score += weights.preferredFrequency;
    matchCount++;
    reasons.push(`✓ Same frequency: ${userA.preferredFrequency} (+${weights.preferredFrequency})`);
  }

  if (norm(userA.partnerPreference) && norm(userA.partnerPreference) === norm(userB.partnerPreference)) {
    score += weights.partnerPreference;
    matchCount++;
    reasons.push(`✓ Same partner preference: ${userA.partnerPreference} (+${weights.partnerPreference})`);
  }

  if (norm(userA.sessionLength) && norm(userA.sessionLength) === norm(userB.sessionLength)) {
    score += weights.sessionLength;
    matchCount++;
    reasons.push(`✓ Same session length: ${userA.sessionLength} (+${weights.sessionLength})`);
  }

  // Timezone compatibility (intricate check with availability overlap)
  const tzCompat = checkTimezoneCompatibility(
    userA.timeZone,
    userB.timeZone,
    userA.availability,
    userB.availability
  );
  score += tzCompat.score;
  if (tzCompat.compatible) {
    if (tzCompat.score === 10) {
      reasons.push(`✓ Same timezone (+${tzCompat.score})`);
    } else if (tzCompat.score > 0) {
      reasons.push(`✓ Compatible timezones with overlap (+${tzCompat.score})`);
    }
    if (tzCompat.score > 0) {
      matchCount++;
    }
  } else {
    // Incompatible timezones (12+ hours apart): -500 penalty
    reasons.push(`✗ Incompatible timezones (12+ hours apart) (${tzCompat.score})`);
  }

  if (norm(userA.studyPersonality) && norm(userA.studyPersonality) === norm(userB.studyPersonality)) {
    score += weights.studyPersonality;
    matchCount++;
    reasons.push(`✓ Same study style: ${userA.studyPersonality} (+${weights.studyPersonality})`);
  }

  // Optional preferences the searching user left blank can't match, so they must not
  // count against anyone: they are left out of the maximum and of the penalty below
  const optional = ['preferredMode', 'primaryGoal', 'preferredFrequency', 'partnerPreference',
    'sessionLength', 'studyPersonality'];
  const answered = optional.filter(key => norm(userA[key]));

  // PENALTY: If only 1 factor matches although the user answered most preferences, subtract 50
  // This prevents poor matches where users only share one thing in common
  if (matchCount === 1 && answered.length >= 4) {
    score -= 50;
    reasons.push('✗ Only one preference in common (-50)');
  }

  // Best possible score under this user's settings, so the card can show "x / max"
  const maxScore = MAX_SKILL_SCORE + timeWeight + 10 /* same timezone */ +
    answered.reduce((sum, key) => sum + weights[key], 0);

  return { score, maxScore, reasons, complementaryCount, skillCount, matchedSkills, excluded };
}

/**
 * Calculate match score between two users
 * @param {Object} userA - First user object
 * @param {Object} userB - Second user object
 * @returns {number} Match score
 */
function calculateMatchScore(userA, userB) {
  return evaluatePair(userA, userB).score;
}

/**
 * Get detailed score breakdown for explanation
 * @param {Object} userA - First user object
 * @param {Object} userB - Second user object
 * @returns {Object} Score details with reasons
 */
function getScoreBreakdown(userA, userB) {
  const { score, maxScore, reasons, complementaryCount, skillCount, matchedSkills, excluded } = evaluatePair(userA, userB);
  return {
    total: score,
    maxScore,
    reasons,
    complementaryCount,
    skillCount,
    matchedSkills,
    excluded
  };
}

/**
 * Find the best match for a target user from a list of candidates
 * @param {Object} targetUser - User to find match for
 * @param {Array} candidates - Array of potential matches
 * @param {Array} excludedIds - Optional array of user IDs to exclude
 * @returns {Object|null} Best match with score details
 */
function findBestMatch(targetUser, candidates, excludedIds = []) {
  if (!candidates || candidates.length === 0) {
    return null;
  }

  // Don't match user with themselves and exclude specified IDs
  const validCandidates = candidates.filter(candidate => {
    const candidateName = (candidate.name || candidate.username || '').toLowerCase().trim();
    const targetName = (targetUser.name || targetUser.username || '').toLowerCase().trim();
    const candidateId = candidate.uid || candidate.id || candidate.username;

    // Exclude the searching user. Two students can share a name, so compare account
    // ids when both have one and fall back to names only for records without ids
    const isSelf = targetUser.uid && candidate.uid
      ? candidate.uid === targetUser.uid
      : candidateName === targetName;
    if (isSelf) {
      return false;
    }
    
    // Exclude if in rejected list
    if (excludedIds.includes(candidateId)) {
      return false;
    }
    
    return true;
  });

  if (validCandidates.length === 0) {
    return null;
  }

  // Calculate scores for all candidates
  const scoredMatches = validCandidates.map(candidate => {
    const score = calculateMatchScore(targetUser, candidate);
    const breakdown = getScoreBreakdown(targetUser, candidate);
    
    return {
      user: candidate,
      score,
      breakdown
    };
  });

  // HARD REQUIREMENTS: at least one skill of the kind the user asked for
  // (complementary, same or either), and no "must" rule broken (e.g. time of day)
  const viableMatches = scoredMatches.filter(match => {
    return match.breakdown && match.breakdown.skillCount > 0 && !match.breakdown.excluded;
  });

  // Sort by score (highest first)
  viableMatches.sort((a, b) => b.score - a.score);

  // Return only viable matches (at least 1 complementary skill)
  return viableMatches;
}

/**
 * Find alternative matches excluding previously rejected ones
 * @param {Object} targetUser - User to find match for
 * @param {Array} candidates - Array of potential matches
 * @param {Array|string} rejectedIds - Array of rejected user IDs or single ID
 * @param {number} limit - Maximum number of matches to return
 * @returns {Object} {matches: Array, status: string, message: string}
 */
function findRematch(targetUser, candidates, rejectedIds = [], limit = 10) {
  // Normalize rejectedIds to array
  const excludedIds = Array.isArray(rejectedIds) ? rejectedIds : (rejectedIds ? [rejectedIds] : []);
  
  // Get matches excluding rejected IDs
  const allMatches = findBestMatch(targetUser, candidates, excludedIds);
  
  if (!allMatches || allMatches.length === 0) {
    return {
      matches: [],
      status: 'no_matches',
      message: 'No alternative matches available. You\'ve reviewed all compatible users!'
    };
  }
  
  const topMatches = allMatches.slice(0, limit);
  return {
    matches: topMatches,
    status: 'success',
    message: `Found ${topMatches.length} alternative match(es)`
  };
}

/**
 * Get top N matches
 * @param {Object} targetUser - User to find matches for
 * @param {Array} candidates - Array of potential matches
 * @param {number} limit - Maximum number of matches to return
 * @param {Array} excludedIds - Optional array of user IDs to exclude
 * @returns {Array} Top N matches
 */
function getTopMatches(targetUser, candidates, limit = 10, excludedIds = []) {
  const allMatches = findBestMatch(targetUser, candidates, excludedIds);
  
  if (!allMatches) {
    return [];
  }

  return allMatches.slice(0, limit);
}

/**
 * Check if two users are compatible (minimum threshold)
 * @param {Object} userA - First user
 * @param {Object} userB - Second user
 * @param {number} minScore - Minimum score threshold
 * @returns {boolean} Whether users are compatible
 */
function areUsersCompatible(userA, userB, minScore = 100) {
  const score = calculateMatchScore(userA, userB);
  return score >= minScore;
}

/**
 * Get match quality badge based on score
 * @param {number} score - Match score
 * @param {number} maxScore - Best possible score under the user's settings (default: no tweaks)
 * @returns {Object} Badge with text, color, and emoji
 */
function getMatchQualityBadge(score, maxScore = 209) {
  // Judge by share of the best possible score, since the maximum changes with the user's settings
  const percent = maxScore > 0 ? (score / maxScore) * 100 : 0;
  if (percent >= 75) {
    return { text: 'Excellent Match', color: '#10b981', emoji: '🌟' };
  } else if (percent >= 60) {
    return { text: 'Great Match', color: '#3b82f6', emoji: '✨' };
  } else if (percent >= 50) {
    return { text: 'Good Match', color: '#8b5cf6', emoji: '👍' };
  } else if (percent >= 40) {
    return { text: 'Fair Match', color: '#f59e0b', emoji: '🤝' };
  } else {
    return { text: 'Low Compatibility', color: '#ef4444', emoji: '⚠️' };
  }
}

// Export functions to global scope
window.Matching = {
  calculateMatchScore,
  getScoreBreakdown,
  findBestMatch,
  findRematch,
  getTopMatches,
  areUsersCompatible,
  getMatchQualityBadge
};

window.MatchingAlgorithm = window.Matching; // Alias for convenience
