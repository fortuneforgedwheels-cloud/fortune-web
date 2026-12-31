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

      if (!('IntersectionObserver' in window) || !groups.length) {
        if (links[0]) setActive(links[0].getAttribute('data-ff-fo-jump'));
        return;
      }

      var observer = new IntersectionObserver(
        function (entries) {
          var visible = entries
            .filter(function (entry) {
              return entry.isIntersecting;
            })
            .sort(function (a, b) {
              return b.intersectionRatio - a.intersectionRatio;
            })[0];
          if (!visible) return;
          setActive(visible.target.id.replace('ff-fo-', ''));
        },
        { rootMargin: '-30% 0px -55% 0px', threshold: [0.15, 0.35, 0.6] }
      );

      groups.forEach(function (group) {
        observer.observe(group);
      });
    });
  });
})();
