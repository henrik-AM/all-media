(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.Mitteilungseinstellungen = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STANDARD = 'Wie global';
  const WAHL = [STANDARD, 'An', 'Aus'];
  const VORSCHAU_INFO = 'Zeigt den Inhalt in der Chatliste und den Text in der Mitteilungsliste. Bei ausgeschalteter Vorschau siehst du weiterhin, dass etwas Neues da ist.';
  const BEREICHE = { messenger: 'Messenger', videos: 'Videos', communities: 'Communitys' };

  function schluessel(art, bereich) {
    return `${art}:${bereich}`;
  }

  function aktiv(einstellungen, art, bereich) {
    const lokal = bereich && einstellungen?.[schluessel(art, bereich)];
    if (lokal === 'An' || lokal === 'Aus') return lokal === 'An';
    return einstellungen?.[art] !== 'aus';
  }

  function stummSchluessel(bereich, art, id) {
    return `ms:${bereich}:${art}:${id}`;
  }

  function stummIds(einstellungen, bereich, art) {
    const anfang = stummSchluessel(bereich, art, '');
    return Object.entries(einstellungen ?? {})
      .filter(([key, wert]) => wert === 'an' && key.startsWith(anfang))
      .map(([key]) => key.slice(anfang.length));
  }

  function stumm(einstellungen, bereich, art, id) {
    return einstellungen?.[stummSchluessel(bereich, art, id)] === 'an';
  }

  function neueChatnachricht(vorher, jetzt, ich, einstellungen, bereich, stummeProfile, seit) {
    const alt = new Set(vorher.map((chat) => chat.letzteNachricht?.id));
    return jetzt.some((chat) => {
      const n = chat.letzteNachricht;
      return n?.absender && n.absender !== ich && !alt.has(n.id) && Date.parse(n.zeit) >= seit
        && (chat.unreadCount ?? chat.unread) > 0 && !chat.muted && !chat.mitteilungenAus
        && !stummeProfile.includes(n.absender)
        && !stumm(einstellungen, bereich, 'p', n.absender)
        && !(chat.isGroup && stumm(einstellungen, bereich, 'g', chat.id));
    });
  }

  return { STANDARD, WAHL, VORSCHAU_INFO, BEREICHE, schluessel, aktiv, stummSchluessel, stummIds, stumm, neueChatnachricht };
});
