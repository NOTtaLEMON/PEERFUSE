/** A student's own results: study time, sessions and quiz scores by subject. */
(function (PF) {
  const { $, html, render, data } = PF;

  PF.views.progress = (main) => {
    let active = true;
    PF.onLeave(() => { active = false; });
    render(main, html`<h1>Progress</h1><div id="progress"><p class="loading" role="status">Loading</p></div>`);

    data.loadActivity().then(({ quizzes, sessions }) => {
      if (!active) return;
      if (!quizzes.length && !sessions.length) {
        render('progress', html`<p>Your quiz scores and study sessions will show up here.</p><a class="button primary" href="#/subjects">Choose a subject</a>`);
        return;
      }
      const bySubject = new Map();
      quizzes.forEach((q) => bySubject.set(q.subject, [...(bySubject.get(q.subject) || []), q.percent]));
      const subjects = [...bySubject].map(([id, scores]) => ({ id, scores, last: scores[scores.length - 1] })).sort((a, b) => a.last - b.last);
      const weak = subjects.filter((s) => s.last < 60);
      const minutes = sessions.reduce((sum, s) => sum + (s.minutes || 0), 0);

      render('progress', html`
        <dl class="facts"><div><dt>Studied with buddies</dt><dd>${PF.formatMinutes(minutes)}</dd></div>
          <div><dt>Sessions</dt><dd>${sessions.length}</dd></div><div><dt>Quizzes</dt><dd>${quizzes.length}</dd></div></dl>
        ${weak.length ? html`<section><h2>Work on next</h2><ul class="rows">${weak.slice(0, 3).map((s) => html`<li><a class="row" href="#/s/${s.id}"><span class="row-title">${Catalog.label(s.id)}</span><span class="muted">Last quiz ${s.last}%</span></a></li>`)}</ul></section>` : ''}
        ${subjects.length ? html`<section><h2>Quiz scores</h2><div class="table-wrap"><table><thead><tr><th scope="col">Subject</th><th scope="col">Last 5 scores, oldest first</th><th scope="col">Best</th></tr></thead>
          <tbody>${subjects.map((s) => html`<tr><th scope="row">${PF.subjectLink(s.id)}</th><td>${s.scores.slice(-5).map((p) => `${p}%`).join(', ')}</td><td>${Math.max(...s.scores)}%</td></tr>`)}</tbody></table></div></section>` : ''}
        ${sessions.length ? html`<section><h2>Recent sessions</h2><ul class="rows">${sessions.slice(0, 10).map((s) => html`<li class="row"><span class="row-title">${s.buddy}</span><span class="muted">${Catalog.label(s.subject)}, ${PF.formatMinutes(s.minutes)}, ${PF.formatDate(s.at)}</span></li>`)}</ul></section>` : ''}`);
    }).catch((error) => {
      console.error(error);
      if (active) render('progress', html`<p class="error" role="alert">Your progress could not be loaded. Check your connection and reload.</p>`);
    });
    return 'Progress';
  };
})(window.PF);
