(function () {
  'use strict';

  function selectTile(tile) {
    var root = tile.closest('[data-ff-g8x]');
    if (!root) return;
    var tiles = root.querySelectorAll('[data-ff-g8x-tile]');
    var input = root.querySelector('[data-ff-g8x-input]');
    for (var i = 0; i < tiles.length; i++) {
      var on = tiles[i] === tile;
      tiles[i].classList.toggle('is-selected', on);
      tiles[i].setAttribute('aria-checked', on ? 'true' : 'false');
    }
    var design = tile.getAttribute('data-ff-design') || '';
    if (input) input.value = design;
    var spec = root.querySelector('[data-ff-g8x-spec]');
    if (spec) spec.setAttribute('href', '/pages/beadlock-custom-quote?design=' + encodeURIComponent(design));
  }

  // Delegated, capture-phase click handling. This survives the theme
  // re-rendering the product form area (which would drop per-element
  // listeners) and fires even if an ancestor stops propagation.
  document.addEventListener(
    'click',
    function (e) {
      var target = e.target;
      var tile = target && target.closest ? target.closest('[data-ff-g8x-tile]') : null;
      if (!tile) return;
      e.preventDefault();
      selectTile(tile);
    },
    true
  );

  function boot() {
    var roots = document.querySelectorAll('[data-ff-g8x]');
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      var input = root.querySelector('[data-ff-g8x-input]');
      var selected =
        root.querySelector('[data-ff-g8x-tile].is-selected') ||
        root.querySelector('[data-ff-g8x-tile]');
      if (selected) {
        selected.classList.add('is-selected');
        selected.setAttribute('aria-checked', 'true');
        if (input && !input.value) {
          input.value = selected.getAttribute('data-ff-design') || '';
        }
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  document.addEventListener('shopify:section:load', boot);
})();
