// Runs in the browser. Expects pruneOld(), markIn() and toggleIn() above it (inlined by render.mjs).
// Read and dismissed are explicit user actions only: nothing is marked by scrolling or refreshing.
(function () {
  var READ_KEY = 'gv:read';
  var DISMISSED_KEY = 'gv:dismissed';
  var HIDE_KEY = 'gv:hideRead';
  var LEGACY_KEYS = ['gv:seen'];
  var MAX_AGE_MS = 14 * 86400000;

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

  // The old passive "seen" marks were mostly false positives, so drop them.
  LEGACY_KEYS.forEach(function (key) {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      /* ignore */
    }
  });

  var now = Date.now();
  var read = pruneOld(readJson(READ_KEY, {}), now, MAX_AGE_MS);
  var dismissed = pruneOld(readJson(DISMISSED_KEY, {}), now, MAX_AGE_MS);
  var rows = Array.prototype.slice.call(document.querySelectorAll('.row[data-id]'));
  var restoreButton = document.getElementById('restore-dismissed');

  function save() {
    writeJson(READ_KEY, read);
    writeJson(DISMISSED_KEY, dismissed);
  }

  function paint() {
    var dismissedHere = 0;
    rows.forEach(function (row) {
      var id = row.dataset.id;
      var isRead = Boolean(read[id]);
      row.classList.toggle('read', isRead);
      row.classList.toggle('dismissed', Boolean(dismissed[id]));
      if (dismissed[id]) dismissedHere += 1;
      var readButton = row.querySelector('[data-action="toggle-read"]');
      readButton.setAttribute('aria-pressed', String(isRead));
      readButton.title = isRead ? 'Mark unread' : 'Mark read';
    });
    restoreButton.hidden = dismissedHere === 0;
    restoreButton.textContent = dismissedHere + ' dismissed · undo';
  }

  document.addEventListener('click', function (event) {
    var row = event.target.closest && event.target.closest('.row[data-id]');
    if (!row) return;
    var id = row.dataset.id;
    var action = event.target.closest('[data-action]');
    if (action && action.dataset.action === 'toggle-read') read = toggleIn(read, id, Date.now());
    else if (action && action.dataset.action === 'dismiss') dismissed = markIn(dismissed, id, Date.now());
    else if (event.target.closest('.title')) read = markIn(read, id, Date.now());
    else return;
    save();
    paint();
  });

  restoreButton.addEventListener('click', function () {
    rows.forEach(function (row) {
      dismissed = Object.assign({}, dismissed);
      delete dismissed[row.dataset.id];
    });
    save();
    paint();
  });

  var toggle = document.getElementById('hide-read');
  function applyHide(hide) {
    document.body.classList.toggle('hide-read', hide);
    toggle.checked = hide;
  }
  applyHide(readJson(HIDE_KEY, false) === true);
  toggle.addEventListener('change', function () {
    applyHide(toggle.checked);
    writeJson(HIDE_KEY, toggle.checked);
  });

  save();
  paint();
})();
