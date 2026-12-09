/* Folio — start-up: apply the member's preferences, follow sign-ins and sign-outs, open the first page. */
(function () {
  'use strict';
  const F = window.Folio, M = F.motion, S = F.store, UI = F.ui, R = F.router;

  /* Reduce Motion: the member's own switch wins; otherwise the system setting decides. */
  function prefs() { M.setReduced(S.pref('reduceMotion') === true ? true : null); }
  prefs();
  S.on('prefs', prefs);

  S.on('auth', function (d) {
    prefs();
    if (d.refresh) { R.refresh(); return; }
    if (d.user) R.go(R.next(), { replace: true });
    else R.go('#/login');
  });

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  R.start();

  if (!S.persistent) {
    setTimeout(function () {
      UI.toast('This browser is blocking storage, so changes last only until you close the tab.', { duration: 9000 });
    }, 900);
  }
})();
