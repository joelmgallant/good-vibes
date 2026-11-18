// Runs in the browser. Expects pruneSeen() to be defined above it (inlined by render.mjs).
(function () {
  var SEEN_KEY = 'gv:seen';
  var HIDE_KEY = 'gv:hideSeen';
  var MAX_AGE_MS = 14 * 86400000;
  var VISIBLE_MS = 1000;

  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      return fallback;
    }
  }
  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      /* storage blocked: the page still works, it just forgets */
    }
  }

  var now = Date.now();
  var seen = pruneSeen(readJson(SEEN_KEY, {}), now, MAX_AGE_MS);
  var pendingIds = {};
  var rows = Array.prototype.slice.call(document.querySelectorAll('.row[data-id]'));

  rows.forEach(function (row) {
    if (seen[row.dataset.id]) row.classList.add('seen');
  });

  function persist() {
    Object.keys(pendingIds).forEach(function (id) {
      if (!seen[id]) seen[id] = pendingIds[id];
    });
    writeJson(SEEN_KEY, seen);
  }

  document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('.row a');
    if (!link) return;
    var row = link.closest('.row');
    pendingIds[row.dataset.id] = Date.now();
    row.classList.add('seen');
    persist();
  });

  if ('IntersectionObserver' in window) {
    var timers = new Map();
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var id = entry.target.dataset.id;
        if (entry.isIntersecting) {
          if (!timers.has(id)) {
            timers.set(id, setTimeout(function () {
              pendingIds[id] = Date.now();
              observer.unobserve(entry.target);
            }, VISIBLE_MS));
          }
        } else if (timers.has(id)) {
          clearTimeout(timers.get(id));
          timers.delete(id);
        }
      });
    }, { threshold: 0.5 });
    rows.forEach(function (row) {
      if (!row.classList.contains('seen')) observer.observe(row);
    });
  }

  window.addEventListener('pagehide', persist);
  writeJson(SEEN_KEY, seen);

  var toggle = document.getElementById('hide-seen');
  function applyHide(hide) {
    document.body.classList.toggle('hide-seen', hide);
    toggle.checked = hide;
  }
  applyHide(readJson(HIDE_KEY, false) === true);
  toggle.addEventListener('change', function () {
    applyHide(toggle.checked);
    writeJson(HIDE_KEY, toggle.checked);
  });
})();
