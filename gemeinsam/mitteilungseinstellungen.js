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

  function neueChatnachrichten(vorher, jetzt, ich, einstellungen, bereich, stummeProfile) {
    const alteNachrichten = new Map(vorher.map((chat) => [chat.id, chat.letzteNachricht]));
    // Alle Vergleichszeiten stammen aus der Datenbank.
    const letzterStand = Math.max(-Infinity, ...vorher.map((chat) => Date.parse(chat.letzteNachricht?.zeit) || -Infinity));
    return jetzt.flatMap((chat) => {
      const n = chat.letzteNachricht;
      const alt = alteNachrichten.get(chat.id);
      const zeit = Date.parse(n?.zeit);
      const neuer = alt ? n?.id !== alt.id && zeit >= Date.parse(alt.zeit)
        : Number.isFinite(zeit) && (alteNachrichten.has(chat.id) || zeit >= letzterStand);
      if (n?.absender && n.absender !== ich && neuer
        && (chat.unreadCount ?? chat.unread) > 0 && !chat.muted && !chat.mitteilungenAus
        && !stummeProfile.includes(n.absender)
        && !stumm(einstellungen, bereich, 'p', n.absender)
        && !(chat.isGroup && stumm(einstellungen, bereich, 'g', chat.id))) {
        return [{ chatId: chat.id, absender: n.absender, zeit: n.zeit }];
      }
      return [];
    });
  }

  function chatHinweisfilter() {
    // Eine Chat-Erwähnung kann vor oder nach dem Chat selbst ankommen. Beide
    // Ereignisse tragen Datenbankzeiten. Je Chat und Absender wird nur ein
    // zeitnahes Paar zusammengeführt, damit die normalen Chat-Hinweise bleiben.
    const offen = [];
    return (quelle, { chatId, absender, zeit }) => {
      const ms = Date.parse(zeit);
      const gegenstueck = offen.findIndex((e) => e.quelle !== quelle && e.chatId === chatId
        && e.absender === absender && Math.abs(e.ms - ms) <= 5000);
      if (gegenstueck >= 0) {
        offen.splice(gegenstueck, 1);
        return false;
      }
      offen.push({ quelle, chatId, absender, ms });
      if (offen.length > 64) offen.shift();
      return true;
    };
  }

  return { STANDARD, WAHL, VORSCHAU_INFO, BEREICHE, schluessel, aktiv, stummSchluessel, stummIds, stumm, neueChatnachrichten, chatHinweisfilter };
});
