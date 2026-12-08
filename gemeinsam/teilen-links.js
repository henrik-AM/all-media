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
    'datenschutz', 'kinderschutz', 'konto-loeschen', '.well-known', 'story'];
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
    return typeof handle === 'string' && !Benutzername.pruefe(handle) && !reserviert(handle);
  }
  function storyIdGueltig(id) {
    return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  }
  function profilLink(handle) {
    return handleGueltig(handle) ? Erstellen.WEBSITE + '/' + Benutzername.normal(handle) : '';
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
    if (profil && handleGueltig(profil[1]) && /^[a-z0-9._]+$/i.test(profil[1])) {
      return { art: 'profil', id: Benutzername.normal(profil[1]) };
    }
    if (pfad !== '/') return null;
    var params = new URLSearchParams(suche || '');
    if (handleGueltig(params.get('profil'))) return { art: 'profil', id: Benutzername.normal(params.get('profil')) };
    if (storyIdGueltig(params.get('story'))) return { art: 'story', id: params.get('story').toLowerCase() };
    return null;
  }
  return { TEXTE: TEXTE, reserviert: reserviert, handleGueltig: handleGueltig,
    storyIdGueltig: storyIdGueltig, profilLink: profilLink, storyLink: storyLink,
    beitragLink: beitragLink, einladungText: einladungText, zielAus: zielAus };
});
