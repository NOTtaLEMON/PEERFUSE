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

  /** Subjects grouped by domain; one domain is open at a time, so the list stays short. */
  const picker = (chosen, blocked) => html`
    <p class="picked" aria-live="polite">${chosen.length
      ? chosen.map((id) => html`<button type="button" class="chip" data-remove="${id}">${Catalog.label(id)} <span aria-hidden="true">×</span><span class="sr-only">Remove</span></button>`)
      : html`<span class="muted">Nothing chosen yet. Pick up to ${MAX_SUBJECTS}.</span>`}</p>
    <div class="picker">${Catalog.domains.map((domain) => html`
      <details name="domain" data-domain="${domain.id}">
        <summary>${domain.name}</summary>
        <div class="picker-options">${domain.subjects.map((s) => html`
          <label class="option"><input type="checkbox" value="${s.id}" ${chosen.includes(s.id) ? 'checked' : ''}
            ${blocked.includes(s.id) || (chosen.length >= MAX_SUBJECTS && !chosen.includes(s.id)) ? 'disabled' : ''}> ${s.label}</label>`)}
        </div>
      </details>`)}</div>`;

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
    const steps = ['Good at', 'Need help with', 'When you study'];
    let step = 0;

    function draw(openDomain) {
      const body = [
        () => html`
          <label for="name">Your name</label>
          <input id="name" maxlength="60" autocomplete="nickname" value="${form.name}">
          <p class="hint">Other students see this name.</p>
          <h2 tabindex="-1">Which subjects are you good at?</h2>
          <p class="muted">You can help someone with these. Choose 1 to ${MAX_SUBJECTS}.</p>
          ${picker(form.strong, form.learning)}`,
        () => html`
          <h2 tabindex="-1">Which subjects do you need help with?</h2>
          <p class="muted">We look for someone who is good at these. Choose 1 to ${MAX_SUBJECTS}.</p>
          ${picker(form.learning, form.strong)}`,
        () => html`
          <fieldset><legend><h2 tabindex="-1">When do you usually study?</h2></legend>
            <div class="choices">${TIMES.map(([value, label, detail]) => html`
              <label class="choice"><input type="radio" name="availability" value="${value}" ${form.availability === value ? 'checked' : ''}>
                <span>${label}<small>${detail}</small></span></label>`)}</div>
          </fieldset>
          <details class="more"><summary>More preferences (optional)</summary>
            <p class="muted">These improve the order of your matches. Leave any of them blank.</p>
            <div class="grid-2">${PREFERENCES.map(([key, label, options]) => html`
              <div><label for="${key}">${label}</label>
                <select id="${key}" data-pref="${key}"><option value="">No answer</option>
                  ${options.map((o) => html`<option ${form[key] === o ? 'selected' : ''}>${o}</option>`)}</select></div>`)}
            </div>
          </details>`
      ][step]();

      render(main, html`
        <div class="narrow">
          <h1>${isNew ? 'Set up your profile' : 'Your profile'}</h1>
          <ol class="steps">${steps.map((label, i) => html`<li ${i === step ? PF.html`aria-current="step"` : ''}>
            ${isNew && i > step ? label : html`<button type="button" class="link" data-step="${i}">${label}</button>`}</li>`)}</ol>
          <form id="profile-form">
            ${body}
            <p id="profile-error" class="error" role="alert"></p>
            <div class="actions">
              ${step > 0 ? html`<button type="button" id="back-btn">Back</button>` : ''}
              <button class="primary" id="next-btn">${step < 2 ? 'Next' : 'Save profile'}</button>
            </div>
          </form>
        </div>`);

      if (openDomain) main.querySelector(`[data-domain="${openDomain}"]`).open = true;
      $('name')?.addEventListener('input', (e) => { form.name = e.target.value; });
      $('back-btn')?.addEventListener('click', () => goTo(step - 1));
      main.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => goTo(Number(b.dataset.step))));
      const key = step === 0 ? 'strong' : 'learning';
      main.querySelectorAll('.picker input').forEach((box) => box.addEventListener('change', () => {
        form[key] = box.checked ? [...form[key], box.value] : form[key].filter((id) => id !== box.value);
        draw(box.closest('details').dataset.domain);
        main.querySelector(`.picker input[value="${box.value}"]`).focus();
      }));
      main.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => {
        const open = main.querySelector('.picker details[open]')?.dataset.domain;
        form[key] = form[key].filter((id) => id !== b.dataset.remove);
        draw(open);
        (main.querySelector('[data-remove]') || main.querySelector('.picker summary')).focus();
      }));
      main.querySelectorAll('[name=availability]').forEach((r) => r.addEventListener('change', () => { form.availability = r.value; }));
      main.querySelectorAll('[data-pref]').forEach((s) => s.addEventListener('change', () => { form[s.dataset.pref] = s.value; }));
      $('profile-form').addEventListener('submit', submit);
    }

    function goTo(next) {
      step = next;
      draw();
      window.scrollTo(0, 0);
      main.querySelector('form h2').focus({ preventScroll: true });
    }

    /** First problem with a step, or an empty string. */
    function problem(index) {
      form.name = form.name.trim();
      if (index === 0 && (form.name.length < 2 || form.name.includes('@'))) return 'Enter the name other students should see (not your email).';
      if (index === 0 && !form.strong.length) return 'Choose at least one subject you are good at.';
      if (index === 1 && !form.learning.length) return 'Choose at least one subject you need help with.';
      if (index === 2 && !form.availability) return 'Choose when you usually study.';
      return '';
    }

    function submit(e) {
      e.preventDefault();
      const last = step === 2;
      const bad = (last ? [0, 1, 2] : [step]).find((i) => problem(i));
      if (bad !== undefined) {
        const message = problem(bad);
        if (bad !== step) goTo(bad);
        $('profile-error').textContent = message;
        return;
      }
      if (!last) { goTo(step + 1); return; }
      PF.busy($('next-btn'), async () => {
        await data.saveProfile(form);
        PF.toast('Profile saved', 'success');
        PF.go('/');
      }, 'Your profile was not saved. Please try again.');
    }

    draw();
    return isNew ? 'Set up your profile' : 'Your profile';
  };
})(window.PF);
