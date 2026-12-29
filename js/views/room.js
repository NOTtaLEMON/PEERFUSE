/** Group study room for a subject. Being "in" the room is separate from the video tab. */
(function (PF) {
  const { $, html, render, data } = PF;
  const { state } = data;

  PF.views.room = (main, id) => {
    const subject = Catalog.subject(id);
    if (!subject) return PF.views.notFound(main);
    render(main, html`${PF.subjectHeader(subject, `${subject.label} study room`)}
      <p>Work alongside other students on video. Camera and microphone are up to you.</p>
      <div id="room"></div>`);
    let link = null;
    let failed = false;
    let goal = '';

    function draw() {
      const people = state.rooms[id] || [];
      const inside = state.myRoom === id;
      render('room', html`
        ${inside ? html`<div class="panel"><p><strong>You are in this room.</strong> Others can see your name here until you leave or close PeerFuse.</p>
          <div class="actions"><a class="button primary" href="${link}" target="_blank" rel="noopener">Open video</a><button type="button" id="leave-btn">Leave room</button></div>
          <p class="hint">Video runs on meet.ffmuc.net, a free community Jitsi server, and opens in a new tab. No account needed.</p></div>`
        : html`<form id="join-form" class="panel"><label for="goal">What will you work on? (optional)</label>
          <input id="goal" maxlength="120" value="${goal}">
          ${failed ? html`<p class="error" role="alert">The room could not be opened. Check your connection and reload.</p>` : ''}
          <button class="primary" ${link ? '' : 'disabled'}>Join room</button></form>`}
        <h2>In the room now</h2>
        ${people.length ? html`<ul class="rows">${people.map((p) => html`<li class="row"><span class="row-title">${PF.displayName(p.name)}${p.id === state.user.uid ? ' (you)' : ''}</span><span class="muted">${p.goal || ''}</span></li>`)}</ul>`
          : html`<p class="muted">Nobody yet. Join and others will see that the room is open.</p>`}`);
      $('goal')?.addEventListener('input', (e) => { goal = e.target.value; });
      $('join-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        PF.busy(e.submitter, () => data.rooms.join(id, goal.trim()), 'You could not join. Please try again.');
      });
      $('leave-btn')?.addEventListener('click', (e) => PF.busy(e.target, () => data.rooms.leave()));
    }

    draw();
    data.rooms.link(id).then((url) => { link = url; failed = !url; }, (error) => { console.error(error); failed = true; })
      .then(() => { if ($('join-form') || $('leave-btn')) draw(); });
    PF.onLeave(data.onChange((what) => {
      if (what !== 'rooms') return;
      const typing = document.activeElement?.id === 'goal';
      draw();
      if (typing && $('goal')) { $('goal').focus(); $('goal').setSelectionRange(goal.length, goal.length); }
    }));
    return `${subject.label} study room`;
  };
})(window.PF);
