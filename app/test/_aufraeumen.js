#!/usr/bin/env node
/**
 * Hinter dem Pruefdurchgang aufraeumen: seine Mitteilungen wieder entfernen.
 *
 * WARUM ES DAS GIBT
 *
 * Jeder Lauf folgt, liked, kommentiert und tritt Communitys bei. Seit den
 * Mitteilungs-Ausloesern (Schema 44/49) entsteht dabei jedes Mal eine Zeile in
 * `notifications` — und die bleibt liegen. Am 21.09.2026 standen dort 80.533
 * Zeilen, 79.785 davon vom Pruefkonto. Henriks eigene Glocke zeigte 14.125
 * ungelesene Meldungen: unbenutzbar, obwohl kein einziger Fehler im Spiel war.
 * Die Tabelle belegte 19 MB, nach dem Aufraeumen 192 kB.
 *
 * `zuruecksetzen()` reicht dagegen nicht. Es raeumt nur das Konto auf, das
 * gerade zuruecksetzt — die Zeilen bei den *Empfaengern* bleiben stehen, und
 * genau das sind die vielen.
 *
 * WARUM UEBER DIE MANAGEMENT-API UND NICHT IN DER DATENBANK
 *
 * Eine Datenbankfunktion mit SECURITY DEFINER waere der naheliegende Weg,
 * bedeutet aber ein neues Objekt mit erhoehten Rechten, das Postgres per
 * EXECUTE erst einmal an PUBLIC gibt (siehe test/_rechte.js). Fuer reines
 * Aufraeumen nach einem Pruefdurchgang ist das zu viel Angriffsflaeche. Hier
 * passiert es darum von aussen, mit dem Token, den der Gesamtlauf ohnehin
 * braucht.
 *
 * WAS ES AUSDRUECKLICH NICHT ANFASST
 *
 * Nur `notifications`, und dort nur Zeilen mit dem Pruefkonto als Ausloeser
 * oder Empfaenger. Likes, Kommentare, Beitraege, Chats und alles an echten
 * Konten bleiben unberuehrt — ein Like muss am naechsten Morgen noch da sein.
 *
 * Start einzeln:  SUPABASE_TOKEN=… node test/_aufraeumen.js
 * Im Gesamtlauf:  automatisch am Ende von test/alles.js
 */

const fs = require('fs');
const path = require('path');
const { nurTestkonto } = require('./_nur_testkonten');

// Löscht Mitteilungen des Prüfkontos — gemeinsame Daten, nur mit eigener Belegung.
require('./_ki_belegung').pruefeBelegung('testbestand');

/** Zaehlt, wie viele Mitteilungen des Pruefkontos gerade herumliegen. */
async function zaehlen() {
  return frage('select count(*) as anzahl from notifications where actor_id in (select id from auth.users where email = $KONTO) or user_id in (select id from auth.users where email = $KONTO)');
}

/** Eine SQL-Abfrage ueber die Management-API stellen. */
async function frage(sql, { erwarteterFehler } = {}) {
  const { token, projekt, konto } = umgebung();
  if (!token || !projekt) return null;

  const antwort = await fetch(`${process.env.SUPABASE_API_BASIS || 'https://api.supabase.com'}/v1/projects/${projekt}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql.replaceAll('$KONTO', `'${konto.replace(/'/g, "''")}'`) }),
    signal: AbortSignal.timeout(30000),
  });
  if (!antwort.ok) {
    // Einzelne Negativproben erwarten eine konkrete SQL-Ausnahme. Bereinigung
    // und alle anderen Aufrufer behandeln HTTP-Fehler weiterhin als Abbruch.
    if (antwort.status === 400 && erwarteterFehler) {
      const fehler = await antwort.json();
      if (typeof fehler?.message === 'string' && erwarteterFehler.test(fehler.message)) return fehler;
    }
    throw new Error(`Management-API: HTTP ${antwort.status}`);
  }
  return antwort.json();
}

function umgebung() {
  const datei = path.join(__dirname, '..', '.env.local');
  const inhalt = fs.existsSync(datei) ? fs.readFileSync(datei, 'utf8') : '';
  const url =
    process.env.SUPABASE_URL || (inhalt.match(/^EXPO_PUBLIC_SUPABASE_URL=(.*)$/m) || [])[1] || '';
  return {
    token: process.env.SUPABASE_TOKEN,
    projekt: (url.match(/https:\/\/([a-z0-9]+)\.supabase\.co/) || [])[1] || process.env.SUPABASE_PROJEKT || '',
    konto: nurTestkonto(process.env.AM_TEST_MAIL || 'all.media.prueflauf@web.de'),
  };
}

async function aufraeumen() {
  const { token, projekt } = umgebung();
  if (!token || !projekt) {
    console.log(
      '\n  Nicht aufgeraeumt — ohne SUPABASE_TOKEN bleiben die Mitteilungen dieses\n' +
        '  Laufs stehen. Sie sammeln sich und fluten die Glocke echter Konten.'
    );
    return null;
  }

  try {
    // Beide Richtungen: ausgeloest *vom* Pruefkonto und empfangen *von* ihm.
    const ergebnis = await frage(`
      with weg as (
        delete from notifications
         where actor_id in (select id from auth.users where email = $KONTO)
            or user_id  in (select id from auth.users where email = $KONTO)
        returning 1
      )
      select count(*) as geloescht from weg`);

    const anzahl = Array.isArray(ergebnis) ? ergebnis[0]?.geloescht : null;
    if (anzahl === null || anzahl === undefined) {
      console.log(`\n  Aufraeumen fehlgeschlagen: ${JSON.stringify(ergebnis).slice(0, 200)}`);
      return null;
    }
    console.log(`\n  Aufgeraeumt: ${anzahl} Mitteilungen dieses Laufs entfernt.`);
    return Number(anzahl);
  } catch (fehler) {
    console.log(`\n  Aufraeumen fehlgeschlagen: ${fehler.message}`);
    return null;
  }
}

/**
 * E16-6 (Kasten 6.7, Schema 150): Beiträge privater Profile sieht nur, wer
 * angenommen folgt. Einige Beispielprofile (@bob, @elif, @greta) sind privat;
 * Läufe, die deren Beispielvideos brauchen, folgen ihnen nach dem Reset
 * angenommen (als Eigentümer — die Annahme kann sonst nur das Beispielprofil
 * geben). Nur Beispielprofile (11111111-a11e-…), nur das Prüfkonto selbst.
 * Der nächste Reset (zuruecksetzen) löscht das Folgen wieder.
 */
async function beispielprofilFolgen(handle) {
  const h = String(handle).replace(/'/g, "''");
  return frage(`insert into public.follows (follower_id, followee_id, angenommen)
    select (select id from auth.users where email = $KONTO), p.id, true
      from public.profiles p
     where p.handle = '${h}' and p.id::text like '11111111-a11e-%'
    on conflict (follower_id, followee_id) do update set angenommen = true`);
}

/**
 * Schema 199 merkt sich je Absender und Empfänger, dass die eine Anfrage verschickt ist, auch
 * wenn der Chat danach gelöscht wird. Läufe, die mehrere frische Chats zwischen denselben
 * Testkonten brauchen, räumen den Vermerk davor und danach weg.
 */
async function anfrageVergessen(...konten) {
  if (konten.length !== 2 || konten.some((k) => !/^[0-9a-f-]{36}$/i.test(k))) throw new Error('anfrageVergessen braucht zwei Kennungen');
  const in2 = `('${konten[0]}','${konten[1]}')`;
  await frage(`do $$ begin
    if not (public.ist_testkonto('${konten[0]}') and public.ist_testkonto('${konten[1]}')) then raise exception 'nur Testkonten'; end if;
    if to_regclass('intern.anfrage_verbraucht') is not null then
      delete from intern.anfrage_verbraucht where von in ${in2} and an in ${in2};
    end if; end $$`);
}

module.exports = { aufraeumen, zaehlen, frage, umgebung, beispielprofilFolgen, anfrageVergessen };

// Direkt aufgerufen: einmal aufraeumen und nachzaehlen, ob wirklich nichts
// mehr dasteht. Eine Erfolgsmeldung allein ist kein Nachweis.
if (require.main === module) {
  (async () => {
    const vorher = await zaehlen();
    console.log(`  Vorher liegen ${vorher?.[0]?.anzahl ?? '?'} Mitteilungen des Pruefkontos da.`);
    await aufraeumen();
    const nachher = await zaehlen();
    const rest = Number(nachher?.[0]?.anzahl ?? -1);
    console.log(`  Nachher: ${rest}`);
    console.log(rest === 0 ? '  OK   Nichts mehr uebrig.' : `  FEHL Es liegen noch ${rest} da.`);
    process.exit(rest === 0 ? 0 : 1);
  })();
}
