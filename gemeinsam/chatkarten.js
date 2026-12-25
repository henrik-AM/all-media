/**
 * Karten im Chat — einmal für App und Website.
 * Messenger-Feedback (Dezember 2026) Kasten 6: Abstimmung, Ereignis, Standortanfrage.
 *
 * WARUM DIE KARTE IM TEXT STEHT
 * Wie beim Standort (ortsuche.js): Der Text läuft im Zweierchat durch die
 * Verschlüsselung. Eigene Spalten für Frage oder Ort lägen im Klartext daneben.
 * Lesbar bleibt er auch dort, wo es die Karte nicht gibt (Export, alter Stand):
 *
 *   📊 Abstimmung: Pizza oder Pasta?        📅 Ereignis: Grillen
 *   • Pizza                                 Beginn: 24.07.2027, 18:00 Uhr (UTC+02:00)
 *   • Pasta                                 Ende: 24.07.2027, 22:00 Uhr (UTC+02:00)
 *   Mehrere Antworten möglich               Ort: Stadtpark
 *                                           Info: Bitte Salat mitbringen
 *
 * Stimmen liegen als Nummern in `chat_antworten` (Schema 189). Die Köpfe prüft
 * dort intern.ist_chatkarte(): Wer sie hier ändert, ändert sie dort.
 */
(function (wurzel, bauen) {
  if (typeof module === 'object' && module.exports) module.exports = bauen();
  else wurzel.ChatKarten = bauen();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var GRENZEN = { frage: 200, antwort: 100, antwortenMin: 2, antwortenMax: 12, name: 100, ort: 200, info: 1000 };
  var POLL = '📊 Abstimmung: ';
  var EREIGNIS = '📅 Ereignis: ';
  var ABGESAGT = '📅 Abgesagt: ';
  var MEHRFACH = 'Mehrere Antworten möglich';
  var ZUSAGEN = ['Dabei', 'Vielleicht', 'Nicht dabei'];
  var DAUERN = [
    { minuten: 15, name: '15 Minuten' },
    { minuten: 60, name: '1 Stunde' },
    { minuten: 480, name: '8 Stunden' },
  ];

  /** Eine Zeile, ohne Umbrüche und Steuerzeichen — sonst ließe sich das Format fälschen. */
  function zeile(wert, max) {
    return String(wert == null ? '' : wert)
      .replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, ' ')
      .replace(/\s+/g, ' ').trim().slice(0, max).trim();
  }
  function zwei(n) { return (n < 10 ? '0' : '') + n; }
  function gueltig(d) { return d instanceof Date && !isNaN(d.getTime()); }

  // ------------------------------------------------------------ Abstimmung --

  function abstimmungPruefen(a) {
    var frage = zeile(a && a.frage, GRENZEN.frage);
    var antworten = ((a && a.antworten) || []).map(function (x) { return zeile(x, GRENZEN.antwort); }).filter(Boolean);
    if (!frage) return { fehler: 'Bitte gib eine Frage ein.' };
    if (antworten.length < GRENZEN.antwortenMin) return { fehler: 'Bitte gib mindestens zwei Antworten ein.' };
    if (antworten.length > GRENZEN.antwortenMax) return { fehler: 'Höchstens zwölf Antworten sind möglich.' };
    var klein = antworten.map(function (x) { return x.toLowerCase(); });
    if (klein.some(function (x, i) { return klein.indexOf(x) !== i; })) return { fehler: 'Zwei Antworten sind gleich.' };
    return { frage: frage, antworten: antworten, mehrfach: Boolean(a.mehrfach) };
  }

  function abstimmungAlsText(a) {
    var p = abstimmungPruefen(a);
    if (p.fehler) return '';
    return [POLL + p.frage].concat(p.antworten.map(function (x) { return '• ' + x; }), p.mehrfach ? [MEHRFACH] : []).join('\n');
  }

  // -------------------------------------------------------------- Ereignis --

  /** 24.07.2027, 18:00 Uhr (UTC+02:00) — Ortszeit des Erstellers samt Abstand, damit jeder denselben Moment meint. */
  function zeitText(d) {
    var ab = -d.getTimezoneOffset();
    var b = Math.abs(ab);
    return zwei(d.getDate()) + '.' + zwei(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + zwei(d.getHours()) + ':' + zwei(d.getMinutes()) +
      ' Uhr (UTC' + (ab < 0 ? '-' : '+') + zwei(Math.floor(b / 60)) + ':' + zwei(b % 60) + ')';
  }
  function zeitLesen(s) {
    var m = String(s).match(/^(\d{2})\.(\d{2})\.(\d{4}), (\d{2}):(\d{2}) Uhr \(UTC([+-])(\d{2}):(\d{2})\)$/);
    if (!m) return null;
    var tag = +m[1], monat = +m[2], jahr = +m[3], h = +m[4], min = +m[5];
    var probe = new Date(Date.UTC(jahr, monat - 1, tag));
    if (probe.getUTCDate() !== tag || probe.getUTCMonth() !== monat - 1 || h > 23 || min > 59 || +m[7] > 14 || +m[8] > 59) return null;
    return new Date(Date.UTC(jahr, monat - 1, tag, h, min) - (m[6] === '-' ? -1 : 1) * (+m[7] * 60 + +m[8]) * 60000);
  }

  function ereignisPruefen(e) {
    var name = zeile(e && e.name, GRENZEN.name);
    var info = String((e && e.info) || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
      .replace(/\n{3,}/g, '\n\n').trim().slice(0, GRENZEN.info).trim();
    if (!name) return { fehler: 'Bitte gib einen Namen ein.' };
    if (!gueltig(e.beginn) || e.beginn.getFullYear() < 1000 || e.beginn.getFullYear() > 9999) return { fehler: 'Bitte wähle Datum und Uhrzeit.' };
    if (e.ende && (!gueltig(e.ende) || e.ende <= e.beginn)) return { fehler: 'Das Ende muss nach dem Beginn liegen.' };
    return { name: name, beginn: e.beginn, ende: e.ende || null, ort: zeile(e.ort, GRENZEN.ort), info: info, abgesagt: Boolean(e.abgesagt) };
  }

  function ereignisAlsText(e) {
    var p = ereignisPruefen(e);
    if (p.fehler) return '';
    var teile = [(p.abgesagt ? ABGESAGT : EREIGNIS) + p.name, 'Beginn: ' + zeitText(p.beginn)];
    if (p.ende) teile.push('Ende: ' + zeitText(p.ende));
    if (p.ort) teile.push('Ort: ' + p.ort);
    if (p.info) teile.push('Info: ' + p.info);
    return teile.join('\n');
  }

  // ------------------------------------------------------------ Text → Karte --

  /** Nachrichtentext → Karte oder null. Streng: Was nicht genau passt, bleibt Text. */
  function ausText(text) {
    var s = String(text == null ? '' : text);
    if (s.indexOf('📊') !== 0 && s.indexOf('📅') !== 0) return null;
    var z = s.split('\n');
    if (s.indexOf(POLL) === 0) {
      var frage = z[0].slice(POLL.length);
      var rest = z.slice(1);
      var mehrfach = rest[rest.length - 1] === MEHRFACH;
      if (mehrfach) rest = rest.slice(0, -1);
      if (!frage.trim() || rest.length < GRENZEN.antwortenMin || rest.length > GRENZEN.antwortenMax) return null;
      if (rest.some(function (x) { return x.indexOf('• ') !== 0 || !x.slice(2).trim(); })) return null;
      return { art: 'abstimmung', frage: frage, antworten: rest.map(function (x) { return x.slice(2); }), mehrfach: mehrfach };
    }
    var abgesagt = s.indexOf(ABGESAGT) === 0;
    if (!abgesagt && s.indexOf(EREIGNIS) !== 0) return null;
    var name = z[0].slice((abgesagt ? ABGESAGT : EREIGNIS).length);
    var i = 1;
    var nimm = function (kopf) { return z[i] !== undefined && z[i].indexOf(kopf) === 0 ? z[i++].slice(kopf.length) : null; };
    var beginn = zeitLesen(nimm('Beginn: ') || '');
    var endeText = nimm('Ende: ');
    var ende = endeText ? zeitLesen(endeText) : null;
    var ort = nimm('Ort: ') || '';
    var info = nimm('Info: ');
    if (info !== null) { info = [info].concat(z.slice(i)).join('\n'); i = z.length; }
    if (!name.trim() || !beginn || (endeText && (!ende || ende <= beginn)) || i !== z.length) return null;
    return { art: 'ereignis', name: name, beginn: beginn, ende: ende, ort: ort, info: info || '', abgesagt: abgesagt };
  }

  /** Eine Zeile für Chatliste, Antwortbezug und Treffer; null, wenn es keine Karte ist. */
  function vorschau(text) {
    if (stickerForm(text)) return STICKER;
    if (gifAus(text)) return GIF_KURZ;
    return ausText(text) ? String(text).split('\n')[0] : null;
  }

  // ------------------------------------------------------- Sticker und GIFs --

  /*
   * Kasten 7 (Dezember 2026). Die Form eines Stickers und die Adresse eines
   * GIFs aus der Suche stehen im Text der Nachricht: So laufen sie im
   * Zweierchat durch die Verschlüsselung, und ein älteres Gerät zeigt einen
   * lesbaren Satz. Die Adresse ist fremde Eingabe: Geladen wird nur, was
   * genau auf den Bilderserver von KLIPY zeigt.
   */
  var STICKER = '🏷️ Sticker';
  var FORMEN = [{ key: 'rund', name: 'Abgerundet' }, { key: 'kreis', name: 'Kreis' }, { key: 'eckig', name: 'Eckig' }];
  var FORM_TEXT = { rund: '', kreis: ' · Kreis', eckig: ' · eckig' };
  var GIF_KURZ = '🎞️ GIF';
  var GIF = GIF_KURZ + ': ';
  var GIF_HOST = 'static.klipy.com';
  var GIF_ADRESSE = /^https:\/\/static\.klipy\.com\/[A-Za-z0-9._~\/-]{1,300}\.(gif|webp)$/;

  function stickerAlsText(form) { return STICKER + (FORM_TEXT[form] || ''); }

  /** 'rund' | 'kreis' | 'eckig', oder null, wenn der Text kein Sticker ist. */
  function stickerForm(text) {
    for (var f in FORM_TEXT) if (text === STICKER + FORM_TEXT[f]) return f;
    return null;
  }

  function gifAdresseGut(url) { return typeof url === 'string' && GIF_ADRESSE.test(url) && url.indexOf('..') < 0; }

  function gifAlsText(g) {
    var titel = String(g.titel || '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'ohne Titel';
    var b = Math.round(Number(g.breite)), h = Math.round(Number(g.hoehe));
    if (!gifAdresseGut(g.url) || !(b > 0 && b <= 4000 && h > 0 && h <= 4000)) return '';
    return GIF + titel + '\n' + g.url + '\n' + b + ' × ' + h;
  }

  function gifAus(text) {
    var s = String(text == null ? '' : text);
    if (s.indexOf(GIF) !== 0) return null;
    var z = s.split('\n');
    var m = /^(\d{1,4}) × (\d{1,4})$/.exec(z[2] || '');
    if (z.length !== 3 || !m || !gifAdresseGut(z[1]) || !+m[1] || !+m[2] || +m[1] > 4000 || +m[2] > 4000) return null;
    return { titel: z[0].slice(GIF.length), url: z[1], breite: +m[1], hoehe: +m[2] };
  }

  /**
   * Stimmen auszählen. Die Datenbank kennt weder Zahl noch Art der Antworten:
   * Nummern, die es nicht gibt, zählen nicht; ohne Mehrfachwahl zählt nur die erste.
   */
  function werten(karte, stimmen, ich) {
    var zahl = karte.art === 'ereignis' ? ZUSAGEN.length : karte.antworten.length;
    var je = [];
    for (var i = 0; i < zahl; i++) je.push([]);
    var meine = [];
    var personen = 0;
    (stimmen || []).forEach(function (s) {
      var wahl = (s.auswahl || []).filter(function (n, k, alle) { return n >= 0 && n < zahl && alle.indexOf(n) === k; });
      if (karte.art === 'ereignis' || !karte.mehrfach) wahl = wahl.slice(0, 1);
      if (!wahl.length) return;
      personen++;
      wahl.forEach(function (n) { je[n].push(s.userId); });
      if (s.userId === ich) meine = wahl;
    });
    return { je: je, meine: meine, personen: personen };
  }

  /** Neue Auswahl nach dem Antippen; noch einmal antippen nimmt zurück. */
  function tippen(karte, meine, n) {
    if (meine.indexOf(n) >= 0) return meine.filter(function (x) { return x !== n; });
    return karte.art === 'abstimmung' && karte.mehrfach ? meine.concat(n).sort(function (a, b) { return a - b; }) : [n];
  }

  // ----------------------------------------------------------- Anzeige --

  var TAGE = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];
  function tag(d) { return TAGE[d.getDay()] + ', ' + zwei(d.getDate()) + '.' + zwei(d.getMonth() + 1) + '.' + d.getFullYear(); }
  function uhr(d) { return zwei(d.getHours()) + ':' + zwei(d.getMinutes()); }
  /** Fr., 24.12.2027, 18:00 – 20:00 Uhr (in der Zeit des Geräts). */
  function zeitraum(e) {
    if (!e.ende) return tag(e.beginn) + ', ' + uhr(e.beginn) + ' Uhr';
    if (tag(e.beginn) === tag(e.ende)) return tag(e.beginn) + ', ' + uhr(e.beginn) + ' – ' + uhr(e.ende) + ' Uhr';
    return tag(e.beginn) + ', ' + uhr(e.beginn) + ' Uhr – ' + tag(e.ende) + ', ' + uhr(e.ende) + ' Uhr';
  }

  // ------------------------------------------------------------ Kalender --

  function utc(d) {
    return d.getUTCFullYear() + zwei(d.getUTCMonth() + 1) + zwei(d.getUTCDate()) + 'T' + zwei(d.getUTCHours()) + zwei(d.getUTCMinutes()) + zwei(d.getUTCSeconds()) + 'Z';
  }
  function maske(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  /** RFC 5545: höchstens 75 Byte je Zeile, Fortsetzung mit Leerzeichen; Zeichen nie zerschneiden. */
  function falten(s) {
    var aus = '', n = 0;
    Array.from(s).forEach(function (z) {
      var c = z.codePointAt(0);
      var b = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
      if (n + b > 73) { aus += '\r\n '; n = 1; }
      aus += z; n += b;
    });
    return aus;
  }
  /**
   * Kalenderdatei. `id` (Nachricht) macht aus einer Änderung denselben Termin.
   * Die Nummer der Fassung kommt vom Stand der Nachricht, nicht von der Uhr:
   * Ein Gerät mit alter Fassung darf die neue im Kalender nicht verdrängen.
   */
  function alsIcs(e, id, fassung, jetzt) {
    var stand = jetzt || new Date();
    var f = fassung ? Math.floor(new Date(fassung).getTime() / 1000 - 1.7e9) : 0;
    var ende = e.ende || new Date(e.beginn.getTime() + 3600000);
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//All Media//Chat//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
      'UID:' + id + '@all-media.app', 'DTSTAMP:' + utc(stand), 'SEQUENCE:' + (f > 0 ? f : 0),
      'DTSTART:' + utc(e.beginn), 'DTEND:' + utc(ende), 'SUMMARY:' + maske(e.name)]
      .concat(e.ort ? ['LOCATION:' + maske(e.ort)] : [], e.info ? ['DESCRIPTION:' + maske(e.info)] : [],
        ['STATUS:' + (e.abgesagt ? 'CANCELLED' : 'CONFIRMED'), 'END:VEVENT', 'END:VCALENDAR'])
      .map(falten).join('\r\n') + '\r\n';
  }

  // ------------------------------------------------------ Standortanfrage --

  var GUELTIG_MS = 24 * 3600 * 1000;
  /** Offene Anfragen gelten 24 Stunden; die Datenbank prüft dasselbe. */
  function anfrageZustand(a, jetzt) {
    if (a.zustand === 'offen' && (jetzt || Date.now()) - new Date(a.angelegt).getTime() >= GUELTIG_MS) return 'abgelaufen';
    return a.zustand;
  }
  function dauerName(minuten) {
    var d = DAUERN.filter(function (x) { return x.minuten === minuten; })[0];
    return d ? d.name : minuten + ' Minuten';
  }
  /** Was auf der Karte steht. `a` fehlt, solange der Zustand nicht geladen ist. */
  function anfrageSatz(a, vonMir, name, jetzt) {
    var kopf = vonMir ? 'Du hast den Standort angefragt' : name + ' fragt nach deinem Standort';
    if (!a) return { kopf: kopf, stand: '' };
    var z = anfrageZustand(a, jetzt);
    var dauer = a.minuten ? ', ' + dauerName(a.minuten) : '';
    var stand = {
      offen: vonMir ? 'Wartet auf Antwort' : 'Du entscheidest, ob und wie lange du teilst.',
      angenommen: (vonMir ? 'Angenommen' : 'Du hast angenommen') + dauer,
      abgelehnt: vonMir ? 'Abgelehnt' : 'Du hast abgelehnt',
      zurueckgenommen: vonMir ? 'Du hast die Anfrage zurückgenommen' : 'Zurückgenommen',
      abgelaufen: 'Abgelaufen',
    }[z] || '';
    return { kopf: kopf, stand: stand };
  }

  /** Die Zeile, die eine Standortanfrage trägt (von der Datenbank angelegt, ohne Text). */
  function istAnfrage(m) { return Boolean(m) && m.hinweis === 'standortanfrage'; }
  function anfrageVorschau(vonMir) { return vonMir ? 'Du hast den Standort angefragt' : 'Fragt nach deinem Standort'; }

  // ------------------------------------ Telefonnummern und Termine im Text --

  var MONATE = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
  var WOCHENTAGE = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'];
  var UHR = '(?:(?:um|ab|gegen|von)\\s+)?(\\d{1,2})(?:[:.](\\d{2}))?(?:\\s*(?:-|–|bis)\\s*(\\d{1,2})(?:[:.](\\d{2}))?)?(\\s*Uhr)?';

  /** Vorn und hinten kein Buchstabe und keine Ziffer. */
  function frei(text, a, b) {
    return !/[\p{L}\p{N}]/u.test(text.charAt(a - 1)) && !/[\p{L}\p{N}]/u.test(text.charAt(b));
  }
  function alle(text, muster) {
    var r = new RegExp(muster, 'giu'), m, aus = [];
    while ((m = r.exec(text))) { aus.push(m); if (!m[0]) r.lastIndex++; }
    return aus;
  }
  function uhrzeiten(text) {
    return alle(text, UHR).filter(function (m) {
      var h = +m[1], min = +(m[2] || 0);
      // „18“ allein ist keine Uhrzeit, „18.30“ ohne „Uhr“ kann ein Preis sein.
      var sicher = Boolean(m[5]) || /^\D*\d{1,2}:\d{2}/.test(m[0]);
      return sicher && h < 24 && min < 60 && (m[3] === undefined || (+m[3] < 24 && +(m[4] || 0) < 60)) && frei(text, m.index, m.index + m[0].length);
    }).map(function (m) {
      return { a: m.index, b: m.index + m[0].length, h: +m[1], min: +(m[2] || 0), bisH: m[3] === undefined ? null : +m[3], bisMin: +(m[4] || 0) };
    });
  }

  /**
   * Daten im Text. Ohne Jahr gilt das nächste passende, gerechnet ab der
   * Nachricht: „morgen“ von letzter Woche ist nicht morgen.
   */
  function tage(text, bezug) {
    var aus = [];
    var dazu = function (m, jahr, monat, t, nurMitUhr) {
      var ohneJahr = jahr === null;
      if (jahr !== null && jahr < 100) jahr += 2000;
      var d = new Date(ohneJahr ? bezug.getFullYear() : jahr, monat, t);
      if (ohneJahr && bezug - d > 60 * 864e5) d = new Date(bezug.getFullYear() + 1, monat, t);
      if (d.getMonth() !== monat || d.getDate() !== t || d.getFullYear() < 1900 || d.getFullYear() > 2200) return;
      if (frei(text, m.index, m.index + m[0].length)) aus.push({ a: m.index, b: m.index + m[0].length, tag: d, nurMitUhr: Boolean(nurMitUhr) });
    };
    alle(text, '(\\d{4})-(\\d{2})-(\\d{2})').forEach(function (m) { dazu(m, +m[1], +m[2] - 1, +m[3]); });
    alle(text, '(\\d{1,2})\\.\\s?(\\d{1,2})\\.(?:\\s?(\\d{4}|\\d{2})(?!\\d|\\s*Uhr|:|\\.\\d{2}(?!\\d|\\.)))?').forEach(function (m) { dazu(m, m[3] ? +m[3] : null, +m[2] - 1, +m[1]); });
    alle(text, '(\\d{1,2})\\.\\s*(' + MONATE.join('|') + ')(?:\\s+(\\d{4}))?').forEach(function (m) {
      dazu(m, m[3] ? +m[3] : null, MONATE.indexOf(m[2].toLowerCase()), +m[1]);
    });
    alle(text, '(übermorgen|morgen|heute)(?:\\s+(?:früh|vormittag|mittag|nachmittag|abend|nacht))?').forEach(function (m) {
      if (/(guten|schönen|heute)\s+$/i.test(text.slice(0, m.index))) return;
      var d = new Date(bezug.getFullYear(), bezug.getMonth(), bezug.getDate() + { heute: 0, morgen: 1, 'übermorgen': 2 }[m[1].toLowerCase()]);
      dazu(m, d.getFullYear(), d.getMonth(), d.getDate(), true);
    });
    alle(text, '(' + WOCHENTAGE.join('|') + '|sonnabend)(?:(?:vormittag|mittag|nachmittag|abend))?').forEach(function (m) {
      var ziel = m[1].toLowerCase() === 'sonnabend' ? 6 : WOCHENTAGE.indexOf(m[1].toLowerCase());
      var d = new Date(bezug.getFullYear(), bezug.getMonth(), bezug.getDate() + ((ziel - bezug.getDay() + 7) % 7 || 7));
      dazu(m, d.getFullYear(), d.getMonth(), d.getDate(), true);
    });
    return aus;
  }

  /** Nur Füllwörter zwischen Tag und Uhrzeit: „24.12., um 18 Uhr“, nicht über Sätze hinweg. */
  function nah(zwischen) { return /^[\s,.(]*(?:(?:um|ab|gegen|von|am|den|dem|ist|ca\.?|abends|früh|jeweils)[\s,]*)*$/i.test(zwischen) && zwischen.length < 24; }

  /**
   * Antippbare Stellen: [{ art: 'telefon', a, b, text, nummer }] und
   * [{ art: 'termin', a, b, text, beginn, ende, mitUhrzeit }], nach Position.
   */
  function erkennen(text, bezug) {
    var s = String(text == null ? '' : text);
    if (!/\d/.test(s) || s.length > 5000) return [];
    var ab = bezug ? new Date(bezug) : new Date();
    if (!gueltig(ab)) ab = new Date();
    // Adressen und Kontonummern sind weder Nummer noch Termin. Gleiche Länge, damit die Stellen stimmen.
    var leer = function (m) { return m.replace(/[^\n]/g, '\u0001'); };
    s = s.replace(/\b(?:https?:\/\/|www\.|geo:)\S+|\S+@\S+/gi, leer).replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}(?: ?[A-Z0-9]{1,3})?\b/g, leer);
    var zeiten = uhrzeiten(s);
    var treffer = [];
    tage(s, ab).forEach(function (t) {
      if (treffer.some(function (x) { return t.a < x.b && x.a < t.b; })) return;
      var z = zeiten.filter(function (u) { return !u.vergeben && u.a >= t.b && nah(s.slice(t.b, u.a)); })[0] ||
        zeiten.filter(function (u) { return !u.vergeben && u.b <= t.a && nah(s.slice(u.b, t.a)); }).pop();
      if (!z && t.nurMitUhr) return;
      var d = t.tag;
      var eintrag = { art: 'termin', a: t.a, b: t.b, beginn: new Date(d.getFullYear(), d.getMonth(), d.getDate(), z ? z.h : 12, z ? z.min : 0), ende: null, mitUhrzeit: Boolean(z) };
      if (z) {
        z.vergeben = true; // „24.12. um 18 Uhr, 25.12.“: gehört nur zum ersten Tag
        eintrag.a = Math.min(t.a, z.a);
        eintrag.b = Math.max(t.b, z.b);
        if (z.bisH !== null) {
          eintrag.ende = new Date(d.getFullYear(), d.getMonth(), d.getDate(), z.bisH, z.bisMin);
          if (eintrag.ende <= eintrag.beginn) eintrag.ende.setDate(eintrag.ende.getDate() + 1);
        }
      }
      treffer.push(eintrag);
    });
    // Nummern beginnen mit + oder 0: Bestellnummern und Beträge bleiben Text.
    alle(s, '(?:\\+|0)[\\d \\t/().\\-\\u00a0]{5,24}\\d').forEach(function (m) {
      var a = m.index, b = a + m[0].length;
      var ziffern = m[0].replace(/\(0\)/, '').replace(/\D/g, '');
      if (ziffern.length < 7 || ziffern.length > 15 || !frei(s, a, b) || /[\d][.,]$/.test(s.slice(0, a)) || /^[.,]\d/.test(s.slice(b))) return;
      if (treffer.some(function (x) { return a < x.b && x.a < b; })) return;
      treffer.push({ art: 'telefon', a: a, b: b, nummer: (m[0].charAt(0) === '+' ? '+' : '') + ziffern });
    });
    return treffer.map(function (x) { x.text = String(text).slice(x.a, x.b); return x; }).sort(function (x, y) { return x.a - y.a; });
  }

  /** Ereignis aus einer Nachricht (ID-1312-22): nur mit Datum UND Uhrzeit. */
  function ereignisAus(text, bezug) {
    var t = erkennen(text, bezug).filter(function (x) { return x.art === 'termin' && x.mitUhrzeit; })[0];
    if (!t || ausText(text)) return null;
    var s = String(text);
    var name = zeile(s.slice(0, t.a) + ' ' + s.slice(t.b), GRENZEN.name)
      .replace(/^[\s,.;:–-]+/, '').replace(/[\s,;:–-]+(?:am|um|den|ab|gegen)?[\s,.;:–-]*$/i, '').trim();
    return { name: name, beginn: t.beginn, ende: t.ende, ort: '', info: '' };
  }

  return {
    GRENZEN: GRENZEN, ZUSAGEN: ZUSAGEN, DAUERN: DAUERN,
    abstimmungPruefen: abstimmungPruefen, abstimmungAlsText: abstimmungAlsText,
    ereignisPruefen: ereignisPruefen, ereignisAlsText: ereignisAlsText,
    STICKER: STICKER, FORMEN: FORMEN, stickerAlsText: stickerAlsText, stickerForm: stickerForm,
    GIF_HOST: GIF_HOST, gifAdresseGut: gifAdresseGut, gifAlsText: gifAlsText, gifAus: gifAus,
    ausText: ausText, vorschau: vorschau, werten: werten, tippen: tippen, zeitraum: zeitraum, tag: tag, uhr: uhr, alsIcs: alsIcs,
    anfrageZustand: anfrageZustand, anfrageSatz: anfrageSatz, dauerName: dauerName,
    istAnfrage: istAnfrage, anfrageVorschau: anfrageVorschau,
    erkennen: erkennen, ereignisAus: ereignisAus,
  };
});
