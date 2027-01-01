/**
 * Subject lists: who is strong in a subject and who wants to learn it.
 *   subjects/{subject}/strengths/{uid}: true
 *   subjects/{subject}/weaknesses/{uid}: true
 * A buddy search opens the lists of one subject instead of downloading every profile.
 * They hold ids only. The details stay in profiles/{uid}, so an edit never has to be copied.
 */
(function () {
  /** Subject ids a stored profile lists, in the old or new profile format. */
  function skillsOf(raw) {
    const old = (a, b) => [raw[a], raw[b]].filter(Boolean);
    return {
      strong: window.Catalog.resolveAll(raw.strengths || old('strength1', 'strength2')),
      learning: window.Catalog.resolveAll(raw.weaknesses || old('weakness1', 'weakness2'))
    };
  }

  /** Every list entry one student should have, as paths below subjects/. */
  function entriesFor(uid, { strong, learning }) {
    return [
      ...strong.map((subject) => `${subject}/strengths/${uid}`),
      ...learning.map((subject) => `${subject}/weaknesses/${uid}`)
    ];
  }

  /**
   * Turn the entries that exist now into the ones that should exist.
   * @returns {Object} path -> true to add it, or null to delete it
   */
  function changes(current, wanted) {
    const result = {};
    current.forEach((path) => { result[path] = null; });
    wanted.forEach((path) => { result[path] = true; });
    return result;
  }

  /**
   * Which lists of a subject can hold a match for this student.
   * @param {Object} me - {teaches, learns}: whether the student is strong in or learning the subject
   * @param {string} pairing - complementary (opposite sides), same (same side) or both
   */
  function listsToOpen({ teaches, learns }, pairing) {
    const lists = new Set();
    if (pairing !== 'same') {
      if (learns) lists.add('strengths');
      if (teaches) lists.add('weaknesses');
    }
    if (pairing !== 'complementary') {
      if (learns) lists.add('weaknesses');
      if (teaches) lists.add('strengths');
    }
    return [...lists];
  }

  window.SubjectLists = { skillsOf, entriesFor, changes, listsToOpen };
})();
