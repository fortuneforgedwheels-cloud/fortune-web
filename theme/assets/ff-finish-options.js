(function () {
  if (window.__ffFinishOptionsNav) return;
  window.__ffFinishOptionsNav = true;

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  ready(function () {
    var roots = document.querySelectorAll('[data-ff-finish-options]');
    roots.forEach(function (root) {
      var nav = root.querySelector('[data-ff-fo-jump-nav]');
      if (!nav) return;
      var links = Array.prototype.slice.call(nav.querySelectorAll('[data-ff-fo-jump]'));
      var groups = links
        .map(function (link) {
          return root.querySelector('#ff-fo-' + link.getAttribute('data-ff-fo-jump'));
        })
        .filter(Boolean);

      function setActive(id) {
        links.forEach(function (link) {
          var on = link.getAttribute('data-ff-fo-jump') === id;
          link.classList.toggle('is-active', on);
          if (on) link.setAttribute('aria-current', 'true');
          else link.removeAttribute('aria-current');
        });
      }

      links.forEach(function (link) {
        link.addEventListener('click', function () {
          setActive(link.getAttribute('data-ff-fo-jump'));
        });
      });

      function syncActiveFromScroll() {
        if (!groups.length) return;
        var marker = (nav.getBoundingClientRect().bottom || 0) + 24;
        var current = groups[0];
        groups.forEach(function (group) {
          if (group.getBoundingClientRect().top <= marker) current = group;
        });
        setActive(current.id.replace('ff-fo-', ''));
      }

      var ticking = false;
      function onScroll() {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(function () {
          syncActiveFromScroll();
          ticking = false;
        });
      }

      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll);
      syncActiveFromScroll();
    });
  });
})();
