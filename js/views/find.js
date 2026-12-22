/** Find a study buddy for one subject. */
(function (PF) {
  const { $, html, render, data } = PF;
  const { state } = data;

  const KINDS = {
    'they-teach': (s) => `Can help you with ${s}`,
    'you-teach': (s) => `Needs help with ${s}`,
    'both-learning': (s) => `Also learning ${s}`,
    'both-strong': (s) => `Also good at ${s}`
  };
  const timeLabel = (value) => PF.TIMES.find(([v]) => v === value)?.[1] || '';

  PF.views.find = (main, id) => {
    const subject = Catalog.subject(id);
    if (!subject) return PF.views.notFound(main);
    const title = 'Find a study buddy';
    if (!data.isComplete(state.profile)) {
      render(main, html`${PF.subjectHeader(subject, title)}
        <p>We need to know what you are good at and what you want help with before we can match you.</p>
        <a class="button primary" href="#/profile">Set up your profile</a>`);
      return title;
    }
    const options = { skillPairing: 'complementary', availability: state.profile.availability, timeImportance: 'important' };
    const select = (key, label, choices) => html`<div><label for="opt-${key}">${label}</label>
      <select id="opt-${key}" data-opt="${key}">${choices.map(([value, text]) => html`<option value="${value}" ${options[key] === value ? 'selected' : ''}>${text}</option>`)}</select></div>`;

    render(main, html`${PF.subjectHeader(subject, title)}
      <p class="muted">For ${subject.label}, best match first.</p>
      <details class="more"><summary>Change what we look for</summary>
        <div class="grid-3">
          ${select('skillPairing', 'Study with', [['complementary', 'Someone with opposite strengths'], ['same', 'Someone at the same stage'], ['both', 'Either']])}
          ${select('availability', 'Time of day', PF.TIMES.map(([v, label]) => [v, label]))}
          ${select('timeImportance', 'Matching time is', [['must', 'Required'], ['very', 'Very important'], ['important', 'Important'], ['flexible', 'Not important']])}
        </div>
      </details>
      <div id="matches"></div>`);

    let matches = [];
    let widened = false;
    let latest = 0;

    function draw() {
      if (!matches.length) {
        render('matches', html`<div class="empty"><h2>Nobody fits yet</h2>
          <p>New students join all the time. Until then you can study with whoever is in the room, or practise on your own.</p>
          <div class="actions"><a class="button" href="#/s/${id}/room">Go to the study room</a><a class="button" href="#/s/${id}/quiz">Take a quiz</a></div></div>`);
        return;
      }
      render('matches', html`
        ${widened ? html`<p class="notice">Nobody with opposite strengths right now, so these students are at the same stage as you.</p>` : ''}
        <ul class="people">${matches.map((m, i) => {
          const pair = state.pairs.find((p) => p.other === m.user.uid);
          const sent = state.sent[m.user.uid];
          const incoming = state.requests.some((r) => r.id === m.user.uid);
          const skills = m.breakdown.matchedSkills.map((s) => KINDS[s.kind](Catalog.label(Catalog.slug(s.skill))));
          return html`<li>
            <div class="person"><h2>${m.user.name}</h2>
              <p>${skills.join('. ')}.</p>
              <p class="muted">${[timeLabel(m.user.availability), m.user.preferredMode].filter(Boolean).join(', ')}</p>
              <details class="why"><summary>${Math.max(0, Math.round((m.score / m.breakdown.maxScore) * 100))}% match</summary>
                <ul>${m.breakdown.reasons.map((r) => html`<li>${r.replace(/^[✓✗]\s*/, '')}</li>`)}</ul></details>
            </div>
            <div>${pair ? html`<a class="button" href="#/buddies/${pair.id}">Open</a>`
              : sent && sent.status === 'pending' ? html`<span class="muted">Request sent</span>`
              : sent && sent.status === 'declined' ? html`<span class="muted">Not available</span>`
              : html`<button type="button" class="${i === 0 ? 'primary' : ''}" data-ask="${i}">${incoming ? 'Accept request' : 'Ask to study'}</button>`}</div>
          </li>`;
        })}</ul>`);
      main.querySelectorAll('[data-ask]').forEach((button) => button.addEventListener('click', () => PF.busy(button, async () => {
        const match = matches[Number(button.dataset.ask)];
        const result = await data.sendRequest(match, id);
        PF.toast(result === 'accepted' ? `You and ${match.user.name} are now study buddies` : `Request sent to ${match.user.name}`, 'success');
      }, 'The request was not sent. Please try again.')));
    }

    async function search() {
      const run = latest += 1;
      render('matches', html`<p class="loading" role="status">Looking for students</p>`);
      try {
        const found = await data.findBuddies(id, options);
        if (run !== latest || !$('matches')) return;
        ({ matches, widened } = found);
        draw();
      } catch (error) {
        console.error(error);
        if (run !== latest || !$('matches')) return;
        render('matches', html`<div class="empty"><p>We could not load other students. Check your connection.</p>
          <button type="button" id="retry-btn">Try again</button></div>`);
        $('retry-btn').addEventListener('click', search);
      }
    }

    main.querySelectorAll('[data-opt]').forEach((s) => s.addEventListener('change', () => { options[s.dataset.opt] = s.value; search(); }));
    PF.onLeave(data.onChange((what) => { if (what !== 'rooms' && matches.length) draw(); }));
    PF.onLeave(() => { latest = -1; });
    search();
    return title;
  };
})(window.PF);
