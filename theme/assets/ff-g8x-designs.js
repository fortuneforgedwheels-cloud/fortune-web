(function () {
  'use strict';
  function init(root) {
    if (!root || root.__ffG8xInit) return;
    root.__ffG8xInit = true;
    var input = root.querySelector('[data-ff-g8x-input]');
    var tiles = Array.prototype.slice.call(root.querySelectorAll('[data-ff-g8x-tile]'));
    if (!tiles.length) return;

    function select(tile) {
      tiles.forEach(function (t) {
        var on = t === tile;
        t.classList.toggle('is-selected', on);
        t.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      if (input) input.value = tile.getAttribute('data-ff-design') || '';
    }

    tiles.forEach(function (tile) {
      tile.addEventListener('click', function () {
        select(tile);
      });
    });

    // Ensure the hidden property matches the initially-selected tile.
    var selected = root.querySelector('[data-ff-g8x-tile].is-selected') || tiles[0];
    if (selected && input && !input.value) {
      input.value = selected.getAttribute('data-ff-design') || '';
    }
  }
  function boot() {
    Array.prototype.slice.call(document.querySelectorAll('[data-ff-g8x]')).forEach(init);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  document.addEventListener('shopify:section:load', boot);
})();
