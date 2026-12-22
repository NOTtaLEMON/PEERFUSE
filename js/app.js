/**
 * App shell: picks the screen for the address, and keeps the top bar up to date.
 * A screen is a function (main, ...params) => title. It can call PF.onLeave(fn) to clean up.
 */
(function (PF) {
  const { $, html, render, data, views } = PF;
  const { state } = data;

  const ROUTES = [
    [/^\/$/, views.today, 'today'],
    [/^\/subjects$/, views.shelf, 'subjects'],
    [/^\/d\/([a-z0-9-]+)$/, views.domain, 'subjects'],
    [/^\/s\/([a-z0-9-]+)$/, views.subject, 'subjects'],
    [/^\/s\/([a-z0-9-]+)\/find$/, views.find, 'subjects'],
    [/^\/s\/([a-z0-9-]+)\/quiz$/, views.quiz, 'subjects'],
    [/^\/s\/([a-z0-9-]+)\/revise$/, views.revise, 'subjects'],
    [/^\/s\/([a-z0-9-]+)\/room$/, views.room, 'subjects'],
    [/^\/buddies$/, views.buddies, 'buddies'],
    [/^\/buddies\/([^/]+)$/, views.space, 'buddies'],
    [/^\/progress$/, views.progress, 'progress'],
    [/^\/profile$/, views.profile, '']
  ];

  let cleanups = [];
  PF.onLeave = (fn) => cleanups.push(fn);
  PF.go = (path) => {
    if (window.location.hash === `#${path}`) show();
    else window.location.hash = path;
  };

  /** Let the current screen finish up, for example save notes that were just typed. */
  function leave() {
    const work = cleanups.map((fn) => fn());
    cleanups = [];
    return Promise.allSettled(work);
  }

  function show() {
    leave();
    const main = $('main');
    $('account').open = false;

    if (!state.user) {
      $('topbar').hidden = true;
      document.title = `${views.signIn(main)} | PeerFuse`;
      return;
    }
    $('topbar').hidden = false;
    updateTopbar();

    const path = window.location.hash.slice(1) || '/';
    const route = ROUTES.map(([pattern, view, nav]) => ({ match: path.match(pattern), view, nav })).find((r) => r.match);
    const params = route && decode(route.match.slice(1));
    const title = params ? route.view(main, ...params) : views.notFound(main);
    document.querySelectorAll('[data-nav]').forEach((link) => {
      if (route && link.dataset.nav === route.nav) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.title = `${title} | PeerFuse`;
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }

  /** Address parts, or null when someone mistyped a % code. */
  function decode(parts) {
    try { return parts.map(decodeURIComponent); } catch (error) { return null; }
  }

  function updateTopbar() {
    if (!state.user) return;
    $('account-name').textContent = state.profile?.name || PF.displayName(state.user.displayName);
    $('request-count').hidden = !state.requests.length;
    $('request-count').textContent = state.requests.length;
    $('request-count').setAttribute('aria-label', PF.plural(state.requests.length, 'new request'));
    $('theme-btn').textContent = window.Theme.current() === 'dark' ? 'Light mode' : 'Dark mode';
  }

  views.notFound = (main) => {
    render(main, html`<h1>Page not found</h1><p><a href="#/subjects">Go to all subjects</a></p>`);
    return 'Page not found';
  };

  $('theme-btn').addEventListener('click', () => { window.Theme.toggle(); updateTopbar(); });
  $('signout-btn').addEventListener('click', (e) => PF.busy(e.target, async () => {
    await Promise.race([leave(), new Promise((done) => { setTimeout(done, 3000); })]);
    await data.signOut();
  }));
  document.addEventListener('click', (e) => {
    if (!$('account').contains(e.target) || e.target.closest('#account a')) $('account').open = false;
  });
  $('account').addEventListener('focusout', (e) => {
    if (e.relatedTarget && !$('account').contains(e.relatedTarget)) $('account').open = false;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('account').open) { $('account').open = false; $('account').querySelector('summary').focus(); }
  });
  document.querySelector('.skip-link').addEventListener('click', (e) => { e.preventDefault(); $('main').focus(); });
  window.addEventListener('hashchange', show);

  let known = null;
  data.onChange((what) => {
    updateTopbar();
    if (what !== 'requests') return;
    const ids = state.requests.map((r) => r.id);
    if (known) state.requests.filter((r) => !known.includes(r.id)).forEach((r) => PF.toast(`${PF.displayName(r.fromName)} wants to study with you`));
    known = ids;
  });

  // The old version kept the last student's profile in the browser, where the next person to
  // sign in on the same computer could pick it up. Remove whatever is left of it.
  try {
    ['userProfile', 'currentUser', 'peerfuse_users', 'peerfuse_feedback_due'].forEach((key) => localStorage.removeItem(key));
  } catch (e) { /* storage unavailable */ }

  data.auth.onAuthStateChanged(async (user) => {
    known = null;
    if (!user) {
      data.signedOut();
      show();
      return;
    }
    try {
      await data.signedIn(user);
      // New students set up their profile first; everything else builds on it
      if (!data.isComplete(state.profile)) window.history.replaceState(null, '', '#/profile');
      show();
    } catch (error) {
      console.error(error);
      render('main', html`<h1>PeerFuse could not load</h1>
        <p>Your account could not be read. Check your connection, then try again.</p>
        <button type="button" class="primary" id="reload-btn">Try again</button>`);
      $('reload-btn').addEventListener('click', () => window.location.reload());
    }
  });
})(window.PF);
