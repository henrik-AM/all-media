/**
 * Chat exportieren: der lesbare Text und das ZIP drumherum
 * (Messenger-Feedback Dezember 2026, Kasten 5.7 bis 5.10).
 *
 * Reine Rechnung ohne Netz und ohne Bildschirm. Geladen, entschlüsselt und
 * geschrieben wird in app/lib/chatexport.ts, nur auf dem Gerät.
 *
 * ZIP ohne Kompression (Methode 0): Fotos und PDF sind schon komprimiert, und
 * ein Eintrag lässt sich so schreiben, ohne die ganze Datei im Speicher zu halten.
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./chatkarten'), require('./chateinstellungen'), require('./anruf'), require('./story'), require('./teilen-links'));
  } else {
    global.ChatExport = factory(global.ChatKarten, global.ChatEinstellungen, global.Anruf, global.StoryRegeln || global.Story, global.TeilenLinks);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Karten, Einstellungen, Anruf, Story, Links) {
  'use strict';

  var NICHT_LESBAR = 'Auf diesem Gerät nicht lesbar';
  var MEDIENWORT = { image: 'Foto', video: 'Video', audio: 'Sprachnachricht', file: 'Datei', gif: 'GIF', sticker: 'Sticker' };

  function zwei(n) { return (n < 10 ? '0' : '') + n; }
  function stempel(iso) {
    var d = new Date(iso);
    return zwei(d.getDate()) + '.' + zwei(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + zwei(d.getHours()) + ':' + zwei(d.getMinutes());
  }
  function mehr(n, eins, viele) { return n + ' ' + (n === 1 ? eins : viele); }

  /** Was in die Datei darf. Selbstlöschende bleiben draußen, sonst überlebten sie dort ihre Frist. */
  function auswahl(nachrichten) {
    var liste = (nachrichten || []).filter(function (m) { return m.zeitpunkt && !m.lokal && !m.zurueckgenommen; });
    var bleibt = liste.filter(function (m) { return !m.selbstloeschungAm; });
    return { liste: bleibt, selbstloeschend: liste.length - bleibt.length };
  }

  function unlesbar(m) { return Boolean(m.kuvertFehlt) || m.text === NICHT_LESBAR; }

  /** Ein GIF aus der Suche: Die Nachricht enthält nur seine Adresse, nicht die Datei. */
  function suchGif(m) { return m.mediaUrl || m.media ? null : Karten.gifAus(m.text); }

  function karte(m, stand) {
    var k = Karten.ausText(m.text);
    if (!k) return null;
    var je = function (n) {
      return ((stand && stand.stimmen && stand.stimmen[m.id]) || []).filter(function (s) { return s.auswahl.indexOf(n) !== -1; }).length;
    };
    if (k.art === 'abstimmung') {
      return ['Abstimmung: ' + k.frage].concat(k.antworten.map(function (a, n) { return '- ' + a + ' (' + mehr(je(n), 'Stimme', 'Stimmen') + ')'; })).join('\n');
    }
    return [(k.abgesagt ? 'Abgesagtes Ereignis: ' : 'Ereignis: ') + k.name, Karten.zeitraum(k), k.ort && 'Ort: ' + k.ort, k.info,
      Karten.ZUSAGEN.map(function (z, n) { return z + ': ' + je(n); }).join(', ')].filter(Boolean).join('\n');
  }

  /** Der Inhalt einer Nachricht. `datei`: Name im ZIP, 'fehlt' oder nichts (ohne Medien). */
  function inhalt(m, o) {
    var eigen = m.senderId === 'me', name = o.name(m.senderId);
    if (unlesbar(m)) return '[' + NICHT_LESBAR + ']';
    if (m.anruf) return '[' + Anruf.text(m.anruf, { eigen: eigen, gruppe: o.gruppe, name: name }) + ']';
    if (Einstellungen.istDatenschutzHinweis(m)) return '[' + Einstellungen.datenschutzSatz(m, eigen, name) + ']';
    if (Karten.istAnfrage(m)) {
      var a = Karten.anfrageSatz(o.stand && o.stand.anfragen && o.stand.anfragen[m.id], eigen, name);
      return '[' + [a.kopf, a.stand].filter(Boolean).join(' · ') + ']';
    }
    if (Story.istStoryHinweis(m)) return '[' + Story.storyHinweisSatz(m, eigen, eigen ? o.gegenueber : name) + ']';
    if (m.geteilt) {
      if (m.geteilt.weg) return '[Geteilter Beitrag, nicht mehr verfügbar]';
      return '[Geteilter Beitrag] ' + [m.geteilt.autor, m.geteilt.titel || m.geteilt.beschreibung].filter(Boolean).join(': ') +
        (m.geteilt.id ? '\n' + Links.beitragLink(m.geteilt.id) : '');
    }
    if (m.kontakt) return '[Kontakt] ' + m.kontakt.name + ' ' + m.kontakt.handle;
    if (m.standort) return '[Standort] ' + [m.standort.name, m.standort.adresse, m.standort.koordinaten].filter(Boolean).join(', ');
    var gif = Karten.gifAus(m.text);
    if (gif) {
      var g = o.dateien && o.dateien[m.id];
      return '[GIF] ' + gif.titel + (g === 'fehlt' ? ' (ließ sich nicht laden)' : g ? ' ' + g : '') + '\n' + gif.url;
    }
    if (m.media) {
      var wort = MEDIENWORT[m.media] || 'Datei', d = o.dateien && o.dateien[m.id];
      var kopf = '[' + wort + (m.datei && m.datei.name ? ': ' + m.datei.name : '') + ']';
      if (!m.mediaUrl) kopf += ' (wurde damals nicht übertragen)';
      else if (d === 'fehlt') kopf += ' (nicht mehr vorhanden)';
      else if (d) kopf += ' ' + d;
      var text = m.media === 'sticker' || (m.datei && m.text === m.datei.name) ? '' : m.text;
      return kopf + (text ? '\n' + text : '');
    }
    return karte(m, o.stand) || m.text || '[Leere Nachricht]';
  }

  /**
   * Die Textdatei. Fortsetzungszeilen sind eingerückt: Sonst sähe eine
   * Nachricht mit Zeilenumbruch aus wie eine zweite von jemand anderem.
   *
   * o: { chatname, gruppe, gegenueber, name(id), stand, dateien, hinweise[], jetzt }
   */
  function text(liste, o) {
    var nach = {};
    liste.forEach(function (m) { nach[m.id] = m; });
    var kopf = ['Chat ' + (o.gruppe ? 'in der Gruppe „' + o.chatname + '“' : 'mit ' + o.chatname),
      'Exportiert am ' + stempel(o.jetzt || new Date().toISOString()) + ' aus All Media', mehr(liste.length, 'Nachricht', 'Nachrichten')]
      .concat(o.hinweise || []);
    var zeilen = liste.map(function (m) {
      var hinweis = m.anruf || m.hinweis;
      var vor = [];
      // Ein Zitat steht nur da, wenn seine Nachricht selbst in der Datei ist: Zurückgenommenes käme sonst so wieder.
      var bezug = m.antwortAuf || m.zitat, quelle = bezug && nach[bezug.id];
      if (quelle) {
        var kurz = inhalt(quelle, o).replace(/\s+/g, ' ');
        var zeichen = Array.from(kurz);
        vor.push('[Antwort auf ' + o.name(quelle.senderId) + ': „' + (zeichen.length > 80 ? zeichen.slice(0, 80).join('') + '…' : kurz) + '“]');
      } else if (bezug) vor.push('[Antwort auf eine Nachricht, die nicht enthalten ist]');
      if (m.weitergeleitetVon) vor.push('[Weitergeleitet]');
      if (m.story && !m.hinweis) vor.push('[Zu einer Story]');
      var nachsatz = (m.bearbeitet && !hinweis ? ' (bearbeitet)' : '') + (m.nichtPruefbar ? ' (Absender nicht prüfbar)' : '');
      var ganz = vor.concat(inhalt(m, o) + nachsatz).join('\n').replace(/\r\n?|[\u2028\u2029\u0085\u000b\u000c]/g, '\n').replace(/\n/g, '\n    ');
      return '[' + stempel(m.zeitpunkt) + '] ' + o.name(m.senderId).replace(/\s+/g, ' ') + ': ' + ganz;
    });
    // BOM: Ohne sie zeigen Windows und die iPhone-Vorschau Umlaute falsch.
    return '\ufeff' + kopf.join('\n') + '\n\n' + zeilen.join('\n') + '\n';
  }

  /** Sätze für die Datei und die Übersicht vor dem Sichern. */
  function hinweise(z) {
    return [
      z.selbstloeschend && mehr(z.selbstloeschend, 'selbstlöschende Nachricht ist', 'selbstlöschende Nachrichten sind') + ' nicht enthalten.',
      z.unlesbar && mehr(z.unlesbar, 'Nachricht ist', 'Nachrichten sind') + ' auf diesem Gerät nicht lesbar.',
      z.fehlend && mehr(z.fehlend, 'Datei ist', 'Dateien sind') + ' nicht enthalten, weil sie nicht mehr abrufbar ' + (z.fehlend === 1 ? 'ist.' : 'sind.'),
      z.ohneMedien && mehr(z.ohneMedien, 'Datei ist', 'Dateien sind') + ' nicht enthalten, weil ohne Medien exportiert wurde.',
    ].filter(Boolean);
  }

  /** Die Endung nach dem Inhalt, nicht nach dem Namen des Absenders. */
  function endung(b, sonst) {
    var ist = function (ab, z) { return z.every(function (x, i) { return b[ab + i] === x; }); };
    if (ist(0, [0xff, 0xd8, 0xff])) return 'jpg';
    if (ist(0, [0x89, 0x50, 0x4e, 0x47])) return 'png';
    if (ist(0, [0x47, 0x49, 0x46, 0x38])) return 'gif';
    if (ist(0, [0x52, 0x49, 0x46, 0x46]) && ist(8, [0x57, 0x45, 0x42, 0x50])) return 'webp';
    if (ist(4, [0x66, 0x74, 0x79, 0x70])) return sonst === 'audio' ? 'm4a' : 'mp4';
    return sonst === 'audio' ? 'm4a' : sonst === 'video' ? 'mp4' : 'bin';
  }

  function dateiname(chatname, sauber, jetzt) {
    var d = new Date(jetzt || Date.now());
    return sauber('All Media Chat ' + chatname).slice(0, 70).trim() + ' ' + d.getFullYear() + '-' + zwei(d.getMonth() + 1) + '-' + zwei(d.getDate()) + '.zip';
  }

  /* ---------------------------------------------------------------- ZIP */

  var TABELLE = null;
  function crc32(b) {
    if (!TABELLE) {
      TABELLE = new Int32Array(256);
      for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABELLE[n] = c; }
    }
    var r = -1;
    for (var i = 0; i < b.length; i++) r = TABELLE[(r ^ b[i]) & 255] ^ (r >>> 8);
    return (r ^ -1) >>> 0;
  }

  /** UTF-8 stückweise: encodeURIComponent auf einem ganzen Verlauf braucht das Dreifache an Speicher. */
  function utf8(s) {
    var laenge = 0, i, p;
    for (i = 0; i < s.length; i++) { p = s.codePointAt(i); if (p > 0xffff) i++; laenge += p < 0x80 ? 1 : p < 0x800 ? 2 : p < 0x10000 ? 3 : 4; }
    var b = new Uint8Array(laenge), o = 0;
    for (i = 0; i < s.length; i++) {
      p = s.codePointAt(i);
      if (p > 0xffff) i++;
      if (p >= 0xd800 && p <= 0xdfff) p = 0xfffd; // halbes Zeichen
      if (p < 0x80) b[o++] = p;
      else if (p < 0x800) { b[o++] = 0xc0 | (p >> 6); b[o++] = 0x80 | (p & 63); }
      else if (p < 0x10000) { b[o++] = 0xe0 | (p >> 12); b[o++] = 0x80 | ((p >> 6) & 63); b[o++] = 0x80 | (p & 63); }
      else { b[o++] = 0xf0 | (p >> 18); b[o++] = 0x80 | ((p >> 12) & 63); b[o++] = 0x80 | ((p >> 6) & 63); b[o++] = 0x80 | (p & 63); }
    }
    return b;
  }

  function felder(liste) {
    var n = liste.reduce(function (s, f) { return s + f[0]; }, 0), b = new Uint8Array(n), o = 0;
    liste.forEach(function (f) { for (var i = 0; i < f[0]; i++) b[o++] = Math.floor(f[1] / Math.pow(256, i)) & 255; });
    return b;
  }

  var ZU_GROSS = 'Der Export wird zu groß. Exportiere den Chat ohne Medien.';
  var GRENZE = 2 * 1024 * 1024 * 1024 - 1;

  /** Schreibt Einträge nacheinander über `schreiben(Uint8Array)`. */
  function zip(schreiben) {
    var stelle = 0, eintraege = [];
    function raus(b) { stelle += b.length; return schreiben(b); }
    return {
      groesse: function () { return stelle; },
      datei: async function (name, bytes, zeit) {
        if (stelle + bytes.length > GRENZE || eintraege.length >= 65000) throw Object.assign(new Error(ZU_GROSS), { eigener: true });
        var n = utf8(name), d = new Date(zeit);
        var jahr = Math.min(Math.max(d.getFullYear(), 1980), 2107);
        // Bit 11: Der Name ist UTF-8.
        var kern = [[2, 0x0800], [2, 0], [2, (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)],
          [2, ((jahr - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, n.length], [2, 0]];
        eintraege.push({ kern: kern, name: n, stelle: stelle });
        await raus(felder([[4, 0x04034b50], [2, 20]].concat(kern)));
        await raus(n);
        await raus(bytes);
      },
      ende: async function () {
        var ab = stelle;
        for (var i = 0; i < eintraege.length; i++) {
          var e = eintraege[i];
          await raus(felder([[4, 0x02014b50], [2, 20], [2, 20]].concat(e.kern, [[2, 0], [2, 0], [2, 0], [4, 0], [4, e.stelle]])));
          await raus(e.name);
        }
        await raus(felder([[4, 0x06054b50], [2, 0], [2, 0], [2, eintraege.length], [2, eintraege.length], [4, stelle - ab], [4, ab], [2, 0]]));
      },
    };
  }

  return { NICHT_LESBAR: NICHT_LESBAR, ZU_GROSS: ZU_GROSS, auswahl: auswahl, unlesbar: unlesbar, suchGif: suchGif, inhalt: inhalt, text: text, hinweise: hinweise,
    endung: endung, dateiname: dateiname, crc32: crc32, utf8: utf8, zip: zip };
});
