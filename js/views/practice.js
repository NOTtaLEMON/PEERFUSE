/** Quiz, and notes, flashcards or practice questions on a topic. */
(function (PF) {
  const { $, html, render, data } = PF;

  const waiting = (text) => html`<div class="waiting" role="status"><p class="loading">${text}</p>
    <p class="muted">Usually under a minute. The first request of the day can take longer.</p></div>`;

  PF.views.quiz = (main, id) => {
    const subject = Catalog.subject(id);
    if (!subject) return PF.views.notFound(main);
    let active = true;
    PF.onLeave(() => { active = false; });
    render(main, html`${PF.subjectHeader(subject, `${subject.label} quiz`)}<div id="quiz"></div>`);

    function start(error) {
      render('quiz', html`<p>Multiple choice, written for you by AI. Only you can see your scores. Matching uses just whether you got above or below half.</p>
        ${error ? html`<p class="error" role="alert">${error}</p>` : ''}
        <div class="actions"><button type="button" class="primary" data-count="5">Start 5 questions</button>
        <button type="button" data-count="10">Start 10 questions</button></div>`);
      main.querySelectorAll('[data-count]').forEach((b) => b.addEventListener('click', () => load(Number(b.dataset.count))));
    }

    async function load(count) {
      render('quiz', waiting('Writing your questions'));
      try {
        const questions = StudyText.parseQuiz(await data.ai('generate-subject-quiz', { subject: subject.label, count })).slice(0, count);
        if (!active) return;
        if (questions.length < 3) start('The quiz did not come out properly. Please try again.');
        else ask(questions);
      } catch (error) {
        console.error(error);
        if (active) start(error.userMessage || 'The quiz could not be created. Please try again.');
      }
    }

    function ask(questions) {
      render('quiz', html`<form id="quiz-form" novalidate>
        ${questions.map((q, i) => html`<fieldset class="question" id="q${i}">
          <legend><span class="muted">${i + 1} of ${questions.length}</span> ${PF.stripMarks(q.question)}</legend>
          ${q.options.map((o, j) => html`<label class="option"><input type="radio" name="q${i}" value="${j}"> <span>${PF.stripMarks(o)}</span></label>`)}
        </fieldset>`)}
        <p id="quiz-error" class="error" role="alert"></p>
        <button class="primary">Check answers</button></form>`);
      PF.renderMath($('quiz-form'));
      $('quiz-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const answers = questions.map((q, i) => main.querySelector(`[name=q${i}]:checked`));
        const missing = answers.findIndex((a) => !a);
        if (missing >= 0) {
          $('quiz-error').textContent = `Question ${missing + 1} still needs an answer.`;
          $(`q${missing}`).scrollIntoView({ block: 'center' });
          $(`q${missing}`).querySelector('input').focus({ preventScroll: true });
          return;
        }
        grade(questions, answers.map((a) => Number(a.value)));
      });
    }

    async function grade(questions, answers) {
      const correct = questions.filter((q, i) => q.correct === answers[i]).length;
      const percent = Math.round((correct / questions.length) * 100);
      render('quiz', html`
        <div class="result" tabindex="-1" id="quiz-result"><p class="score">${correct} of ${questions.length} correct</p>
          <p>${percent < 50 ? 'This one needs work. A study buddy could help.' : percent < 80 ? 'Good start. Look through the ones you missed.' : 'Strong result. You could help someone else with this.'}</p>
          <div class="actions"><a class="button primary" href="#/s/${id}/find">Find a study buddy</a><button type="button" id="again-btn">New quiz</button></div></div>
        ${questions.map((q, i) => html`<div class="question"><p class="legend"><span class="muted">${i + 1}</span> ${PF.stripMarks(q.question)}</p>
          <p class="${answers[i] === q.correct ? 'good' : 'bad'}">${answers[i] === q.correct ? 'Correct' : 'Not correct'}: ${PF.stripMarks(q.options[answers[i]])}</p>
          ${answers[i] === q.correct ? '' : html`<p>Right answer: ${PF.stripMarks(q.options[q.correct])}</p>`}
          ${q.explanation ? html`<p class="muted">${PF.stripMarks(q.explanation)}</p>` : ''}</div>`)}`);
      PF.renderMath($('quiz'));
      window.scrollTo(0, 0);
      $('quiz-result').focus({ preventScroll: true });
      $('again-btn').addEventListener('click', () => start());
      try { await data.saveQuiz(id, correct, questions.length); } catch (error) {
        console.error(error);
        PF.toast('Your score could not be saved.', 'error');
      }
    }
    start();
    return `${subject.label} quiz`;
  };

  const KINDS = { notes: 'Notes', flashcards: 'Flashcards', quiz: 'Practice questions' };

  PF.views.revise = (main, id) => {
    const subject = Catalog.subject(id);
    if (!subject) return PF.views.notFound(main);
    let active = true;
    PF.onLeave(() => { active = false; });
    render(main, html`${PF.subjectHeader(subject, 'Revise a topic')}
      <form id="revise-form">
        <label for="topic">Topic in ${subject.label}</label>
        <input id="topic" maxlength="120" required placeholder="One idea works best, not a whole chapter">
        <fieldset><legend>Make</legend><div class="choices compact">${Object.entries(KINDS).map(([value, label], i) => html`
          <label class="choice"><input type="radio" name="kind" value="${value}" ${i === 0 ? 'checked' : ''}><span>${label}</span></label>`)}</div></fieldset>
        <button class="primary" id="make-btn">Create</button>
      </form><div id="material"></div>`);

    $('revise-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const topic = $('topic').value.trim();
      const kind = main.querySelector('[name=kind]:checked').value;
      if (!topic) { $('topic').focus(); return; }
      $('make-btn').disabled = true;
      render('material', waiting(`Creating ${KINDS[kind].toLowerCase()}`));
      try {
        const content = await data.ai(`generate-${kind}`, { topic: `${topic} (${subject.label})` });
        if (!active) return;
        const cards = kind === 'flashcards' ? StudyText.parseFlashcards(content)
          : kind === 'quiz' ? StudyText.parsePractice(content) : [];
        render('material', html`<article class="material">
          <div class="material-head"><h2>${topic}: ${KINDS[kind].toLowerCase()}</h2><button type="button" id="print-btn">Print or save as PDF</button></div>
          ${cards.length ? cards.map((c) => html`<details class="card"><summary>${PF.stripMarks(c.question)}</summary><p>${PF.stripMarks(c.answer)}</p></details>`)
            : html`<div class="prose">${PF.renderMarkdown(content)}</div>`}
          <p class="hint">Written by AI. Check anything important against your textbook.</p></article>`);
        PF.renderMath($('material'));
        $('print-btn').addEventListener('click', () => {
          const closed = [...main.querySelectorAll('.card:not([open])')];
          closed.forEach((c) => { c.open = true; });
          window.print();
          closed.forEach((c) => { c.open = false; });
        });
      } catch (error) {
        console.error(error);
        if (active) render('material', html`<p class="error" role="alert">${error.userMessage || 'That did not work. Please try again.'}</p>`);
      } finally {
        if (active) $('make-btn').disabled = false;
      }
    });
    return 'Revise a topic';
  };
})(window.PF);
