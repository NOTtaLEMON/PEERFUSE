/**
 * Light and dark mode. Follows the device until the student picks one.
 */
(function () {
  const KEY = 'peerfuse-theme';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const saved = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const current = () => saved() || (system.matches ? 'dark' : 'light');
  const apply = () => { document.documentElement.dataset.theme = current(); };

  system.addEventListener('change', apply);
  apply();

  window.Theme = {
    current,
    toggle() {
      const next = current() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(KEY, next); } catch (e) { /* storage unavailable */ }
      document.documentElement.dataset.theme = next;
      return next;
    }
  };
})();
