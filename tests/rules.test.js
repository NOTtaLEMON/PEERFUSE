/**
 * Database rules, checked against the local emulator (never the real project).
 * Run: firebase emulators:exec --project demo-peerfuse --only auth,database "node --test tests/rules.test.js"
 */
const test = require('node:test');
const assert = require('node:assert');
const DB = 'http://127.0.0.1:9000';
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo';
const NOW = { '.sv': 'timestamp' };

async function newUser(name) {
  const body = JSON.stringify({ email: `${name}${Date.now()}@example.com`, password: 'test-only', returnSecureToken: true });
  const user = await (await fetch(AUTH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })).json();
  const call = (method) => async (path, value) => (await fetch(
    `${DB}/${path}.json?ns=demo-peerfuse-default-rtdb&auth=${user.idToken}`, { method, body: value === undefined ? undefined : JSON.stringify(value) })).status;
  const me = { uid: user.localId, get: call('GET'), put: call('PUT'), patch: call('PATCH'), remove: call('DELETE') };
  assert.equal(await me.put(`profiles/${me.uid}`, { uid: me.uid, username: name }), 200);
  return me;
}
const ok = async (promise) => assert.equal(await promise, 200);
const denied = async (promise) => assert.equal(await promise, 401);

test('rules', async (t) => {
  const [asha, ben, eve] = await Promise.all(['Asha', 'Ben', 'Eve'].map(newUser));
  const request = { fromName: 'Asha', subject: 'calculus', score: 90, status: 'pending', createdAt: NOW };
  const pairId = `${asha.uid}_${ben.uid}`;
  const accept = (by, u1, u2) => by.patch('', {
    [`pairs/${u1}_${u2}`]: { u1, u2, subject: 'calculus', room: 'PeerFuse-0123456789abcdef', createdAt: NOW },
    [`userPairs/${u1}/${u1}_${u2}`]: true, [`userPairs/${u2}/${u1}_${u2}`]: true, [`requests/${u2}/${u1}`]: null
  });

  await t.test('profiles: readable by students, writable by the owner, never with an email', async () => {
    await ok(eve.get(`profiles/${asha.uid}`));
    await denied(eve.put(`profiles/${asha.uid}/username`, 'Hacked'));
    await denied(asha.put(`profiles/${asha.uid}/email`, 'a@example.com'));
    assert.equal((await fetch(`${DB}/profiles.json?ns=demo-peerfuse-default-rtdb`)).status, 401);
  });
  await t.test('subject lists: readable by students, each entry writable by its owner', async () => {
    const entry = (by) => `subjects/calculus/strengths/${by.uid}`;
    await ok(asha.put(entry(asha), true));
    await ok(eve.get('subjects/calculus/strengths'));
    assert.equal((await fetch(`${DB}/subjects/calculus.json?ns=demo-peerfuse-default-rtdb`)).status, 401);
    await denied(eve.put(entry(ben), true)); // listing someone else
    await denied(eve.remove(entry(asha))); // hiding someone else
    await denied(eve.remove('subjects/calculus'));
    await denied(asha.put(entry(asha), 'Asha')); // ids only, no details
    await denied(asha.put(`subjects/calculus/experts/${asha.uid}`, true));
    await ok(asha.remove(entry(asha)));
  });
  await t.test('a profile and its list entries are saved together or not at all', async () => {
    const save = (username, owner) => asha.patch('', { [`profiles/${asha.uid}/username`]: username, [`subjects/algorithms/strengths/${owner.uid}`]: true, [`subjects/calculus/strengths/${asha.uid}`]: null });
    await denied(save('Changed', eve));
    const stored = await (await fetch(`${DB}/profiles/${asha.uid}/username.json?ns=demo-peerfuse-default-rtdb`, { headers: { Authorization: 'Bearer owner' } })).json();
    assert.equal(stored, 'Asha');
    await ok(save('Asha', asha));
  });
  await t.test('private data stays private', async () => {
    await ok(asha.put(`activity/${asha.uid}/quizzes/q1`, { percent: 40 }));
    for (const path of ['', 'users', `users/${asha.uid}`, `activity/${asha.uid}`, `requests/${ben.uid}`, 'feedback', 'pairs']) await denied(eve.get(path));
  });
  await t.test('requests: only as yourself, under your own name, with a number as score', async () => {
    await denied(eve.put(`requests/${ben.uid}/${asha.uid}`, request));
    await denied(eve.put(`requests/${ben.uid}/${eve.uid}`, request));
    await denied(asha.put(`requests/${ben.uid}/${asha.uid}`, { ...request, score: '<img src=x onerror=alert(1)>' }));
    await denied(accept(ben, asha.uid, ben.uid)); // nothing was asked yet
    await ok(asha.put(`requests/${ben.uid}/${asha.uid}`, request));
    await ok(asha.get(`requests/${ben.uid}/${asha.uid}`));
  });
  await t.test('only the person asked can accept', async () => {
    await denied(accept(asha, asha.uid, ben.uid));
    await denied(accept(eve, asha.uid, ben.uid));
    await ok(accept(ben, asha.uid, ben.uid));
  });
  await t.test('chat and shared space: buddies only, no writing as someone else', async () => {
    const message = (from) => ({ from, text: 'Hi', at: NOW });
    await ok(asha.put(`chats/${pairId}/m1`, message(asha.uid)));
    await ok(ben.get(`chats/${pairId}`));
    await denied(ben.put(`chats/${pairId}/m2`, message(asha.uid)));
    await denied(ben.put(`chats/${pairId}/m1`, message(ben.uid)));
    await denied(eve.get(`chats/${pairId}`));
    await denied(eve.put(`spaces/${pairId}/notes`, 'x'));
    await ok(ben.put(`spaces/${pairId}/notes`, 'Chapter 2'));
    await denied(eve.put(`userPairs/${eve.uid}/${pairId}`, true));
  });
  await t.test('a declined request stays declined', async () => {
    await ok(eve.put(`requests/${ben.uid}/${eve.uid}`, { ...request, fromName: 'Eve' }));
    await ok(ben.put(`requests/${ben.uid}/${eve.uid}/status`, 'declined'));
    await denied(eve.put(`requests/${ben.uid}/${eve.uid}`, { ...request, fromName: 'Eve' }));
    await denied(eve.remove(`requests/${ben.uid}/${eve.uid}`));
  });
  await t.test('asking someone clears what they asked before, so a decline is not forever', async () => {
    const back = { ...request, fromName: 'Ben' };
    await ok(ben.patch('requests', { [`${eve.uid}/${ben.uid}`]: back, [`${ben.uid}/${eve.uid}`]: null }));
    await ok(eve.patch('requests', { [`${ben.uid}/${eve.uid}`]: { ...request, fromName: 'Eve' }, [`${eve.uid}/${ben.uid}`]: null }));
    await ok(ben.patch('requests', { [`${eve.uid}/${ben.uid}`]: back, [`${ben.uid}/${eve.uid}`]: null }));
  });
  await t.test('one pair per two students, and accepting uses up the request', async () => {
    await ok(asha.put(`requests/${eve.uid}/${asha.uid}`, request));
    const pair = `${asha.uid}_${eve.uid}`;
    const keep = { [`pairs/${pair}`]: { u1: asha.uid, u2: eve.uid, subject: 'calculus', room: 'PeerFuse-0123456789abcdef', createdAt: NOW } };
    await denied(eve.patch('', keep));
    await ok(accept(eve, asha.uid, eve.uid));
    await ok(eve.put(`requests/${asha.uid}/${eve.uid}`, { ...request, fromName: 'Eve' }));
    await denied(accept(asha, eve.uid, asha.uid));
  });
  await t.test('profiles hold sensible values', async () => {
    await denied(asha.put(`profiles/${asha.uid}/timeZone`, 5));
    await denied(asha.put(`profiles/${asha.uid}/levels/calculus`, 'x'));
    await ok(asha.put(`profiles/${asha.uid}/levels/calculus`, 25));
  });
  await t.test('group rooms: enter as yourself, and a room link never changes', async () => {
    const room = `room-${asha.uid.toLowerCase()}`;
    await ok(asha.put(`rooms/calculus/${asha.uid}`, { name: 'Asha', at: NOW }));
    await denied(eve.put(`rooms/calculus/${asha.uid}`, { name: 'Eve', at: NOW }));
    await denied(eve.put(`rooms/calculus/${eve.uid}`, { name: 'Asha', at: NOW }));
    await denied(eve.remove(`rooms/calculus/${asha.uid}`));
    await denied(eve.put(`roomLinks/${room}`, 'javascript:alert(1)'));
    await ok(asha.put(`roomLinks/${room}`, 'PeerFuse-0123456789abcdef'));
    await denied(eve.put(`roomLinks/${room}`, 'PeerFuse-fedcba9876543210'));
    await ok(asha.remove(`rooms/calculus/${asha.uid}`));
  });
  await t.test('feedback can be sent, not read or forged', async () => {
    await ok(asha.put(`feedback/${pairId}`, { userId: asha.uid, matchRelevance: 4 }));
    await denied(asha.get(`feedback/${pairId}`));
    await denied(eve.put('feedback/forged', { userId: asha.uid }));
  });
  await t.test('either buddy can end the pairing, nobody else', async () => {
    const end = (by) => by.patch('', { [`chats/${pairId}`]: null, [`spaces/${pairId}`]: null, [`userPairs/${asha.uid}/${pairId}`]: null, [`userPairs/${ben.uid}/${pairId}`]: null, [`pairs/${pairId}`]: null });
    await denied(end(eve));
    await ok(end(asha));
  });
});
