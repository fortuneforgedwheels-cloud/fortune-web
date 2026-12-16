(function () {
  'use strict';

  function init(root) {
    if (!root || root.__ffWcInit) return;
    root.__ffWcInit = true;

    var tabs = Array.prototype.slice.call(root.querySelectorAll('[data-ff-wc-tab]'));
    var seriesGroups = Array.prototype.slice.call(root.querySelectorAll('[data-ff-wc-series]'));
    var cards = Array.prototype.slice.call(root.querySelectorAll('[data-ff-wc-card]'));
    var searchInput = root.querySelector('[data-ff-wc-search]');
    var sortSelect = root.querySelector('[data-ff-wc-sort]');
    var countEl = root.querySelector('[data-ff-wc-count]');
    var emptyEl = root.querySelector('[data-ff-wc-empty]');

    var state = { series: 'all', query: '', sort: 'featured' };

    function matches(card) {
      if (state.series !== 'all' && card.getAttribute('data-series') !== state.series) return false;
      if (state.query) {
        var title = card.getAttribute('data-title') || '';
        if (title.indexOf(state.query) === -1) return false;
      }
      return true;
    }

    function applySort() {
      if (state.sort === 'featured') return;
      seriesGroups.forEach(function (group) {
        var grid = group.querySelector('.ff-wc__grid');
        if (!grid) return;
        var items = Array.prototype.slice.call(grid.querySelectorAll('[data-ff-wc-card]'));
        items.sort(function (a, b) {
          if (state.sort === 'price-asc' || state.sort === 'price-desc') {
            var pa = parseInt(a.getAttribute('data-price'), 10) || 0;
            var pb = parseInt(b.getAttribute('data-price'), 10) || 0;
            return state.sort === 'price-asc' ? pa - pb : pb - pa;
          }
          if (state.sort === 'title-asc') {
            return (a.getAttribute('data-title') || '').localeCompare(b.getAttribute('data-title') || '');
          }
          return 0;
        });
        items.forEach(function (it) { grid.appendChild(it); });
      });
    }

    function render() {
      var visible = 0;
      cards.forEach(function (card) {
        var show = matches(card);
        card.classList.toggle('is-hidden', !show);
        if (show) visible += 1;
      });
      // Hide a series group whose cards are all filtered out
      seriesGroups.forEach(function (group) {
        var anyVisible = group.querySelector('[data-ff-wc-card]:not(.is-hidden)');
        group.style.display = anyVisible ? '' : 'none';
      });
      if (countEl) countEl.textContent = String(visible);
      if (emptyEl) emptyEl.hidden = visible !== 0;
    }

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        state.series = tab.getAttribute('data-ff-wc-tab') || 'all';
        tabs.forEach(function (t) { t.classList.toggle('is-active', t === tab); });
        render();
      });
    });

    if (searchInput) {
      searchInput.addEventListener('input', function () {
        state.query = String(searchInput.value || '').trim().toLowerCase();
        render();
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener('change', function () {
        state.sort = sortSelect.value || 'featured';
        applySort();
        render();
      });
    }

    render();
  }

  function boot() {
    Array.prototype.slice.call(document.querySelectorAll('[data-ff-wc]')).forEach(init);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  document.addEventListener('shopify:section:load', boot);
})();
