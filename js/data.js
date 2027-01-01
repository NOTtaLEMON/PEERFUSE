/**
 * Everything that talks to Firebase or the AI backend.
 * Database layout (see database.rules.json for who may read and write what):
 *   profiles/{uid}              what other students can see
 *   subjects/{subject}/...      ids of the students who listed it (see subject-lists.js)
 *   requests/{to}/{from}        buddy requests waiting for an answer
 *   pairs/{pairId}              two buddies; userPairs/{uid} lists each student's pairs
 *   chats/{pairId}, spaces/{pairId}   messages; shared timer, goals, notes and session
 *   rooms/{subject}/{uid}       who is in a group room; roomLinks/{subject} its video room
 *   activity/{uid}              own quiz results and finished sessions
 */
(function (PF) {
  const config = window.PEERFUSE_CONFIG;
  const app = firebase.initializeApp(config.firebase);
  const auth = firebase.auth(app);
  const db = firebase.database(app);
  if (config.useEmulator) {
    auth.useEmulator('http://localhost:9099', { disableWarnings: true });
    db.useEmulator('localhost', 9000);
  }
  const NOW = firebase.database.ServerValue.TIMESTAMP;

  const state = {
    user: null, profile: null, ready: false,
    requests: [], sent: {}, pairs: [], rooms: {}, clockOffset: 0
  };
  const listeners = new Set();
  const changed = (what) => listeners.forEach((fn) => fn(what));
  const uid = () => state.user.uid;
  const list = (value) => Object.entries(value || {}).map(([id, item]) => ({ id, ...item }));

  /** Listen to a path; returns a function that stops listening. */
  function watch(path, callback) {
    const ref = db.ref(path);
    const handler = ref.on('value', (snap) => callback(snap.val()),
      (error) => console.warn(`Stopped listening to ${path}:`, error.message));
    return () => ref.off('value', handler);
  }

  /** Random id that can't be guessed, used for video rooms. */
  function randomId() {
    return 'PeerFuse-' + [...crypto.getRandomValues(new Uint8Array(12))]
      .map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  /** Video link for a stored room name. Anything unexpected gives no link at all. */
  const videoLink = (room) => (/^[A-Za-z0-9-]{16,80}$/.test(room || '') ? `${config.videoServer}/${room}` : null);

  // ---------- Profiles ----------

  const PREFERENCES = ['availability', 'timeZone', 'preferredMode', 'primaryGoal', 'preferredFrequency',
    'sessionLength', 'partnerPreference', 'studyPersonality'];

  /** Read a stored profile in the old or new format into one shape. */
  function readProfile(key, raw) {
    if (!raw || typeof raw !== 'object') return null;
    // One badly stored profile must not be able to break the search for everyone
    const preferences = Object.fromEntries(PREFERENCES.map((name) => [name, typeof raw[name] === 'string' ? raw[name] : null]));
    return {
      ...raw,
      ...preferences,
      uid: raw.uid || null,
      name: PF.displayName(raw.username || raw.name),
      ...SubjectLists.skillsOf(raw)
    };
  }
  const isComplete = (profile) => !!(profile && profile.published && profile.strong.length && profile.learning.length && profile.availability);

  async function loadOwnProfile() {
    const get = async (path) => (await db.ref(path).once('value')).val();
    const [shared, own] = await Promise.all([get(`profiles/${uid()}`), get(`users/${uid()}`)]);
    // Accounts from before the redesign may only have the private copy. It fills in the form,
    // but others can't see it, so the student still has to save the profile once
    state.profile = readProfile(uid(), shared || (own?.username || own?.name ? own : null));
    if (state.profile) state.profile.published = !!shared?.username;
    state.levels = own?.levels || {};
  }

  /** Save the profile. Throws if the database refuses, so failures are never shown as success. */
  async function saveProfile(form) {
    const labels = (ids) => ids.map(Catalog.label);
    const record = {
      uid: uid(),
      username: form.name,
      name: form.name,
      strengths: labels(form.strong).map((s) => s.toLowerCase()),
      weaknesses: labels(form.learning).map((s) => s.toLowerCase()),
      strengthsOriginal: labels(form.strong),
      weaknessesOriginal: labels(form.learning),
      email: null,
      updatedAt: NOW
    };
    PREFERENCES.forEach((key) => { record[key] = form[key] || null; });
    const before = state.profile ? SubjectLists.entriesFor(uid(), state.profile) : [];
    const listChanges = SubjectLists.changes(before, SubjectLists.entriesFor(uid(), form));
    // One update for the profile and the subject lists: Firebase applies all of it or none
    await db.ref().update({
      ...Object.fromEntries(Object.entries(record).map(([key, value]) => [`profiles/${uid()}/${key}`, value])),
      ...Object.fromEntries(Object.entries(listChanges).map(([path, value]) => [`subjects/${path}`, value]))
    });
    if (state.user.displayName !== form.name) await state.user.updateProfile({ displayName: form.name });
    await loadOwnProfile();
    changed('profile');
  }

  // ---------- Finding buddies ----------

  /**
   * Download the profiles on some lists of one subject, leaving out the student searching.
   * @param {Map} loaded - uid -> profile; filled in here, so nobody is downloaded twice
   */
  async function loadCandidates(subjectId, lists, loaded) {
    const entries = await Promise.all(lists.map(async (name) => (
      (await db.ref(`subjects/${subjectId}/${name}`).once('value')).val() || {})));
    const ids = [...new Set(entries.flatMap(Object.keys))].filter((id) => id !== uid() && !loaded.has(id));
    await Promise.all(ids.map(async (id) => {
      // A list can still name a student whose profile is gone; readProfile gives null for those
      loaded.set(id, readProfile(id, (await db.ref(`profiles/${id}`).once('value')).val()));
    }));
  }

  /**
   * Find students for one subject. If the student hasn't listed the subject, the search
   * treats it as something they want to learn.
   * @returns {Promise<{matches: Array, widened: boolean}>} widened is true when nobody could
   *   teach (or be taught) the subject, so students at the same stage are shown instead
   */
  async function findBuddies(subjectId, options) {
    /** Catalog names of some subjects, written the way the matching score compares them. */
    const names = (ids) => ids.map((id) => Catalog.label(id).toLowerCase());
    /** A profile in the shape the matching score reads. */
    const forMatching = (p) => ({ ...p, strengths: names(p.strong), weaknesses: names(p.learning) });
    const me = state.profile;
    const learning = me.strong.includes(subjectId) || me.learning.includes(subjectId)
      ? me.learning : [...me.learning, subjectId];
    const subjectName = Catalog.label(subjectId).toLowerCase();
    const side = { teaches: me.strong.includes(subjectId), learns: learning.includes(subjectId) };
    const loaded = new Map();

    /** Open the lists this pairing needs, then score the students on them. */
    const search = async (skillPairing) => {
      await loadCandidates(subjectId, SubjectLists.listsToOpen(side, skillPairing), loaded);
      // Sorted by id, so students with equal scores always come in the same order
      const candidates = [...loaded.keys()].sort().map((id) => loaded.get(id)).filter((p) => p && p.uid);
      return (window.Matching.findBestMatch(
        { ...forMatching({ ...me, learning }), uid: uid(), ...options, skillPairing },
        candidates.map(forMatching)
      ) || []).filter((m) => m.breakdown.matchedSkills.some((s) => s.skill === subjectName))
        // Someone 12 hours away can't realistically meet, whatever else fits
        .filter((m) => m.score > -100)
        .slice(0, 10);
    };

    const first = await search(options.skillPairing);
    if (first.length || options.skillPairing !== 'complementary') return { matches: first, widened: false };
    const wider = await search('both');
    return { matches: wider, widened: wider.length > 0 };
  }

  async function sendRequest(match, subjectId) {
    const to = match.user.uid;
    const incoming = state.requests.find((r) => r.id === to);
    if (incoming) {
      await acceptRequest(incoming);
      return 'accepted';
    }
    await db.ref('requests').update({
      [`${to}/${uid()}`]: {
        fromName: state.profile.username, subject: subjectId, score: Math.round(match.score),
        status: 'pending', createdAt: NOW
      },
      // Asking someone replaces whatever they asked before. If both ask at the same moment one
      // request remains, and someone who was declined earlier can be asked and ask again
      [`${uid()}/${to}`]: null
    });
    await db.ref(`users/${uid()}/sent/${to}`).set({ name: match.user.name, subject: subjectId, at: NOW });
    // Usage count only, no names. Not worth failing the request over
    db.ref('matches').push({ by: uid(), subject: subjectId, score: Math.round(match.score), createdAt: NOW })
      .catch((error) => console.warn('Match count not saved:', error.message));
    return 'sent';
  }

  async function acceptRequest(request) {
    const existing = state.pairs.find((p) => p.other === request.id);
    if (existing) {
      await db.ref(`requests/${uid()}/${request.id}`).remove();
      return existing.id;
    }
    const pairId = `${request.id}_${uid()}`;
    await db.ref().update({
      [`pairs/${pairId}`]: { u1: request.id, u2: uid(), subject: request.subject, room: randomId(), createdAt: NOW },
      [`userPairs/${uid()}/${pairId}`]: true,
      [`userPairs/${request.id}/${pairId}`]: true,
      [`requests/${uid()}/${request.id}`]: null,
      [`requests/${request.id}/${uid()}`]: null
    });
    return pairId;
  }
  const declineRequest = (request) => db.ref(`requests/${uid()}/${request.id}/status`).set('declined');

  /** Withdraw a request, or take one that was declined off the sender's own list. */
  async function clearSent(to) {
    if (state.sent[to]?.status === 'declined') {
      // Still remembered, so the search doesn't offer a request that would be refused
      await db.ref(`users/${uid()}/sent/${to}/hidden`).set(true);
      return;
    }
    if (state.sent[to]?.status === 'pending') await db.ref(`requests/${to}/${uid()}`).remove();
    await db.ref(`users/${uid()}/sent/${to}`).remove();
  }

  const removeBuddy = (pair) => db.ref().update({
    [`chats/${pair.id}`]: null,
    [`spaces/${pair.id}`]: null,
    [`userPairs/${pair.u1}/${pair.id}`]: null,
    [`userPairs/${pair.u2}/${pair.id}`]: null,
    [`pairs/${pair.id}`]: null
  });

  // ---------- Live data for the signed-in student ----------

  let stopSession = [];
  let stopSent = {};
  function startSession() {
    stopSession = [
      watch('.info/serverTimeOffset', (offset) => { state.clockOffset = offset || 0; }),
      // Losing the connection removes the student from their room, so put them back
      watch('.info/connected', (connected) => {
        if (connected && state.myRoom) enterRoom().catch((error) => console.error(error));
      }),
      watch(`requests/${uid()}`, (value) => {
        pending = list(value).filter((r) => r.status === 'pending');
        showRequests();
      }),
      watch(`userPairs/${uid()}`, loadPairs),
      watch(`users/${uid()}/sent`, watchSent),
      watch('rooms', (value) => {
        const recent = Date.now() - 6 * 60 * 60 * 1000; // ignore anyone whose exit was never recorded
        state.rooms = Object.fromEntries(Object.entries(value || {})
          .map(([subject, people]) => [subject, list(people).filter((p) => p.at > recent)])
          .filter(([subject, people]) => people.length && Catalog.subject(subject)));
        changed('rooms');
      })
    ];
  }

  let pending = [];
  /** Requests from someone who is already a buddy need no answer. */
  function showRequests() {
    state.requests = pending.filter((r) => !state.pairs.some((p) => p.other === r.id));
    changed('requests');
  }

  let pairsRun = 0;
  async function loadPairs(ids) {
    const forUser = uid();
    const run = pairsRun += 1;
    const get = async (path) => {
      try { return (await db.ref(path).once('value')).val(); } catch (error) { return null; }
    };
    const pairs = await Promise.all(Object.keys(ids || {}).map(async (id) => {
      const pair = await get(`pairs/${id}`);
      if (!pair) return null;
      const other = pair.u1 === forUser ? pair.u2 : pair.u1;
      return { id, ...pair, other, name: readProfile(other, await get(`profiles/${other}`))?.name || 'PeerFuse student' };
    }));
    if (!state.user || state.user.uid !== forUser || run !== pairsRun) return;
    state.pairs = pairs.filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
    state.pairsLoaded = true;
    // An accepted request is now a buddy, so it leaves the "waiting" list
    state.pairs.filter((p) => state.sent[p.other]).forEach((p) => db.ref(`users/${forUser}/sent/${p.other}`).remove());
    changed('pairs');
    showRequests();
  }

  /** Follow each request this student sent, so a decline is shown and not left waiting. */
  function watchSent(value) {
    const forUser = uid();
    const sent = value || {};
    Object.keys(stopSent).filter((to) => !sent[to]).forEach((to) => { stopSent[to](); delete stopSent[to]; delete state.sent[to]; });
    Object.entries(sent).forEach(([to, item]) => {
      state.sent[to] = { ...item, status: state.sent[to]?.status || 'pending' };
      if (stopSent[to]) return;
      stopSent[to] = watch(`requests/${to}/${forUser}`, (request) => {
        if (!state.sent[to]) return;
        state.sent[to].status = request ? request.status : 'closed';
        changed('sent');
      });
    });
    changed('sent');
  }

  function endSession() {
    stopSession.forEach((stop) => stop());
    Object.values(stopSent).forEach((stop) => stop());
    stopSession = [];
    stopSent = {};
    pending = [];
    Object.assign(state, { user: null, profile: null, requests: [], sent: {}, pairs: [], pairsLoaded: false, rooms: {}, myRoom: null, levels: {} });
  }

  // ---------- Buddy space ----------

  async function logSession(pair, session) {
    const ref = db.ref(`activity/${uid()}/sessions/${session.id}`);
    const existing = (await ref.once('value')).val();
    if (existing) return existing;
    const minutes = Math.min(240, Math.max(1, Math.round((session.endedAt - session.startedAt) / 60000)));
    const record = { pairId: pair.id, buddy: pair.name, subject: pair.subject, minutes, at: session.endedAt };
    await ref.set(record);
    return record;
  }

  const space = {
    watch: (pairId, fn) => watch(`spaces/${pairId}`, (value) => fn(value || {})),
    watchChat(pairId, fn) {
      const ref = db.ref(`chats/${pairId}`).orderByKey().limitToLast(200);
      const handler = ref.on('value', (snap) => fn(list(snap.val())), () => fn([]));
      return () => ref.off('value', handler);
    },
    send: (pairId, text) => db.ref(`chats/${pairId}`).push({ from: uid(), text, at: NOW }),
    addGoal: (pairId, text) => db.ref(`spaces/${pairId}/goals`).push({ text, done: false }),
    setGoal: (pairId, goalId, done) => db.ref(`spaces/${pairId}/goals/${goalId}/done`).set(done),
    removeGoal: (pairId, goalId) => db.ref(`spaces/${pairId}/goals/${goalId}`).remove(),
    /** Save notes together with whatever the buddy wrote since `base`. Returns the result. */
    async saveNotes(pairId, base, text) {
      const result = await db.ref(`spaces/${pairId}/notes`)
        .transaction((current) => StudyText.mergeNotes(base, text, current || ''), undefined, false);
      return result.snapshot.val() || '';
    },
    startTimer: (pairId, minutes) => db.ref(`spaces/${pairId}/timer`).set({ minutes, startedAt: NOW }),
    stopTimer: (pairId) => db.ref(`spaces/${pairId}/timer`).remove(),
    /** Start a session unless one is already running (both buddies may press at once). */
    start: (pairId) => db.ref(`spaces/${pairId}/session`).transaction((current) => (
      current && !current.endedAt ? undefined
        : { id: db.ref().push().key, startedAt: Date.now() + state.clockOffset })),
    finish: (pairId, session) => db.ref(`spaces/${pairId}`).update({
      'session/endedAt': NOW,
      timer: null,
      // Kept for the buddy, who may be elsewhere when the session ends
      [`history/${session.id}`]: { startedAt: session.startedAt, endedAt: NOW }
    }),
    /**
     * Copy a pair's finished sessions into this student's own history, each once.
     * @returns {Promise<Array>} The student's records, newest first
     */
    async log(pair, history) {
      const records = await Promise.all(list(history).filter((s) => s.endedAt).map(async (session) => (
        { ...await logSession(pair, session), id: session.id })));
      return records.sort((a, b) => b.at - a.at);
    },
    async rate(pair, sessionId, answers) {
      if (answers) {
        await db.ref('feedback').push({
          userId: uid(), buddyId: pair.other, sessionId, ...answers, timestamp: NOW, submittedAt: new Date().toISOString()
        });
      }
      await db.ref(`activity/${uid()}/sessions/${sessionId}/rated`).set(answers ? 'yes' : 'skipped');
    }
  };

  // ---------- Group rooms ----------

  async function leaveRoom() {
    if (!state.myRoom) return;
    const ref = db.ref(`rooms/${state.myRoom}/${uid()}`);
    state.myRoom = null;
    state.myGoal = '';
    await ref.onDisconnect().cancel();
    await ref.remove();
  }
  async function enterRoom() {
    const ref = db.ref(`rooms/${state.myRoom}/${uid()}`);
    const { profile } = state;
    // The rules only accept the student's own profile name here
    const name = profile?.published && PF.displayName(profile.username) === profile.username ? profile.username : 'PeerFuse student';
    await ref.onDisconnect().remove();
    await ref.set({ name, goal: state.myGoal || '', at: NOW });
  }
  const rooms = {
    /** Everyone in a room must get the same link, so the first visitor creates it for good. */
    async link(subjectId) {
      const ref = db.ref(`roomLinks/${subjectId}`);
      const existing = (await ref.once('value')).val();
      if (existing) return videoLink(existing);
      try { await ref.set(randomId()); } catch (error) { /* someone else created it first */ }
      return videoLink((await ref.once('value')).val());
    },
    async join(subjectId, goal) {
      await leaveRoom();
      state.myRoom = subjectId;
      state.myGoal = goal;
      try { await enterRoom(); } catch (error) { state.myRoom = null; throw error; }
      changed('rooms');
    },
    leave: async () => { await leaveRoom(); changed('rooms'); }
  };

  // ---------- Progress ----------

  async function saveQuiz(subjectId, correct, total) {
    const percent = Math.round((correct / total) * 100);
    await db.ref(`activity/${uid()}/quizzes`).push({ subject: subjectId, correct, total, percent, at: NOW });
    await db.ref(`users/${uid()}/levels/${subjectId}`).set(percent);
    state.levels = { ...state.levels, [subjectId]: percent };
    // Profiles can be read by other students, so they only hold which half the score was in.
    // That is all matching needs to pair students who find the same subject hard
    if (state.profile?.published) {
      const level = percent < 50 ? 25 : 75;
      await db.ref(`profiles/${uid()}/levels/${subjectId}`).set(level);
      state.profile.levels = { ...state.profile.levels, [subjectId]: level };
    }
  }
  async function loadActivity() {
    // Pick up sessions that ended while this student was elsewhere
    await Promise.all(state.pairs.map(async (pair) => {
      try { await space.log(pair, (await db.ref(`spaces/${pair.id}/history`).once('value')).val()); } catch (error) { console.warn(error.message); }
    }));
    const value = (await db.ref(`activity/${uid()}`).once('value')).val() || {};
    return { quizzes: list(value.quizzes).sort((a, b) => a.at - b.at), sessions: list(value.sessions).sort((a, b) => b.at - a.at) };
  }

  // ---------- AI backend ----------

  let backend = null;
  /** The local backend when START_PEERFUSE.bat is running it, otherwise the deployed one. */
  function backendUrl() {
    backend = backend || (async () => {
      if (config.isLocal) {
        try {
          const response = await fetch(`${config.localBackendUrl}/health`, { signal: AbortSignal.timeout(1500) });
          if (response.ok) return config.localBackendUrl;
        } catch (error) { /* not running locally */ }
        if (config.useEmulator) return config.localBackendUrl; // tests must never reach the real one
      }
      return config.backendUrl;
    })();
    return backend;
  }

  async function ai(path, body) {
    const fail = (message) => Object.assign(new Error(message), { userMessage: message });
    let response;
    try {
      response = await fetch(`${await backendUrl()}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await state.user.getIdToken()}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(150000)
      });
    } catch (error) {
      backend = null;
      throw fail('The study assistant could not be reached. Check your connection and try again.');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.content) throw fail(data.error || 'The study assistant had a problem. Please try again.');
    return data.content;
  }

  PF.data = {
    state, auth, isComplete, videoLink,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    now: () => Date.now() + state.clockOffset,
    async signedIn(user) {
      endSession();
      state.user = user;
      await loadOwnProfile();
      startSession();
    },
    signedOut: endSession,
    /** Leave any room first: once signed out, the database would refuse the removal. */
    async signOut() {
      // Offline, the removal can't finish; the server clears the room by itself in that case
      await Promise.race([leaveRoom().catch(() => {}), new Promise((done) => { setTimeout(done, 3000); })]);
      endSession();
      await auth.signOut();
    },
    saveProfile, findBuddies, sendRequest, acceptRequest, declineRequest, clearSent, removeBuddy,
    space, rooms, saveQuiz, loadActivity, ai
  };
})(window.PF);
