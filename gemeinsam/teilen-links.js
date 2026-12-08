/** Öffentliche Teilen-Adressen. Auflösung ausschließlich nach Anmeldung/RLS. */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./erstellen'), require('./benutzername'));
  } else {
    global.TeilenLinks = factory(global.Erstellen, global.Benutzername);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Erstellen, Benutzername) {
  'use strict';
  var RESERVIERT = ['lib', 'gemeinsam', 'api', 'captcha', 'reset-password', 'impressum',
    'datenschutz', 'kinderschutz', 'konto-loeschen', '.well-known', 'story', 'favicon.ico'];
  // Verzeichnisliste web/public; Einheitstest erzwingt Aktualisierung bei neuen Einträgen.
  var STATIK = ['anmeldung.js', 'app.js', 'captcha-seite.js', 'captcha.js',
    'darstellung-start.js', 'farbfilter-start.js', 'icon-180.png', 'icon-192.png',
    'icon-512.png', 'icons.js', 'impressionen.js', 'index.html', 'jsqr.js',
    'jsqr.license', 'krypto.js', 'lib', 'manifest.webmanifest', 'nachricht.wav',
    'pull-to-refresh.js', 'reset-password.css', 'reset-password.html',
    'reset-password.js', 'sicherheit-web.js', 'sounds', 'styles.css'];
  var TEXTE = {
    kopiert: 'Link kopiert',
    profilFehlt: 'Dieses Profil ist nicht verfügbar.',
    storyFehlt: 'Diese Story ist nicht verfügbar.'
  };
  function reserviert(handle) {
    var n = Benutzername.normal(handle);
    return n.indexOf('recht') === 0 || RESERVIERT.indexOf(n) !== -1;
  }
  function handleGueltig(handle) {
    return typeof handle === 'string' && !Benutzername.pruefe(handle);
  }
  function pfadFrei(handle) {
    return handleGueltig(handle) && !reserviert(handle) && STATIK.indexOf(Benutzername.normal(handle)) === -1;
  }
  function storyIdGueltig(id) {
    return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  }
  function profilLink(handle) {
    if (!handleGueltig(handle)) return '';
    var n = Benutzername.normal(handle);
    return Erstellen.WEBSITE + (pfadFrei(n) ? '/' + n : '/?profil=' + encodeURIComponent(n));
  }
  function storyLink(id) {
    return storyIdGueltig(id) ? Erstellen.WEBSITE + '/story/' + id.toLowerCase() : '';
  }
  function beitragLink(id) {
    return Erstellen.WEBSITE + '/?beitrag=' + encodeURIComponent(id);
  }
  function einladungText() { return 'Komm zu All Media: ' + Erstellen.WEBSITE; }
  /** Nur die kanonische Pfadform; kein @, Leerraum oder Slash im Handle. */
  function zielAus(pfad, suche) {
    var story = pfad.match(/^\/story\/([^/]+)$/);
    if (story && storyIdGueltig(story[1])) return { art: 'story', id: story[1].toLowerCase() };
    var profil = pfad.match(/^\/([^/]+)$/);
    if (profil && pfadFrei(profil[1]) && /^[a-z0-9._]+$/i.test(profil[1])) {
      return { art: 'profil', id: Benutzername.normal(profil[1]) };
    }
    if (pfad !== '/') return null;
    var params = new URLSearchParams(suche || '');
    if (handleGueltig(params.get('profil'))) return { art: 'profil', id: Benutzername.normal(params.get('profil')) };
    if (storyIdGueltig(params.get('story'))) return { art: 'story', id: params.get('story').toLowerCase() };
    return null;
  }
  return { TEXTE: TEXTE, reserviert: reserviert, handleGueltig: handleGueltig, pfadFrei: pfadFrei,
    storyIdGueltig: storyIdGueltig, profilLink: profilLink, storyLink: storyLink,
    beitragLink: beitragLink, einladungText: einladungText, zielAus: zielAus };
});
