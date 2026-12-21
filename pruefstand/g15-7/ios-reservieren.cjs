/**
 * G15-7 iOS-Nachweis (eigenes Gerät „All-Media Claude G15-7“, Expo Go 58,
 * Metro 8097, LOKALE Supabase). Aus app/ starten:
 *   SERVER_PORT=3250 WEICHE_PORT=54397 scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/g15-7/ios-reservieren.cjs
 * Bilder: pruefstand/g15-7/ios/*.png
 */
const { execFileSync } = require('node:child_process');
const { createClient } = require('../../app/node_modules/@supabase/supabase-js');
const u = require('./ios-ui.cjs');
const anmelden = require('./ios-anmelden.cjs');
const { konten } = require('../../app/test/_kontenpool');
const T = require('../../app/test/_testpasswoerter');

const k = konten();
const st = Date.now().toString(36).slice(-5);
const W1 = `g157i${st}`;
const W2 = `g157j${st}`;
let n = 0;
const gesamt = 10;
const ok = (name) => { n++; console.log('PASS  ' + name); };

async function db(mail, pass) {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email: mail, password: pass });
  if (error) throw error;
  return c;
}
const rpc = async (c, f, a) => { const { data, error } = await c.rpc(f, a); if (error) throw error; return data; };
const alleFreigeben = async (c) => { const m = await rpc(c, 'meine_handle_reservierungen'); for (const r of m?.reservierungen || []) await rpc(c, 'handle_reservierung_freigeben', { erwartet: r.handle, reservierung: r.id }); };
// All Media Plus (Schema 174) für eigene Testkonten, nur lokale Supabase.
const lokal = (sql) => execFileSync('docker', ['exec', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qc', sql]);
const plus = (id, an) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw Error('Konto-ID');
  lokal(an ? `insert into public.plus_mitgliedschaften(user_id,quelle) values('${id}','prueflauf') on conflict (user_id) do update set gilt_bis=null`
           : `delete from public.plus_mitgliedschaften where user_id='${id}'`);
};

const { tippen, loeschen } = require('./ios-tippen.cjs');
async function einfuegen(wert) {
  // Nach „Fertig“ ist die Tastatur zu: erst ins Feld tippen.
  if (!u.elemente().some((e) => e.typ === 'Button' && e.text === 'delete')) await feld();
  // Lokale Bremse (30 handle_frei je Stunde) gilt für alle Läufe dieser Stunde: leeren.
  execFileSync('docker', ['exec', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-qc', "delete from public.anon_takt where art='handle_frei'"]);
  for (let versuch = 0; versuch < 3; versuch++) {
    await loeschen(30);
    await tippen(wert);
    // axe type verschluckt gelegentlich ein Zeichen: Feldinhalt nachlesen.
    const f = u.elemente().find((e) => e.typ === 'TextField' && e.text.includes('Benutzername eingeben'));
    if (f && f.text.endsWith('| ' + wert)) break;
    console.log('      Eingabe wiederholt: ' + (f ? f.text : '?'));
  }
  await u.warte(1800); // Entprellung + Antwort
}

async function benutzernameOeffnen() {
  // Reiter „Einstellungen“; Tippen wiederholen, bis die Überschrift da ist.
  for (let i = 0; i < 4; i++) {
    await u.tipp('Einstellungen', (e) => e.text.endsWith('Einstellungen') && e.f.y > 760);
    await u.warte(1200);
    if (u.elemente().some((e) => e.typ === 'Heading' && e.text === 'Einstellungen')) break;
  }
  try {
    await u.tipp('Profil bearbeiten', (e) => e.text.includes('Profil bearbeiten'), 6);
  } catch {
    await u.tipp('Konto', (e) => e.typ === 'Button' && e.text === 'Konto');
    await u.tipp('Profil bearbeiten', (e) => e.text.includes('Profil bearbeiten'));
  }
  await u.tipp('Benutzername bearbeiten', (e) => e.text.includes('Benutzername bearbeiten'));
  await u.finde('Wunschnamen reservieren', (e) => e.text.includes('Wunschnamen reservieren'), 30);
}

async function feld() {
  await u.tipp('Benutzername eingeben', (e) => e.text.includes('Benutzername eingeben') || (e.typ === 'TextField' && e.f.y < 200));
}

(async () => {
  const P = await db(k.pruef, T.PRUEFKONTO_PASS);
  const Tc = await db(k.partner, T.TESTKONTO_PASS);
  await alleFreigeben(P);
  await alleFreigeben(Tc);
  plus(k.pruefId, true);
  plus(k.partnerId, true);
  execFileSync('docker', ['exec', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-qc', "delete from public.anon_takt where art='handle_frei'"]);
  try {
    try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {}
    await u.warte(1500);
    await u.starten();
    await u.warte(8000);
    if (u.elemente().some((e) => e.text.includes('Wie möchtest du dich anmelden') || e.text === 'Anmelden')) await anmelden('pruef');
    await u.finde('Videos', (e) => e.text.includes('Videos'), 90);

    await benutzernameOeffnen();
    u.bild('01-ohne-reservierung');
    ok('iOS: Benutzername-Seite mit Block „Wunschnamen reservieren“');

    await feld();
    await einfuegen(W1);
    await u.finde('ist frei', (e) => e.text.includes(`@${W1} ist frei`), 20);
    await u.tipp('reservieren', (e) => e.text === `@${W1} reservieren`);
    await u.finde('reserviert bis', (e) => e.text.startsWith('Für dich reserviert bis'), 20);
    await u.finde('für dich reserviert (oben)', (e) => e.text === `@${W1} ist für dich reserviert`, 10);
    await u.finde('Kontingent Plus', (e) => e.text.includes('All Media Plus: 1 von 8'), 10);
    u.bild('02-reserviert');
    const m = await rpc(P, 'meine_handle_reservierung');
    if (m?.handle !== '@' + W1) throw Error('DB: ' + JSON.stringify(m));
    ok('iOS: freier Name reserviert, „Für dich reserviert bis …“, DB bestätigt');

    // App neu starten: Reservierung kommt aus der Datenbank wieder. Dabei Plus
    // entziehen: dann gilt „Preis folgt“ (Henrik 21.12.2026).
    plus(k.pruefId, false);
    u.xcrun('terminate', 'host.exp.Exponent');
    await u.warte(1500);
    await u.starten();
    await u.finde('Videos', (e) => e.text.includes('Videos'), 90);
    await benutzernameOeffnen();
    await u.finde('Name', (e) => e.text === '@' + W1, 20);
    await u.finde('reserviert bis', (e) => e.text.startsWith('Für dich reserviert bis'), 20);
    u.bild('03-nach-neustart');
    ok('iOS: nach App-Neustart weiter sichtbar');
    await u.finde('Preis folgt (Text)', (e) => e.text.includes('Preis steht noch nicht fest') && e.text.includes('8 Reservierungen'), 10);
    // Tastatur verdeckt den unteren Teil: Inhalt hochschieben.
    u.scroll(200, 470, 200, 140);
    await u.warte(800);
    await u.finde('Knopf Preis folgt', (e) => e.text === 'Reservieren – Preis folgt', 10);
    u.bild('03a-ohne-plus-preis-folgt');
    ok('iOS: ohne Plus „Preis folgt“, Reservieren aus');
    plus(k.pruefId, true);

    await u.tipp('freigeben', (e) => e.text === `@${W1} freigeben`);
    await u.finde('freigegeben', (e) => e.text === `@${W1} freigegeben`, 20);
    await u.finde('Kontingent Plus 0', (e) => e.text.includes('All Media Plus: 0 von 8'), 20);
    u.bild('04-freigegeben');
    if ((await rpc(P, 'meine_handle_reservierungen')).reservierungen.length !== 0) throw Error('nicht freigegeben');
    ok('iOS: Freigeben → in der DB weg');

    // Zweitkonto reserviert W2 → P sieht „reserviert“ und kann nicht speichern.
    if (!(await rpc(Tc, 'handle_reservieren', { eingabe: W2 })).ok) throw Error('T reserviert nicht');
    await feld();
    await einfuegen(W2);
    await u.finde('reserviert', (e) => e.text === 'Dieser Benutzername ist reserviert.', 20);
    await u.finde('Knopf aus', (e) => e.text.includes('Oben einen freien Namen eingeben'), 10);
    u.bild('05-fremd-reserviert');
    ok('iOS: fremd reservierter Name → „reserviert“, Reservieren aus');

    // Der schwebende Expo-Go-Zahnradknopf liegt über „Fertig“ (Bild 05): erst wegziehen,
    // sonst öffnet der Tipp das Entwicklermenü und die Prüfung ist grün aus falschem Grund.
    const { f: fertig } = await u.finde('Fertig', (e) => e.text === 'Fertig' && e.typ !== 'StaticText');
    const fx = Math.round(fertig.x + fertig.width / 2), fy = Math.round(fertig.y + fertig.height / 2);
    u.axe('swipe', '--start-x', String(fx), '--start-y', String(fy), '--end-x', '40', '--end-y', '620', '--duration', '1.2');
    await u.warte(1200);
    if (u.elemente().some((e) => /SDK version|Go home/.test(e.text || ''))) throw Error('Entwicklermenü offen statt Zahnrad verschoben');
    await u.tipp('Fertig', (e) => e.text === 'Fertig' && e.typ !== 'StaticText');
    await u.warte(1500);
    if (u.elemente().some((e) => /SDK version|Go home/.test(e.text || ''))) throw Error('Tipp auf „Fertig“ traf das Entwicklermenü');
    // Abgelehnt heißt: Seite bleibt offen und nennt den Grund.
    await u.finde('Meldung nach Fertig', (e) => (e.text || '').includes('reserviert'), 10);
    await u.finde('Seite offen', (e) => e.text === 'Wunschnamen reservieren', 5);
    const { data: h1 } = await P.from('profiles').select('handle').eq('id', k.pruefId).single();
    if (h1.handle !== k.pruefHandle) throw Error('Handle geändert: ' + h1.handle);
    u.bild('06-fertig-abgelehnt');
    ok('iOS: Fertig mit fremd reserviertem Namen → abgelehnt, Name bleibt');

    // Nach Freigabe durch T: P reserviert und übernimmt.
    await rpc(Tc, 'handle_reservierung_freigeben', { erwartet: W2, reservierung: (await rpc(Tc, 'meine_handle_reservierung'))?.id ?? null });
    await einfuegen(W2 + 'x');
    await einfuegen(W2);
    await u.finde('ist frei', (e) => e.text.includes(`@${W2} ist frei`), 20);
    ok('iOS: nach Freigabe des anderen Kontos frei');
    await u.tipp('reservieren', (e) => e.text === `@${W2} reservieren`);
    await u.finde('reserviert bis', (e) => e.text.startsWith('Für dich reserviert bis'), 20);
    await u.tipp('übernehmen', (e) => e.text.includes('jetzt übernehmen'));
    await u.finde('Profil bearbeiten', (e) => e.typ === 'Heading' && e.text === 'Profil bearbeiten', 30);
    await u.warte(2500); // Zeilenwert liegt in der Bedienhilfe nur im Knopf; Nachweis per Bild + DB
    u.bild('07-uebernommen');
    const { data: h2 } = await P.from('profiles').select('handle').eq('id', k.pruefId).single();
    if (h2.handle !== '@' + W2) throw Error('Übernahme: ' + h2.handle);
    if ((await rpc(P, 'meine_handle_reservierungen')).reservierungen.length !== 0) throw Error('Reservierung blieb');
    ok('iOS: Jetzt übernehmen → Benutzername gewechselt, Reservierung beendet');
    const r = await rpc(P, 'handle_aendern', { eingabe: k.pruefHandle });
    if (!r.ok) throw Error('Zurücksetzen');
    ok('Aufräumen: Benutzername zurück');
  } finally {
    await alleFreigeben(P).catch(() => {});
    await alleFreigeben(Tc).catch(() => {});
    try { plus(k.pruefId, false); plus(k.partnerId, false); } catch (e) { console.error('Plus aufräumen', e.message); }
    const { data } = await P.from('profiles').select('handle').eq('id', k.pruefId).single();
    if (data?.handle !== k.pruefHandle) await rpc(P, 'handle_aendern', { eingabe: k.pruefHandle }).catch(() => {});
    console.log(`\n${n}/${gesamt} iOS-Prüfungen bestanden`);
  }
})().catch((e) => { console.error('FEHL ', e.message.slice(0, 3000)); process.exitCode = 1; });
