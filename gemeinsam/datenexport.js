(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Datenexport = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const UMFANG = 'Du erhältst Konto, Profil, Einstellungen, Aktivitäten und eigene Inhalte als lesbares HTML oder als JSON für Programme.';
  const GRENZEN = 'Nachrichten anderer Personen, gelöschte Inhalte und Sicherheitsgeheimnisse fehlen. Verschlüsselte Inhalte bleiben verschlüsselt. Der Export lässt sich nicht als Chat-Sicherung wiederherstellen.';
  const MEDIEN = 'In der Übersicht und der HTML-Datei kannst du verfügbare Medien über befristete Links öffnen. JSON enthält die gespeicherten Adressen.';
  const VERTRAULICH = 'Die Dateien und Medienlinks können private Daten enthalten. Bewahre sie sicher auf.';

  const TITEL = {
    kontaktbilder: 'Eigene Bilder zu Kontakten',
    geplante_nachrichten: 'Geplante Nachrichten',
    geplante_kanalnachrichten: 'Geplante Nachrichten in Unterthemen',
    konto: 'Konto', profil: 'Profil', einstellungen: 'Einstellungen', eigene_nachrichten: 'Eigene Chatnachrichten',
    community_nachrichten: 'Community-Nachrichten', beitraege: 'Beiträge', storys: 'Storys', live_abstimmungen: 'Eigene Live-Abstimmungen', live_abstimmungen_stimmen: 'Stimmen in Live-Abstimmungen', push_to_talk: 'Push-to-Talk',
    geraeteschluessel: 'Öffentliche Geräteschlüssel', alter_und_eltern: 'Alter und Erziehungsberechtigte',
    telefonbuch_abgleich_anzahl: 'Anzahl der Telefonbuchabgleiche', entscheidungen_ueber_mich: 'Entscheidungen über mich',
    erstellt_am: 'Erstellt am', bildschirmzeit_freigaben: 'Bildschirmzeit-Freigaben', einwilligungen: 'Einwilligungen',
    text: 'Text', created_at: 'Erstellt am', title: 'Titel', description: 'Beschreibung', email: 'E-Mail',
    angelegt: 'Konto angelegt', letzte_anmeldung: 'Letzte Anmeldung', name: 'Name', username: 'Benutzername',
    display_name: 'Anzeigename', bio: 'Profilinfo', media_url: 'Medium', avatar_url: 'Profilbild',
    thumbnail_url: 'Vorschaubild', standort_auf_der_karte: 'Standort auf der Friend-Map', medien: 'Medien', url: 'Adresse'
  };
  const SORTIERUNG = ['konto', 'profil', 'einstellungen', 'eigene_nachrichten', 'community_nachrichten', 'beitraege', 'storys'];
  const MEDIENFELDER = new Set(['media_url', 'avatar_url', 'thumbnail_url', 'bild_url', 'audio_url', 'video_url', 'datei_url']);
  const MEDIENABSCHNITTE = new Set(['profil', 'beitraege', 'storys', 'eigene_nachrichten', 'community_nachrichten',
    'push_to_talk', 'communitys_erstellt', 'insights_gesendet', 'stream_kommentare', 'sticker', 'kontaktbilder']);

  function titel(schluessel) {
    return Object.hasOwn(TITEL, schluessel) ? TITEL[schluessel] :
      schluessel.charAt(0).toUpperCase() + schluessel.slice(1).replace(/_/g, ' ');
  }

  function groesse(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return 'Der Speicherbedarf lässt sich gerade nicht schätzen.';
    const gerundet = (wert) => Math.round(wert * 10) / 10;
    const formatiert = (wert) => String(gerundet(wert)).replace('.', ',');
    const betrag = bytes >= 1024 ** 2 ? formatiert(bytes / 1024 ** 2) + ' MB' : Math.ceil(bytes / 1024) + ' KB';
    return 'Geschätzte JSON-Größe: ca. ' + betrag + '. Die HTML-Datei benötigt je nach Inhalt mehr Platz.';
  }

  async function schaetzen(abruf, abbruch) {
    const anfrage = new AbortController();
    const stoppen = () => anfrage.abort();
    abbruch?.addEventListener('abort', stoppen, { once: true });
    let timer;
    try {
      if (abbruch?.aborted) return null;
      const frist = new Promise((resolve) => {
        timer = setTimeout(() => {
          resolve(null);
          stoppen();
        }, 5000);
      });
      return await Promise.race([abruf(anfrage.signal), frist]);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      abbruch?.removeEventListener('abort', stoppen);
    }
  }

  function abschnitte(daten) {
    if (!daten || !daten.konto || typeof daten.konto !== 'object') throw new Error('Ungültiger Export');
    const rest = Object.keys(daten).filter((key) => key !== 'hinweis' && key !== 'erstellt_am' && !SORTIERUNG.includes(key));
    return [...SORTIERUNG, ...rest]
      .filter((key) => Object.hasOwn(daten, key))
      .map((key) => {
        const wert = daten[key];
        const zeilen = Array.isArray(wert) ? wert : wert == null ? [] : [wert];
        return { key, titel: titel(key), zeilen };
      });
  }

  function felder(zeile, medien) {
    if (zeile == null || typeof zeile !== 'object') return [{ name: 'Wert', text: String(zeile) }];
    const intern = new Set(zeile.chiffre ? ['chiffre', 'krypto', 'krypto_nonce', 'absender_schluessel'] : []);
    const ausgabe = Object.entries(zeile).filter(([key, wert]) => !intern.has(key) && wert != null && wert !== '').map(([key, wert]) => {
      const url = typeof wert === 'string' ? medienUrl(medien, wert) : null;
      const text = url ? 'Medium öffnen' : typeof wert === 'object' ? JSON.stringify(wert, null, 2) :
        typeof wert === 'boolean' ? (wert ? 'Ja' : 'Nein') : String(wert);
      return { name: titel(key), text, url };
    });
    if (zeile.chiffre) ausgabe.unshift({ name: 'Nachricht', text: 'Verschlüsselt. Die Chiffre steht in der JSON-Datei.', url: null });
    if (Array.isArray(zeile.medien)) {
      for (const medium of zeile.medien) {
        const url = medienUrl(medien, medium?.url);
        if (url) ausgabe.push({ name: 'Anhang', text: 'Medium öffnen', url });
      }
    }
    return ausgabe;
  }

  function nutzbareUrl(url) {
    return typeof url === 'string' && /^(https:\/\/|http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/)/i.test(url);
  }

  function medienUrl(medien, adresse) {
    const url = Object.hasOwn(medien, adresse) ? medien[adresse] : null;
    return nutzbareUrl(url) ? url : null;
  }

  function medienAdressen(daten) {
    const adressen = new Set();
    for (const { key, zeilen } of abschnitte(daten)) {
      if (!MEDIENABSCHNITTE.has(key)) continue;
      for (const zeile of zeilen) {
        for (const [feld, wert] of Object.entries(zeile || {})) {
          if (MEDIENFELDER.has(feld) && typeof wert === 'string') adressen.add(wert);
          if (feld === 'medien' && Array.isArray(wert)) {
            for (const medium of wert) if (typeof medium?.url === 'string') adressen.add(medium.url);
          }
        }
      }
    }
    return [...adressen];
  }

  function medienLinks(adressen, signiert) {
    return Object.fromEntries(adressen.flatMap((original, i) => {
      const url = signiert[i];
      return url !== original && nutzbareUrl(url) ? [[original, url]] : [];
    }));
  }

  function esc(wert) {
    return String(wert).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function zeilenHtml(zeilen, medien) {
    return zeilen.map((zeile) => '<dl>' + felder(zeile, medien)
      .map(({ name, text, url }) => '<dt>' + esc(name) + '</dt><dd>' +
        (url ? '<a rel="noreferrer" target="_blank" href="' + esc(url) + '">' + esc(text) + '</a>' : esc(text)) +
        '</dd>').join('') + '</dl>').join('');
  }

  function html(daten, medien) {
    const abschnitteMitInhalt = abschnitte(daten).filter(({ zeilen }) => zeilen.length > 0);
    return '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">' +
      '<title>Meine All-Media-Daten</title><style>:root{color-scheme:light dark}body{font:1rem/1.5 system-ui,sans-serif;max-width:52rem;margin:auto;padding:1.25rem;overflow-wrap:anywhere}dl{border:1px solid GrayText;border-radius:.6rem;padding:1rem}dt{font-weight:600}dd{margin:0 0 .45rem;white-space:pre-wrap}section{margin-top:2rem}</style></head>' +
      '<body><main><h1>Meine All-Media-Daten</h1><p>Erstellt am ' + esc(daten.erstellt_am || '–') + '</p><p>' + esc(GRENZEN) +
      '</p><p>' + esc(MEDIEN) + '</p><p>' + esc(VERTRAULICH) + '</p><nav aria-label="Inhaltsverzeichnis"><h2>Inhaltsverzeichnis</h2><ul>' +
      abschnitteMitInhalt.map(({ titel, zeilen }, i) => '<li><a href="#abschnitt-' + i + '">' + esc(titel) + ' (' + zeilen.length + ')</a></li>').join('') +
      '</ul></nav>' + abschnitteMitInhalt.map(({ titel, zeilen }, i) => '<section id="abschnitt-' + i + '"><h2>' + esc(titel) + '</h2>' +
        zeilenHtml(zeilen, medien) + '</section>').join('') + '</main></body></html>';
  }

  function dateiname(format) {
    return 'all-media-daten-' + new Date().toISOString().slice(0, 10) + '.' + format;
  }

  return { UMFANG, GRENZEN, MEDIEN, VERTRAULICH, groesse, schaetzen, abschnitte, felder, medienAdressen, medienLinks, zeilenHtml, html, dateiname };
});
