/** Browsing: all domains, one domain, one subject. */
(function (PF) {
  const { html, render, data } = PF;
  const { state } = data;

  // Large symbols that make the domains easy to tell apart
  const SYMBOLS = {
    mathematics: '∫', 'basic-sciences': 'λ', 'computer-science': '{ }', electronics: '01',
    electrical: 'Ω', mechanical: 'τ', civil: '△', 'communication-management': '“ ”'
  };
  PF.SYMBOLS = SYMBOLS;

  const subjectLink = (id) => html`<a href="#/s/${id}">${Catalog.label(id)}</a>`;
  /** What the student said about a subject in their profile. */
  const standing = (id) => {
    if (state.profile?.strong.includes(id)) return 'Good at';
    if (state.profile?.learning.includes(id)) return 'Learning';
    return '';
  };
  PF.crumbs = (...parts) => html`<nav class="crumbs" aria-label="Breadcrumb"><a href="#/subjects">All subjects</a>
    ${parts.map(([label, path]) => html`<span aria-hidden="true">/</span><a href="#${path}">${label}</a>`)}</nav>`;

  /** Coloured heading. Each domain keeps its colour on all of its pages. */
  const band = (domainId, title, ...crumbs) => html`<div class="band dom-${domainId}">
    <div>${PF.crumbs(...crumbs)}<h1>${title}</h1></div><span class="symbol" aria-hidden="true">${SYMBOLS[domainId] || ''}</span></div>`;

  /** The one thing worth doing next, so nobody has to choose from everything at once. */
  function suggestion() {
    const { profile, levels, requests, pairs } = state;
    if (!data.isComplete(profile)) {
      return { title: 'Set up your profile', text: 'Tell us what you are good at and what you need help with. It takes about a minute.',
        main: ['Set up your profile', '/profile'], other: ['Look at the subjects', '/subjects'] };
    }
    if (requests.length) {
      return { title: `${PF.displayName(requests[0].fromName)} wants to study with you`, text: `They asked about ${Catalog.label(requests[0].subject)}.`,
        main: ['Answer the request', '/buddies'] };
    }
    const tried = (id) => typeof levels?.[id] === 'number';
    const weakest = profile.learning.filter((id) => tried(id) && levels[id] < 60).sort((x, y) => levels[x] - levels[y])[0];
    const subject = weakest || profile.learning.find((id) => !tried(id));
    if (!subject) {
      return { title: `Keep ${Catalog.label(profile.learning[0])} fresh`, text: `You got ${levels[profile.learning[0]]}% in your last quiz. A short revision helps it stick.`,
        main: ['Revise a topic', `/s/${profile.learning[0]}/revise`], other: ['Take a quiz', `/s/${profile.learning[0]}/quiz`] };
    }
    const buddy = pairs.find((p) => p.subject === subject);
    const quiz = ['Take a quiz', `/s/${subject}/quiz`];
    const partner = buddy ? [`Study with ${buddy.name}`, `/buddies/${buddy.id}`] : ['Find a study buddy', `/s/${subject}/find`];
    return weakest
      ? { title: `Work on ${Catalog.label(subject)} next`, text: `You got ${levels[subject]}% in your last quiz.${buddy ? ` ${buddy.name} can study it with you.` : ' A study buddy could help.'}`, main: partner, other: quiz }
      : { title: `Start with ${Catalog.label(subject)}`, text: 'Five questions show you where you stand.', main: quiz, other: partner };
  }

  PF.views.today = (main) => {
    const draw = () => {
      const next = suggestion();
      const mine = state.profile ? [...state.profile.learning, ...state.profile.strong] : [];
      const rooms = Object.entries(state.rooms);
      render(main, html`
        <section class="next"><h1>${next.title}</h1><p>${next.text}</p>
          <div class="actions"><a class="button primary" href="#${next.main[1]}">${next.main[0]}</a>
            ${next.other ? html`<a class="quiet" href="#${next.other[1]}">${next.other[0]}</a>` : ''}</div></section>
        <div class="columns">
          ${mine.length ? html`<section><h2>Your subjects</h2><ul class="rows">${mine.map((id) => html`<li><a class="row" href="#/s/${id}">
            <span class="row-title">${Catalog.label(id)}</span><span class="muted">${typeof state.levels?.[id] === 'number' ? `Last quiz ${state.levels[id]}%` : standing(id)}</span></a></li>`)}</ul></section>` : ''}
          ${state.pairs.length ? html`<section><h2>Your buddies</h2><ul class="rows">${state.pairs.slice(0, 4).map((p) => html`<li><a class="row" href="#/buddies/${p.id}">
            <span class="row-title">${p.name}</span><span class="muted">${Catalog.label(p.subject)}</span></a></li>`)}</ul></section>` : ''}
          ${rooms.length ? html`<section><h2>Studying now</h2><ul class="rows">${rooms.map(([id, people]) => html`<li><a class="row" href="#/s/${id}/room">
            <span class="row-title">${Catalog.label(id)}</span><span class="muted">${PF.plural(people.length, 'student')} in the room</span></a></li>`)}</ul></section>` : ''}
        </div>`);
    };
    draw();
    PF.onLeave(data.onChange(() => {
      // Redrawing would throw a keyboard user back to the top of the page
      const focused = main.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
      draw();
      if (focused) main.querySelector(`a[href="${focused}"]`)?.focus();
    }));
    return 'Today';
  };

  PF.views.shelf = (main) => {
    render(main, html`<h1>What are you studying today?</h1>
      <ul class="shelf">${Catalog.domains.map((d) => html`<li><a class="dom-${d.id}" href="#/d/${d.id}">
        <span class="book-title">${d.name}</span><span class="symbol" aria-hidden="true">${SYMBOLS[d.id]}</span></a></li>`)}</ul>
      <p class="muted">Each book is a domain. Open one to see its subjects.</p>`);
    return 'All subjects';
  };

  PF.views.domain = (main, id) => {
    const domain = Catalog.domain(id);
    if (!domain) return PF.views.notFound(main);
    render(main, html`${band(id, domain.name)}
      <ul class="rows">${domain.subjects.map((s) => html`<li><a class="row" href="#/s/${s.id}">
        <span class="row-title">${s.label}</span><span class="muted">${standing(s.id)}</span></a></li>`)}</ul>`);
    return domain.name;
  };

  PF.views.subject = (main, id) => {
    const subject = Catalog.subject(id);
    if (!subject) return PF.views.notFound(main);
    const level = state.levels?.[id];
    const helping = state.profile?.strong.includes(id);
    render(main, html`${band(subject.domainId, subject.label, [subject.domainName, `/d/${subject.domainId}`])}
      <p class="muted">${[standing(id), typeof level === 'number' ? `${standing(id) ? 'last' : 'Last'} quiz ${level}%` : ''].filter(Boolean).join(', ') || 'What would you like to do?'}</p>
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
  PF.subjectHeader = (subject, title) => band(subject.domainId, title, [subject.domainName, `/d/${subject.domainId}`], [subject.label, `/s/${subject.id}`]);
  PF.subjectLink = subjectLink;
})(window.PF);
