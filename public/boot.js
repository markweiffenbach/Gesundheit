// Startprüfung: Startet die App nicht (z. B. Skriptfehler), erscheint nach einigen Sekunden eine Meldung
// statt einer leeren Seite. Läuft vor der eigentlichen App und sendet nichts nach außen.
(function () {
  var errors = [];
  window.addEventListener('error', function (e) {
    errors.push((e.message || 'Fehler') + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    errors.push('Promise: ' + (r && r.message ? r.message : String(r)));
  });
  function el(tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; }
  setTimeout(function () {
    if (window.__appStarted) return;
    document.body.classList.remove('shielded');
    var app = document.getElementById('app');
    if (!app) return;
    var box = el('div', 'lock-screen');
    box.appendChild(el('h1', null, 'Die App startet nicht'));
    box.appendChild(el('p', 'sub center', errors.length ? 'Fehlermeldung:' : 'Das Programm wurde nicht vollständig geladen.'));
    for (var i = 0; i < errors.length && i < 5; i++) box.appendChild(el('p', 'error center', errors[i]));
    box.appendChild(el('p', 'caption center', navigator.userAgent));
    var reload = el('button', 'primary', 'Neu laden');
    reload.onclick = function () { location.reload(); };
    var reset = el('button', 'secondary', 'Programmdateien neu laden');
    reset.onclick = function () {
      var done = function () { location.reload(); };
      var jobs = [];
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
          return Promise.all(rs.filter(function (r) { return r.scope === new URL('./', location.href).href; }).map(function (r) { return r.unregister(); }));
        }));
      }
      if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('gesundheit-') === 0; }).map(function (k) { return caches.delete(k); })); }));
      Promise.all(jobs).then(done, done);
    };
    box.appendChild(reload);
    box.appendChild(reset);
    box.appendChild(el('p', 'caption center', '„Programmdateien neu laden“ löscht nur den Offline-Zwischenspeicher, nicht eure Gesundheitsdaten.'));
    app.replaceChildren ? app.replaceChildren(box) : (app.innerHTML = '', app.appendChild(box));
  }, 10000);
})();
