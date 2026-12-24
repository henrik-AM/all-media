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

  /*
   * Ruhezeiten (E16-8, Q33): stehen jetzt unter Bildschirmzeit, eine oder
   * mehrere eigene Zeitspannen. Wirkung: In einer Ruhezeit kommen bei neuen
   * Mitteilungen weder Ton noch Vibration — Glocke, Chatliste und Vorschau
   * füllen sich weiter, nichts wird gesperrt (das tut die Auszeit).
   * Gespeichert in user_settings unter `ruhezeiten` als JSON-Liste
   * [{ von: 'HH:MM', bis: 'HH:MM', tage: [1..7] }] (1 = Montag). Bis E16-8
   * stand dort eine feste Wahl („22 – 7 Uhr“ …) ohne jede Wirkung; die wird
   * beim Lesen übernommen. Es gilt die Uhr des Geräts — dort klingelt es.
   */
  const RUHE_SCHLUESSEL = 'ruhezeiten';
  const RUHE_MAX = 6;
  const ALLE_TAGE = [1, 2, 3, 4, 5, 6, 7];
  const TAG_NAMEN = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const RUHE_INFO = 'In einer Ruhezeit kommen bei neuen Mitteilungen weder Ton noch Vibration. Nachrichten, Glocke und Vorschau kommen trotzdem an, und alles bleibt offen. Bereiche sperren kannst du mit der Auszeit.';
  const RUHE_ALT = { '22 – 7 Uhr': ['22:00', '07:00'], '23 – 8 Uhr': ['23:00', '08:00'], '0 – 9 Uhr': ['00:00', '09:00'] };

  function minute(text) {
    const t = /^(\d{1,2}):(\d{2})$/.exec(String(text ?? '').trim());
    if (!t || Number(t[1]) > 23 || Number(t[2]) > 59) return null;
    return Number(t[1]) * 60 + Number(t[2]);
  }

  function hhmm(m) {
    const z = (n) => (n < 10 ? '0' : '') + n;
    const x = ((Math.round(m) % 1440) + 1440) % 1440;
    return z(Math.floor(x / 60)) + ':' + z(x % 60);
  }

  /** Eine Ruhezeit prüfen: null = gültig, sonst der Grund. */
  function ruhezeitPruefen(e) {
    if (!e || typeof e !== 'object') return 'Die Ruhezeit ist ungültig.';
    const von = minute(e.von);
    const bis = minute(e.bis);
    if (von == null || bis == null) return 'Die Ruhezeit braucht Beginn und Ende.';
    if (von === bis) return 'Beginn und Ende sind gleich.';
    if (!Array.isArray(e.tage) || !e.tage.length || e.tage.some((t) => !ALLE_TAGE.includes(t))) return 'Wähle mindestens einen Tag.';
    return null;
  }

  /** Den gespeicherten Wert lesen — Liste, alte feste Wahl oder nichts. */
  function ruhezeitenLesen(wert) {
    if (wert == null || wert === '' || wert === 'Aus') return [];
    if (RUHE_ALT[wert]) return [{ von: RUHE_ALT[wert][0], bis: RUHE_ALT[wert][1], tage: ALLE_TAGE.slice() }];
    let liste;
    try {
      liste = JSON.parse(wert);
    } catch {
      return [];
    }
    if (!Array.isArray(liste)) return [];
    return liste
      .filter((e) => ruhezeitPruefen(e) === null)
      .slice(0, RUHE_MAX)
      .map((e) => ({ von: hhmm(minute(e.von)), bis: hhmm(minute(e.bis)), tage: ALLE_TAGE.filter((t) => e.tage.includes(t)) }));
  }

  /** Zum Speichern: geprüft und als JSON-Text. Wirft bei Ungültigem. */
  function ruhezeitenSchreiben(liste) {
    if (!Array.isArray(liste) || liste.length > RUHE_MAX) throw new Error(`Höchstens ${RUHE_MAX} Ruhezeiten.`);
    for (const e of liste) {
      const f = ruhezeitPruefen(e);
      if (f) throw new Error(f);
    }
    return JSON.stringify(liste.map((e) => ({ von: hhmm(minute(e.von)), bis: hhmm(minute(e.bis)), tage: ALLE_TAGE.filter((t) => e.tage.includes(t)) })));
  }

  /** „Mo–Fr“, „Täglich“, „Sa, So“ … */
  function tageText(tage) {
    const t = ALLE_TAGE.filter((x) => (tage || []).includes(x));
    if (t.length === 7) return 'Täglich';
    if (t.join() === '1,2,3,4,5') return 'Mo–Fr';
    if (t.join() === '6,7') return 'Wochenende';
    return t.map((x) => TAG_NAMEN[x - 1]).join(', ');
  }

  function ruhezeitText(e) {
    return `${e.von}–${e.bis} · ${tageText(e.tage)}`;
  }

  /** Was in den Einstellungen neben „Ruhezeiten“ steht. */
  function ruhezeitenWert(wert) {
    const l = ruhezeitenLesen(wert);
    if (!l.length) return 'Aus';
    return l.length === 1 ? `${l[0].von}–${l[0].bis}` : `${l.length} Ruhezeiten`;
  }

  /**
   * Liegt `jetzt` (Gerätezeit) in einer Ruhezeit? Über Mitternacht zählt der
   * Tag, an dem sie begann: „Fr 22:00–07:00“ gilt auch Samstag 06:00.
   */
  function ruhezeitAktiv(liste, jetzt) {
    const d = jetzt instanceof Date ? jetzt : new Date(jetzt == null ? Date.now() : jetzt);
    const m = d.getHours() * 60 + d.getMinutes();
    const heute = d.getDay() === 0 ? 7 : d.getDay();
    const gestern = heute === 1 ? 7 : heute - 1;
    return (liste || []).some((e) => {
      const von = minute(e.von);
      const bis = minute(e.bis);
      if (von == null || bis == null || von === bis) return false;
      if (von < bis) return m >= von && m < bis && e.tage.includes(heute);
      return (m >= von && e.tage.includes(heute)) || (m < bis && e.tage.includes(gestern));
    });
  }

  /**
   * Ton bzw. Vibration für eine NEUE Mitteilung: der Schalter (global oder je
   * Bereich) und keine laufende Ruhezeit. Die Vorschau hängt nicht daran.
   */
  function hinweisAn(einstellungen, art, bereich, jetzt) {
    if (!aktiv(einstellungen, art, bereich)) return false;
    if (art !== 'toene' && art !== 'vibration') return true;
    return !ruhezeitAktiv(ruhezeitenLesen(einstellungen?.[RUHE_SCHLUESSEL]), jetzt);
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
        && (chat.unreadCount ?? chat.unread) > 0 && !(chat.muted && !(Date.parse(chat.stummBis || '') <= Date.now())) && !chat.mitteilungenAus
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

  return {
    STANDARD, WAHL, VORSCHAU_INFO, BEREICHE, schluessel, aktiv, stummSchluessel, stummIds, stumm, neueChatnachrichten, chatHinweisfilter,
    RUHE_SCHLUESSEL, RUHE_MAX, RUHE_INFO, ALLE_TAGE, TAG_NAMEN,
    ruhezeitPruefen, ruhezeitenLesen, ruhezeitenSchreiben, ruhezeitText, ruhezeitenWert, tageText, ruhezeitAktiv, hinweisAn,
  };
});
