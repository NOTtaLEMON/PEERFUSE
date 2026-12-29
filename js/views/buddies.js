/** Requests and buddies, and the shared space for one buddy. */
(function (PF) {
  const { $, html, render, data } = PF;
  const { state, space } = data;

  PF.views.buddies = (main) => {
    render(main, html`<h1>Buddies</h1><div id="buddies"></div>`);
    function draw() {
      const waiting = Object.entries(state.sent).filter(([to, s]) => s.status !== 'closed' && !s.hidden && !state.pairs.some((p) => p.other === to));
      render('buddies', html`
        ${state.requests.length ? html`<section><h2>Requests for you</h2><ul class="people">${state.requests.map((r) => html`<li>
          <div class="person"><h3>${PF.displayName(r.fromName)}</h3><p>Wants to study ${Catalog.label(r.subject)}</p></div>
          <div class="actions"><button type="button" class="primary" data-accept="${r.id}">Accept</button><button type="button" data-decline="${r.id}">Decline</button></div></li>`)}</ul></section>` : ''}
        <section>${state.requests.length || waiting.length ? html`<h2>Your buddies</h2>` : ''}
          ${state.pairs.length ? html`<ul class="rows">${state.pairs.map((p) => html`<li><a class="row" href="#/buddies/${p.id}"><span class="row-title">${p.name}</span><span class="muted">${Catalog.label(p.subject)}</span></a></li>`)}</ul>`
          : !state.pairsLoaded ? html`<p class="loading" role="status">Loading</p>`
          : html`<p>You have no study buddies yet. Choose a subject, then ask someone to study.</p><a class="button ${state.requests.length ? '' : 'primary'}" href="#/subjects">Choose a subject</a>`}</section>
        ${waiting.length ? html`<section><h2>Sent by you</h2><ul class="rows">${waiting.map(([to, s]) => html`<li class="row"><span class="row-title">${PF.displayName(s.name)}</span>
          <span class="muted">${Catalog.label(s.subject)}. ${s.status === 'declined' ? 'Not available this time' : 'Waiting for an answer'}</span>
          <button type="button" class="link" data-clear="${to}">${s.status === 'declined' ? 'Remove' : 'Withdraw'}</button></li>`)}</ul></section>` : ''}`);
      const request = (id) => state.requests.find((r) => r.id === id);
      main.querySelectorAll('[data-accept]').forEach((b) => b.addEventListener('click', () => PF.busy(b, async () => {
        const pairId = await data.acceptRequest(request(b.dataset.accept));
        PF.go(`/buddies/${pairId}`);
      }, 'The request could not be accepted. It may have been withdrawn.')));
      main.querySelectorAll('[data-decline]').forEach((b) => b.addEventListener('click', () => PF.busy(b, () => data.declineRequest(request(b.dataset.decline)))));
      main.querySelectorAll('[data-clear]').forEach((b) => b.addEventListener('click', () => PF.busy(b, () => data.clearSent(b.dataset.clear))));
    }
    draw();
    PF.onLeave(data.onChange((what) => { if (what !== 'rooms') draw(); }));
    return 'Buddies';
  };

  const clock = (ms) => {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  };

  PF.views.space = (main, pairId) => {
    const open = () => {
      const pair = state.pairs.find((p) => p.id === pairId);
      if (pair) { showSpace(main, pair); return true; }
      if (!state.pairsLoaded) render(main, html`<p class="loading" role="status">Loading</p>`);
      else render(main, html`<h1>This buddy is no longer connected</h1><p><a href="#/buddies">Back to buddies</a></p>`);
      return false;
    };
    let shown = open();
    PF.onLeave(data.onChange((what) => {
      if (what !== 'pairs') return;
      if (!shown) shown = open();
      else if (!state.pairs.some((p) => p.id === pairId)) PF.go('/buddies');
    }));
    return state.pairs.find((p) => p.id === pairId)?.name || (state.pairsLoaded ? 'Buddy not connected' : 'Study space');
  };

  function showSpace(main, pair) {
    const link = data.videoLink(pair.room);
    document.title = `${pair.name} | PeerFuse`; // the buddy may load after the screen opens
    render(main, html`
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/buddies">Buddies</a></nav>
      <div class="space-head"><div><h1>${pair.name}</h1><p class="muted">${Catalog.label(pair.subject)}</p></div>
        <div class="actions"><button type="button" id="finish-btn" hidden>Finish session</button>
        <a class="button primary" id="video-btn" href="${link}" target="_blank" rel="noopener">Start video call</a></div></div>
      <p class="hint">Video runs on meet.ffmuc.net, a free community Jitsi server. No account needed.</p>
      <div id="review"></div>
      <div class="space">
        <section class="chat" aria-label="Chat"><h2>Chat</h2>
          <div id="messages" class="messages" role="log" tabindex="0" aria-label="Messages"></div>
          <form id="chat-form"><label class="sr-only" for="message">Message</label><input id="message" maxlength="1000" autocomplete="off" placeholder="Write a message"><button>Send</button></form>
        </section>
        <div class="space-side">
          <section><h2>Focus timer</h2><div id="timer"></div></section>
          <section><h2>Goals</h2><ul id="goals" class="goals"></ul>
            <form id="goal-form" class="inline"><label class="sr-only" for="goal-text">New goal</label><input id="goal-text" maxlength="200" autocomplete="off" placeholder="Add a goal"><button>Add</button></form></section>
          <section><h2><label for="notes">Shared notes</label></h2>
            <textarea id="notes" rows="8" maxlength="10000"></textarea><p class="hint" id="notes-status" role="status">You both see these notes.</p></section>
        </div>
      </div>
      <p><button type="button" class="link danger" id="remove-btn">Remove this buddy</button></p>`);

    let current = {};
    let saveTimer = null;
    let savedNotes = ''; // the version this student's typing started from
    let goalsShown = '';
    const reviewed = new Set();
    let timerShown = '';

    // ---------- Chat ----------
    PF.onLeave(space.watchChat(pair.id, (messages) => {
      const box = $('messages');
      if (!box) return;
      const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 60 || !box.children.length;
      render(box, messages.length ? messages.map((m) => html`<div class="message ${m.from === state.user.uid ? 'mine' : ''}">
        <p>${m.text}</p><small>${m.from === state.user.uid ? 'You' : pair.name}, ${PF.formatTime(m.at)}</small></div>`)
        : html`<p class="muted">Say hello and agree on a time to study.</p>`);
      if (atEnd) box.scrollTop = box.scrollHeight;
    }));
    $('chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = $('message').value.trim();
      if (!text) return;
      $('message').value = '';
      $('messages').scrollTop = $('messages').scrollHeight;
      space.send(pair.id, text).catch((error) => {
        console.error(error);
        if ($('message') && !$('message').value) $('message').value = text;
        PF.toast('Message not sent. Please try again.', 'error');
      });
    });

    // ---------- Timer ----------
    function drawTimer() {
      const timer = current.timer;
      const left = timer ? timer.startedAt + timer.minutes * 60000 - data.now() : 0;
      const mode = !timer ? 'off' : left > 0 ? 'on' : 'done';
      if (mode !== timerShown) {
        timerShown = mode;
        render('timer', mode === 'off' ? html`<div class="actions">${[25, 50].map((m) => html`<button type="button" data-minutes="${m}">${m} minutes</button>`)}</div>`
          : html`<p class="clock" id="clock" role="timer"></p><button type="button" id="stop-btn">${mode === 'on' ? 'Stop timer' : 'Clear'}</button>`);
        main.querySelectorAll('[data-minutes]').forEach((b) => b.addEventListener('click', () => PF.busy(b, async () => {
          await space.start(pair.id);
          await space.startTimer(pair.id, Number(b.dataset.minutes));
        })));
        $('stop-btn')?.addEventListener('click', (e) => PF.busy(e.target, () => space.stopTimer(pair.id)));
      }
      if ($('clock')) $('clock').textContent = mode === 'on' ? clock(left) : 'Time for a break';
    }
    const tick = setInterval(drawTimer, 1000);
    PF.onLeave(() => clearInterval(tick));

    // ---------- Notes ----------
    /** Show notes that changed elsewhere without moving this student's cursor in the text. */
    function setNotes(text) {
      const box = $('notes');
      const before = box.value;
      if (before === text) return;
      const [start, end] = [box.selectionStart, box.selectionEnd];
      let same = 0;
      while (same < before.length && before[same] === text[same]) same += 1;
      const move = (at) => (at <= same ? at : Math.max(same, at + text.length - before.length));
      box.value = text;
      if (document.activeElement === box) box.setSelectionRange(move(start), move(end));
    }

    let saving = null;
    async function saveNotes() {
      if (!saveTimer) return saving;
      clearTimeout(saveTimer);
      saveTimer = null;
      await saving;
      const text = $('notes') ? $('notes').value : unsaved;
      saving = (async () => {
        try {
          const merged = await space.saveNotes(pair.id, savedNotes, text);
          if ($('notes')) {
            // Keep anything typed while the save was on its way
            setNotes(StudyText.mergeNotes(text, $('notes').value, merged));
            if (!saveTimer) $('notes-status').textContent = 'Saved';
          }
          savedNotes = merged;
        } catch (error) {
          console.error(error);
          if ($('notes-status')) $('notes-status').textContent = 'Not saved. Keep a copy and try again.';
        }
        saving = null;
        if ($('notes') && !saveTimer && current.notes) { savedNotes = current.notes; setNotes(savedNotes); }
      })();
      return saving;
    }
    let unsaved = '';
    $('notes').addEventListener('input', () => {
      unsaved = $('notes').value;
      $('notes-status').textContent = 'Saving';
      saveTimer = saveTimer || setTimeout(saveNotes, 600);
    });
    window.addEventListener('pagehide', saveNotes);
    PF.onLeave(() => { window.removeEventListener('pagehide', saveNotes); return saveNotes(); });

    // ---------- Goals ----------
    function drawGoals() {
      const goals = Object.entries(current.goals || {});
      if (goalsShown === JSON.stringify(goals)) return;
      goalsShown = JSON.stringify(goals);
      const focused = $('goals').contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
      render('goals', goals.length ? goals.map(([id, g]) => html`<li><label class="option"><input type="checkbox" data-goal="${id}" ${g.done ? 'checked' : ''}> <span>${g.text}</span></label>
        <button type="button" class="link" data-drop="${id}" aria-label="Remove goal: ${g.text}">Remove</button></li>`) : html`<li class="muted">What do you want to finish today?</li>`);
      main.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('change', () => PF.busy(null, () => space.setGoal(pair.id, b.dataset.goal, b.checked))));
      main.querySelectorAll('[data-drop]').forEach((b) => b.addEventListener('click', () => PF.busy(b, () => space.removeGoal(pair.id, b.dataset.drop))));
      if (focused) (main.querySelector(focused.goal ? `[data-goal="${focused.goal}"]` : `[data-drop="${focused.drop}"]`) || $('goal-text')).focus();
    }
    $('goal-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = $('goal-text').value.trim();
      if (!text) return;
      $('goal-text').value = '';
      PF.busy(null, () => space.addGoal(pair.id, text), 'The goal was not added.');
    });

    // ---------- Session and rating ----------
    $('video-btn').addEventListener('click', () => { space.start(pair.id).catch((error) => console.error(error)); });
    $('finish-btn').addEventListener('click', (e) => PF.busy(e.target, () => space.finish(pair.id, current.session)));

    function drawSession() {
      const running = !!current.session && !current.session.endedAt;
      $('finish-btn').hidden = !running;
      $('video-btn').textContent = running ? 'Join video call' : 'Start video call';
    }

    /** Record finished sessions, and ask about the latest one if it has no rating yet. */
    async function checkHistory() {
      const history = current.history || {};
      const fresh = Object.keys(history).filter((id) => !reviewed.has(id));
      if (!fresh.length) return;
      fresh.forEach((id) => reviewed.add(id));
      try {
        const [latest] = await space.log(pair, history);
        // A rating that is being filled in stays, even if another session starts or ends
        if ($('review') && !$('review-form') && latest && !latest.rated) drawReview(latest.id, latest.minutes);
      } catch (error) {
        console.error(error);
        fresh.forEach((id) => reviewed.delete(id));
      }
    }

    function drawReview(sessionId, minutes) {
      render('review', html`<form id="review-form" class="panel"><h2>Session finished: ${PF.formatMinutes(minutes)}</h2>
        <fieldset><legend>How well did you match with ${pair.name}?</legend><div class="choices compact">${['Not at all', 'A little', 'Okay', 'Well', 'Very well'].map((label, i) => html`
          <label class="choice"><input type="radio" name="matchRelevance" value="${i + 1}" required><span>${label}</span></label>`)}</div></fieldset>
        <fieldset><legend>Did you have the same goals?</legend><div class="choices compact">${['Yes', 'Somewhat', 'No'].map((label) => html`
          <label class="choice"><input type="radio" name="goalsMatch" value="${label}" required><span>${label}</span></label>`)}</div></fieldset>
        <label for="comments">Anything we should improve? (optional)</label><textarea id="comments" rows="2" maxlength="1000"></textarea>
        <p class="hint">Only the PeerFuse team sees this, not your buddy.</p>
        <div class="actions"><button class="primary">Send rating</button><button type="button" id="skip-btn">Skip</button></div></form>`);
      const done = async (button, answers) => PF.busy(button, async () => {
        await space.rate(pair, sessionId, answers);
        render('review', '');
        if (answers) PF.toast('Thanks for the rating', 'success');
      }, 'The rating was not sent. Please try again.');
      $('review-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const form = new FormData(e.target);
        done(e.submitter, { matchRelevance: Number(form.get('matchRelevance')), goalsMatch: form.get('goalsMatch'), additionalComments: $('comments').value.trim() });
      });
      $('skip-btn').addEventListener('click', (e) => done(e.target, null));
    }

    $('remove-btn').addEventListener('click', (e) => {
      if (!window.confirm(`Remove ${pair.name}? This deletes your chat, goals and shared notes for both of you.`)) return;
      clearTimeout(saveTimer);
      saveTimer = null;
      PF.busy(e.target, () => data.removeBuddy(pair));
    });

    PF.onLeave(space.watch(pair.id, (value) => {
      if (!$('notes')) return;
      current = value;
      drawTimer();
      drawGoals();
      drawSession();
      checkHistory();
      // While this student is typing, the next save brings both versions together
      if (!saveTimer && !saving) {
        savedNotes = value.notes || '';
        setNotes(savedNotes);
      }
    }));
  }
})(window.PF);
