/** Sign in, sign up and the profile. */
(function (PF) {
  const { $, html, render, data } = PF;
  const { state, auth } = data;
  PF.views = PF.views || {};

  const AUTH_ERRORS = {
    'auth/email-already-in-use': 'This email already has an account. Sign in instead.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/invalid-credential': 'The email or password is wrong.',
    'auth/invalid-login-credentials': 'The email or password is wrong.',
    'auth/user-not-found': 'The email or password is wrong.',
    'auth/wrong-password': 'The email or password is wrong.',
    'auth/weak-password': 'Use a password with at least 6 characters.',
    'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
    'auth/user-disabled': 'This account has been disabled.',
    'auth/network-request-failed': 'You appear to be offline. Check your connection.'
  };

  PF.views.signIn = (main, mode = 'in', email = '') => {
    const joining = mode === 'up';
    render(main, html`
      <div class="signin">
        <div class="signin-about">
          <p class="brand">PeerFuse</p>
          <h1>Study with someone who gets the subject you don't</h1>
          <p>Pick an engineering subject. Find a study buddy, practise with a short quiz, revise with notes, or join others in a study room.</p>
        </div>
        <form id="auth-form" class="panel" novalidate>
          <h2>${joining ? 'Create your account' : 'Sign in'}</h2>
          <label for="email">Email</label>
          <input id="email" type="email" autocomplete="email" required value="${email}">
          <label for="password">Password</label>
          <input id="password" type="password" minlength="6" required autocomplete="${joining ? 'new-password' : 'current-password'}">
          ${joining ? html`<p class="hint">At least 6 characters.</p>` : ''}
          <p id="auth-error" class="error" role="alert"></p>
          <button class="primary wide" id="auth-submit">${joining ? 'Create account' : 'Sign in'}</button>
          <p class="switch">${joining ? 'Already have an account?' : 'New to PeerFuse?'}
            <button type="button" class="link" id="switch-mode">${joining ? 'Sign in' : 'Create an account'}</button></p>
          ${joining ? '' : html`<p class="switch"><button type="button" class="link" id="reset-btn">Forgot your password?</button></p>`}
        </form>
      </div>`);

    const showError = (error) => { $('auth-error').textContent = AUTH_ERRORS[error.code] || 'That did not work. Please try again.'; };
    $('switch-mode').addEventListener('click', () => {
      document.title = `${PF.views.signIn(main, joining ? 'in' : 'up', $('email').value)} | PeerFuse`;
      $($('email').value ? 'password' : 'email').focus();
    });
    $('auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = $('email').value.trim();
      const password = $('password').value;
      if (!$('email').validity.valid || !email) return showError({ code: 'auth/invalid-email' });
      if (password.length < 6) return showError({ code: joining ? 'auth/weak-password' : 'auth/wrong-password' });
      $('auth-submit').disabled = true;
      $('auth-error').textContent = '';
      try {
        await (joining ? auth.createUserWithEmailAndPassword(email, password) : auth.signInWithEmailAndPassword(email, password));
      } catch (error) {
        showError(error);
        if ($('auth-submit')) $('auth-submit').disabled = false;
      }
      return undefined;
    });
    $('reset-btn')?.addEventListener('click', async () => {
      const email = $('email').value.trim();
      if (!email || !$('email').validity.valid) return showError({ code: 'auth/invalid-email' });
      try { await auth.sendPasswordResetEmail(email); } catch (error) {
        if (error.code !== 'auth/user-not-found') return showError(error);
      }
      $('auth-error').textContent = '';
      PF.toast('If that email has an account, a reset link is on its way.');
      return undefined;
    });
    return joining ? 'Create account' : 'Sign in';
  };

  // ---------- Profile ----------

  const MAX_SUBJECTS = 3;
  const TIMES = [['6AM-10AM', 'Early morning', '6 to 10 am'], ['10AM-2PM', 'Midday', '10 am to 2 pm'],
    ['2PM-6PM', 'Afternoon', '2 to 6 pm'], ['6PM-10PM', 'Evening', '6 to 10 pm'], ['Late night (10PM+)', 'Late night', 'After 10 pm']];
  PF.TIMES = TIMES;
  // Values are the ones the old version stored, so existing profiles keep matching
  const PREFERENCES = [
    ['preferredMode', 'How you like to meet', ['Online Meeting (Video)', 'Chat Only', 'In-Person', 'Hybrid']],
    ['primaryGoal', 'Main goal', ['Clear basics', 'Improve internals', 'Prepare for semester end exams', 'Project collaboration', 'Other']],
    ['preferredFrequency', 'How often', ['Once a week', '2-3 times a week', 'Monthly once', 'As needed']],
    ['sessionLength', 'Session length', ['30 minutes', '1 hour', '1-2 hours', '2+ hours', 'Flexible']],
    ['partnerPreference', 'Who you would like', ['Same year/level', 'Senior student', 'Junior student', 'No preference']],
    ['studyPersonality', 'Study style', ['Focused & Structured', 'Casual & Flexible', 'Competitive', 'Collaborative', 'Independent learner']]
  ];

  function deviceTimeZone() {
    const offset = -new Date().getTimezoneOffset();
    const pad = (n) => String(n).padStart(2, '0');
    const text = `UTC${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
    return text === 'UTC+05:30' ? 'UTC+05:30 (India)' : text;
  }

  /**
   * The setup questions, one per screen. New students answer them in a row; later, the profile
   * page opens a single one to change it.
   */
  const QUESTIONS = ['name', 'field', 'learning', 'strong', 'availability'];

  PF.views.profile = (main) => {
    const saved = state.profile;
    const isNew = !data.isComplete(saved);
    const form = {
      name: saved && saved.name !== 'PeerFuse student' ? saved.name : (state.user.displayName || ''),
      strong: (saved?.strong || []).slice(0, MAX_SUBJECTS),
      learning: (saved?.learning || []).slice(0, MAX_SUBJECTS),
      availability: saved?.availability || '',
      timeZone: saved?.timeZone || deviceTimeZone()
    };
    PREFERENCES.forEach(([key]) => { form[key] = saved?.[key] || ''; });
    // Only decides which subjects are shown first, so it is not stored
    let field = Catalog.subject(form.learning[0] || form.strong[0])?.domainId || '';

    const backLabel = () => (isNew ? 'Back' : 'Cancel');

    /** Subjects as buttons to tap: the chosen ones from other fields first, then this field's. */
    function subjectButtons(key) {
      const other = key === 'learning' ? form.strong : form.learning;
      const shown = Catalog.domain(field).subjects.map((x) => x.id).filter((id) => !other.includes(id));
      const elsewhere = form[key].filter((id) => !shown.includes(id));
      const full = form[key].length >= MAX_SUBJECTS;
      return html`<div class="taps">${[...elsewhere, ...shown].map((id) => {
        const on = form[key].includes(id);
        return html`<button type="button" class="tap" data-subject="${id}" aria-pressed="${on}" ${full && !on ? 'disabled' : ''}>${Catalog.label(id)}</button>`;
      })}</div>`;
    }

    const SCREENS = {
      name: () => html`<h1 tabindex="-1">What should we call you?</h1>
        <p>Other students see this name.</p>
        <input id="name" aria-label="Your name" maxlength="60" autocomplete="nickname" placeholder="Your name" value="${form.name}">`,
      field: () => html`<h1 tabindex="-1">${form.name ? `Hi ${form.name.split(/\s+/)[0]}, what` : 'What'} do you study?</h1>
        <p>Tap the closest one. You can still pick subjects from the others.</p>
        <ul class="shelf">${Catalog.domains.map((d) => html`<li><button type="button" class="dom-${d.id}" data-field="${d.id}">
          <span class="book-title">${d.name}</span><span class="symbol" aria-hidden="true">${PF.SYMBOLS[d.id]}</span></button></li>`)}</ul>`,
      learning: () => subjects('learning', 'What are you stuck on?', 'We will find someone who gets it. Pick up to 3.'),
      strong: () => subjects('strong', 'What could you explain to a friend?', 'You don’t have to be an expert. Pick up to 3.'),
      availability: () => html`<h1 tabindex="-1">When do you like to study?</h1>
        <p>${isNew ? 'Last one. Tap a time and you’re in.' : 'Tap a time to save it.'}</p>
        <div class="times">${TIMES.map(([value, label, detail]) => html`
          <button type="button" class="tap" data-time="${value}" aria-pressed="${form.availability === value}">${label}<small>${detail}</small></button>`)}</div>`
    };

    function subjects(key, title, hint) {
      return html`<h1 tabindex="-1">${title}</h1><p>${hint}</p>
        ${subjectButtons(key)}
        <details class="more"><summary>Not here? Look in another field</summary>
          <div class="taps small">${Catalog.domains.filter((d) => d.id !== field).map((d) => html`
            <button type="button" data-look="${d.id}">${d.name}</button>`)}</div></details>`;
    }

    /** What is missing from an answer, or an empty string. */
    function problem(name) {
      form.name = form.name.trim();
      if (name === 'name' && (form.name.length < 2 || form.name.includes('@'))) return 'Type a name with at least 2 letters (not your email).';
      if (name === 'field' && !field) return 'Tap the one closest to what you study.';
      if (name === 'learning' && !form.learning.length) return 'Tap at least one subject.';
      if (name === 'strong' && !form.strong.length) return 'Tap at least one subject.';
      return '';
    }

    function ask(name) {
      const step = QUESTIONS.indexOf(name);
      const hasNext = !['field', 'availability'].includes(name);
      $('topbar').hidden = isNew;
      render(main, html`<form class="ask" id="ask" novalidate>
        <div class="ask-top">${isNew
          ? html`<span>Question ${step + 1} of ${QUESTIONS.length}</span><button type="button" class="link" id="skip-btn">Skip for now</button>`
          : html`<span>Your profile</span>`}</div>
        ${SCREENS[name]()}
        <p id="profile-error" class="error" role="alert"></p>
        <div class="actions">
          ${hasNext ? html`<button class="primary" id="next-btn">${isNew ? 'Next' : 'Save'}</button>` : ''}
          ${!isNew || step > 0 ? html`<button type="button" class="link" id="back-btn">${backLabel()}</button>` : ''}
        </div></form>`);

      const show = (next) => { ask(next); window.scrollTo(0, 0); (main.querySelector('#name') || main.querySelector('h1')).focus({ preventScroll: true }); };
      const answered = async (button) => {
        const wrong = problem(name);
        if (wrong) { $('profile-error').textContent = wrong; main.querySelector('#name')?.focus(); return; }
        if (isNew && name !== 'availability') { show(QUESTIONS[step + 1]); return; }
        const missing = QUESTIONS.find((q) => problem(q));
        if (missing) { show(missing); return; }
        await PF.busy(button, async () => {
          await data.saveProfile(form);
          PF.toast(isNew ? `You’re all set, ${form.name.split(/\s+/)[0]}` : 'Saved', 'success');
          PF.go(isNew ? '/' : '/profile');
        }, 'Your answer was not saved. Please try again.');
      };

      $('ask').addEventListener('submit', (e) => { e.preventDefault(); answered($('next-btn')); });
      $('skip-btn')?.addEventListener('click', () => PF.go('/subjects'));
      $('back-btn')?.addEventListener('click', () => (isNew ? show(QUESTIONS[step - 1]) : PF.go('/profile')));
      $('name')?.addEventListener('input', (e) => { form.name = e.target.value; });
      main.querySelectorAll('[data-field]').forEach((b) => b.addEventListener('click', () => { field = b.dataset.field; answered(b); }));
      main.querySelectorAll('[data-time]').forEach((b) => b.addEventListener('click', () => { form.availability = b.dataset.time; answered(b); }));
      main.querySelectorAll('[data-look]').forEach((b) => b.addEventListener('click', () => { field = b.dataset.look; ask(name); main.querySelector('[data-subject]')?.focus(); }));
      main.querySelectorAll('[data-subject]').forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.subject;
        form[name] = form[name].includes(id) ? form[name].filter((x) => x !== id) : [...form[name], id];
        // Update in place, so the buttons don't move under the finger
        main.querySelectorAll('[data-subject]').forEach((x) => {
          const on = form[name].includes(x.dataset.subject);
          x.setAttribute('aria-pressed', on);
          x.disabled = !on && form[name].length >= MAX_SUBJECTS;
        });
        $('profile-error').textContent = '';
      }));
    }

    function overview() {
      const time = TIMES.find(([value]) => value === form.availability);
      const rows = [['name', 'Name', form.name], ['learning', 'Stuck on', form.learning.map(Catalog.label).join(', ')],
        ['strong', 'Can explain', form.strong.map(Catalog.label).join(', ')], ['availability', 'Studies', time ? `${time[1]}, ${time[2]}` : form.availability]];
      render(main, html`<div class="narrow"><h1>Your profile</h1>
        <dl class="about">${rows.map(([key, label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd>
          <button type="button" class="link" data-change="${key}">Change<span class="sr-only"> ${label}</span></button></div>`)}</dl>
        <details class="more"><summary>Fine-tune your matches (optional)</summary>
          <p class="muted">These only change the order of your matches. They save as you choose.</p>
          <div class="grid-2">${PREFERENCES.map(([key, label, options]) => html`
            <div><label for="${key}">${label}</label>
              <select id="${key}" data-pref="${key}"><option value="">No answer</option>
                ${options.map((o) => html`<option ${form[key] === o ? 'selected' : ''}>${o}</option>`)}</select></div>`)}</div>
        </details></div>`);
      main.querySelectorAll('[data-change]').forEach((b) => b.addEventListener('click', () => {
        ask(b.dataset.change);
        (main.querySelector('#name') || main.querySelector('h1')).focus();
      }));
      main.querySelectorAll('[data-pref]').forEach((s) => s.addEventListener('change', () => PF.busy(s, async () => {
        form[s.dataset.pref] = s.value;
        await data.saveProfile(form);
        PF.toast('Saved', 'success');
      }, 'Your answer was not saved. Please try again.')));
    }

    if (isNew) ask('name'); else overview();
    return isNew ? 'Welcome' : 'Your profile';
  };
})(window.PF);
