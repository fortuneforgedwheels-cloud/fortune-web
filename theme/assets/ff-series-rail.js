(function () {
  'use strict';
  function init(rail) {
    if (!rail || rail.__ffRailInit) return;
    rail.__ffRailInit = true;
    var btn = rail.querySelector('[data-ff-rail-more]');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var hidden = rail.querySelectorAll('.ff-rail__card.is-hidden');
      for (var i = 0; i < hidden.length; i++) {
        hidden[i].classList.remove('is-hidden');
      }
      btn.hidden = true;
    });
  }
  function boot() {
    var rails = document.querySelectorAll('[data-ff-rail]');
    for (var i = 0; i < rails.length; i++) init(rails[i]);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  document.addEventListener('shopify:section:load', boot);
})();
