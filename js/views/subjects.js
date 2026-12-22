/** Browsing: all domains, one domain, one subject. */
(function (PF) {
  const { html, render, data } = PF;
  const { state } = data;

  // Large symbols that make the domains easy to tell apart
  const SYMBOLS = {
    mathematics: '∫', 'basic-sciences': 'λ', 'computer-science': '{ }', electronics: '01',
    electrical: 'Ω', mechanical: 'τ', civil: '△', 'communication-management': '“ ”'
  };

  const subjectLink = (id) => html`<a href="#/s/${id}">${Catalog.label(id)}</a>`;
  /** What the student said about a subject in their profile. */
  const standing = (id) => {
    if (state.profile?.strong.includes(id)) return 'Good at';
    if (state.profile?.learning.includes(id)) return 'Learning';
    return '';
  };
  PF.crumbs = (...parts) => html`<nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Subjects</a>
    ${parts.map(([label, path]) => html`<span aria-hidden="true">/</span><a href="#${path}">${label}</a>`)}</nav>`;

  PF.views.home = (main) => {
    const mine = state.profile ? [...state.profile.learning, ...state.profile.strong] : [];
    render(main, html`
      ${mine.length ? html`<section><h1>Your subjects</h1>
        <ul class="rows">${mine.map((id) => html`<li><a class="row" href="#/s/${id}">
          <span class="row-title">${Catalog.label(id)}</span><span class="muted">${standing(id)}</span></a></li>`)}</ul></section>`
      : html`<section class="notice"><h1>Choose a subject to start</h1>
        <p>To find a study buddy you also need a profile. It takes about a minute.</p>
        <a class="button primary" href="#/profile">Set up your profile</a></section>`}
      <section id="open-rooms"></section>
      <section><h2>All domains</h2>
        <ul class="domains">${Catalog.domains.map((d) => html`<li><a href="#/d/${d.id}">
          <span class="symbol" aria-hidden="true">${SYMBOLS[d.id] || ''}</span>
          <strong>${d.name}</strong>
          <span class="muted">${d.subjects.slice(0, 3).map((s) => s.label).join(', ')}${d.subjects.length > 3 ? ` and ${d.subjects.length - 3} more` : ''}</span></a></li>`)}</ul>
      </section>`);

    const drawRooms = () => {
      const open = Object.entries(state.rooms);
      render('open-rooms', open.length ? html`<h2>Studying now</h2>
        <ul class="rows">${open.map(([id, people]) => html`<li><a class="row" href="#/s/${id}/room">
          <span class="row-title">${Catalog.label(id)} room</span><span class="muted">${PF.plural(people.length, 'student')}</span></a></li>`)}</ul>` : '');
    };
    drawRooms();
    PF.onLeave(data.onChange((what) => { if (what === 'rooms') drawRooms(); }));
    return 'Subjects';
  };

  PF.views.domain = (main, id) => {
    const domain = Catalog.domain(id);
    if (!domain) return PF.views.notFound(main);
    render(main, html`${PF.crumbs()}<div class="domain-head"><h1>${domain.name}</h1><span class="symbol" aria-hidden="true">${SYMBOLS[id] || ''}</span></div>
      <ul class="rows">${domain.subjects.map((s) => html`<li><a class="row" href="#/s/${s.id}">
        <span class="row-title">${s.label}</span><span class="muted">${standing(s.id)}</span></a></li>`)}</ul>`);
    return domain.name;
  };

  PF.views.subject = (main, id) => {
    const subject = Catalog.subject(id);
    if (!subject) return PF.views.notFound(main);
    const level = state.levels?.[id];
    const helping = state.profile?.strong.includes(id);
    render(main, html`${PF.crumbs([subject.domainName, `/d/${subject.domainId}`])}
      <h1>${subject.label}</h1>
      <p class="muted">${[standing(id), typeof level === 'number' ? `Last quiz ${level}%` : ''].filter(Boolean).join(', ') || 'What would you like to do?'}</p>
      <ul class="tasks">
        <li><a href="#/s/${id}/find"><strong>Find a study buddy</strong><span>${helping ? 'Meet someone who needs help with this' : 'Meet someone who can help you with this'}</span></a></li>
        <li><a href="#/s/${id}/quiz"><strong>Take a quiz</strong><span>5 or 10 questions, with explanations</span></a></li>
        <li><a href="#/s/${id}/revise"><strong>Revise a topic</strong><span>Notes, flashcards or practice questions</span></a></li>
        <li><a href="#/s/${id}/room"><strong>Join the study room</strong><span id="room-status"></span></a></li>
      </ul>`);
    const drawRoom = () => {
      const count = (state.rooms[id] || []).length;
      render('room-status', count ? `${PF.plural(count, 'student')} there now` : 'Group video, open to everyone');
    };
    drawRoom();
    PF.onLeave(data.onChange((what) => { if (what === 'rooms') drawRoom(); }));
    return subject.label;
  };

  /** Heading shared by the four activities of a subject. */
  PF.subjectHeader = (subject, title) => html`${PF.crumbs([subject.domainName, `/d/${subject.domainId}`], [subject.label, `/s/${subject.id}`])}<h1>${title}</h1>`;
  PF.subjectLink = subjectLink;
})(window.PF);
