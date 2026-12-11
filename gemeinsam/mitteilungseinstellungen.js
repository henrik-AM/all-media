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

  function neueChatnachricht(vorher, jetzt, ich, einstellungen, bereich, stummeProfile) {
    const alteNachrichten = new Map(vorher.map((chat) => [chat.id, chat.letzteNachricht]));
    // Alle Vergleichszeiten stammen aus der Datenbank. Bei einem erstmals
    // sichtbaren Chat, etwa nach Annahme einer Anfrage, keinen Altbestand tönen lassen.
    const letzterStand = Math.max(-Infinity, ...vorher.map((chat) => Date.parse(chat.letzteNachricht?.zeit) || -Infinity));
    return jetzt.some((chat) => {
      const n = chat.letzteNachricht;
      const alt = alteNachrichten.get(chat.id);
      const zeit = Date.parse(n?.zeit);
      const neuer = alt ? n?.id !== alt.id && zeit >= Date.parse(alt.zeit) : zeit >= letzterStand;
      return n?.absender && n.absender !== ich && neuer
        && (chat.unreadCount ?? chat.unread) > 0 && !chat.muted && !chat.mitteilungenAus
        && !stummeProfile.includes(n.absender)
        && !stumm(einstellungen, bereich, 'p', n.absender)
        && !(chat.isGroup && stumm(einstellungen, bereich, 'g', chat.id));
    });
  }

  function eigenerGlockenhinweis(art, zielart) {
    // Die Chatnachricht hat ihren eigenen Hinweis. Die Erwähnung bleibt in
    // der Glocke, erzeugt beim späteren Polling aber kein zweites Signal.
    return art !== 'mention' || zielart !== 'chat';
  }

  return { STANDARD, WAHL, VORSCHAU_INFO, BEREICHE, schluessel, aktiv, stummSchluessel, stummIds, stumm, neueChatnachricht, eigenerGlockenhinweis };
});
