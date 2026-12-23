#!/usr/bin/env node
/**
 * gemeinsam/konto-loeschen.js ohne Netz prüfen (Auftrag Recht/Sicherheit
 * 21.10., Kasten RS 2). Vorlage _bildschirmzeit_einheit.js.
 *
 * Die wichtigsten Fälle: Scheitert der Trockenlauf, darf nichts gelöscht
 * werden. Bricht die Verbindung beim Löschen selbst ab, darf der Text nicht
 * behaupten, es sei nichts passiert. Mit Zwei-Faktor wird VOR der neuen
 * Anmeldung nach dem Code gefragt (Schema 141). Die Dateien löscht seit
 * Schema 177 der Server, nicht mehr dieser Ablauf.
 *
 * Start: node test/_konto_loeschen_einheit.js
 */
const fs = require('fs');
const path = require('path');
const K = require('../../gemeinsam/konto-loeschen');

let fehler = 0;
let anzahl = 0;
const pruefe = (name, wahr, zusatz = '') => {
  anzahl++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};

/** Ein Satz Schritte, der mitschreibt, was passiert ist. */
function attrappe(ueber = {}) {
  const log = [];
  const s = {
    log,
    passwortPruefen: async (p) => { log.push('passwort'); return p === 'richtig'; },
    probe: async () => { log.push('probe'); return { data: { ok: true }, error: null }; },
    loeschen: async (w) => { log.push(`loeschen:${w}`); return { data: { ok: true }, error: null }; },
    aufraeumen: async () => { log.push('aufraeumen'); },
    abmelden: async () => { log.push('abmelden'); },
  };
  return Object.assign(s, ueber);
}

(async () => {
  console.log('\n1. Normaler Weg');
  let s = attrappe();
  let r = await K.ablauf('richtig', s);
  pruefe('ok', r.ok === true, JSON.stringify(r));
  pruefe('Reihenfolge: Passwort, Trockenlauf, Löschen, Server anstoßen, abmelden',
    s.log.join() === 'passwort,probe,loeschen:LOESCHEN,aufraeumen,abmelden', s.log.join());
  s = attrappe({ aufraeumen: async () => { throw new Error('Server schläft'); } });
  pruefe('Server nicht erreichbar → trotzdem ok und abgemeldet', (await K.ablauf('richtig', s)).ok === true && s.log.includes('abmelden'), s.log.join());
  s = attrappe({ aufraeumen: () => new Promise(() => {}) });
  pruefe('Server antwortet nie → der Ablauf wartet nicht', (await K.ablauf('richtig', s)).ok === true);
  s = attrappe({ aufraeumen: undefined });
  pruefe('ohne aufraeumen (ältere Oberfläche) → ok', (await K.ablauf('richtig', s)).ok === true);

  console.log('\n1b. Trockenlauf (Codex-Fund F1)');
  s = attrappe({ probe: async () => ({ data: { ok: false, grund: 'datenbank' }, error: null }) });
  r = await K.ablauf('richtig', s);
  pruefe('Datenbankteil scheitert → kein Konto gelöscht', r.grund === 'datenbank' && !s.log.some((x) => x.startsWith('loeschen')), s.log.join());
  pruefe('„datenbank" sagt: nichts gelöscht', /nichts gelöscht/.test(r.text), r.text);
  s = attrappe({ probe: async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.konto_loeschen_probe' } }) });
  pruefe('Trockenlauf fehlt → „noch_nicht"', (await K.ablauf('richtig', s)).grund === 'noch_nicht');
  s = attrappe({ probe: async () => ({ data: null, error: { message: 'Failed to fetch' } }) });
  pruefe('Trockenlauf ohne Netz → „netz", nichts gelöscht', (await K.ablauf('richtig', s)).grund === 'netz' && !s.log.some((x) => x.startsWith('loeschen')));

  console.log('\n2. Abbrüche, bei denen nichts gelöscht wird');
  s = attrappe();
  r = await K.ablauf('falsch', s);
  pruefe('falsches Passwort → nichts', r.grund === 'passwort' && s.log.join() === 'passwort', s.log.join());
  r = await K.ablauf('', attrappe());
  pruefe('leeres Passwort → nichts', r.grund === 'passwort');

  s = attrappe({ probe: async () => ({ data: null, error: { code: '42883' } }) });
  r = await K.ablauf('richtig', s);
  pruefe('42883 gilt auch als fehlend', r.grund === 'noch_nicht' && !s.log.some((x) => x.startsWith('loeschen')), s.log.join());
  pruefe('„noch_nicht" nennt den Ausweg', /Problem melden/.test(r.text), r.text);
  s = attrappe({ probe: async () => ({ data: null, error: { code: 'PT403', message: 'zwei_faktor_noetig' } }) });
  pruefe('Datenbank verlangt den zweiten Faktor → „zwei_faktor"', (await K.ablauf('richtig', s)).grund === 'zwei_faktor');

  console.log('\n3. Antworten der Datenbank');
  for (const grund of ['testkonto', 'medien', 'bestaetigung', 'nicht_angemeldet']) {
    s = attrappe({ loeschen: async () => ({ data: { ok: false, grund }, error: null }) });
    r = await K.ablauf('richtig', s);
    pruefe(`„${grund}" → eigener Text, nicht abgemeldet`, r.grund === grund && r.text === K.GRUENDE[grund] && !s.log.includes('abmelden'), r.text);
  }
  s = attrappe({ loeschen: async () => ({ data: null, error: { code: '23503', message: 'foreign key' } }) });
  pruefe('SQL-Fehler beim Löschen → „datenbank", nicht abgemeldet', (await K.ablauf('richtig', s)).grund === 'datenbank' && !s.log.includes('abmelden'));
  for (const [wie, loeschen] of [
    ['Ausnahme', async () => { throw new Error('weg'); }],
    ['Failed to fetch', async () => ({ data: null, error: { code: '', message: 'TypeError: Failed to fetch' } })],
    ['ECONNRESET', async () => ({ data: null, error: { code: 'ECONNRESET', message: 'fetch failed' } })],
  ]) {
    s = attrappe({ loeschen });
    r = await K.ablauf('richtig', s);
    pruefe(`Abbruch beim Löschen (${wie}) → „unklar", behauptet nicht „nichts gelöscht"`,
      r.grund === 'unklar' && !/nichts gelöscht|ist dein Konto gelöscht$/.test(r.text) && !s.log.includes('abmelden'), r.text);
  }
  s = attrappe({ probe: async () => { throw new Error('weg'); } });
  pruefe('Ausnahme davor → „netz"', (await K.ablauf('richtig', s)).grund === 'netz');
  s = attrappe({ abmelden: async () => { throw new Error('sitzung weg'); } });
  pruefe('Abmelden scheitert → trotzdem ok (Konto ist weg)', (await K.ablauf('richtig', s)).ok === true);

  console.log('\n4. Texte und Regeln');
  pruefe('Wort gleich Schema 177', K.WORT === 'LOESCHEN' &&
    fs.readFileSync(path.join(__dirname, '..', '..', 'SUPABASE_SCHEMA_177_konto_loeschen_medien.sql'), 'utf8').includes("is distinct from 'LOESCHEN'"));
  pruefe('Hinweis nennt: endgültig, Meldungen und gemeldete Bilder bleiben, Sperre, Daten herunterladen',
    /endgültig/.test(K.HINWEIS) && /als Beleg/.test(K.HINWEIS) && /Meldungen/.test(K.HINWEIS) && /Sperre/.test(K.HINWEIS) && /Meine Daten/.test(K.HINWEIS));
  // Beide Oberflächen übersetzen Supabase-Fehler über passwort.js.
  const Passwort = require('../../gemeinsam/passwort');
  pruefe('Registrierung: Supabase-Fehler → Sperrtext', /gesperrt/.test(Passwort.uebersetze('Database error saving new user')));
  pruefe('Registrierung: anderer Fehler → kein Sperrtext', !/gesperrt/.test(Passwort.uebersetze('Password should be at least 6 characters')));
  pruefe('unbekannter Grund → allgemeiner Text', /später/.test(K.grundText('xyz')));
  pruefe('UMD_BAUSTEINE kennt konto-loeschen', /\['konto-loeschen', 'KontoLoeschen'\]/.test(fs.readFileSync(path.join(__dirname, '_modulquelle.js'), 'utf8')));
  pruefe('Website lädt den Baustein', fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'public', 'index.html'), 'utf8').includes('/gemeinsam/konto-loeschen.js'));

  /*
   * schritteFuer(): derselbe supabase-js-Weg für App und Website. Nachgebauter
   * Client, der jeden Aufruf mitschreibt — das Passwort geht an auth, die
   * Löschung an konto_loeschen mit dem Wort, Dateien fasst der Client nicht an.
   */
  console.log('\n5. Schritte mit supabase-js (App und Website)');
  const rufe = [];
  let faktoren = [];
  let faktorFehler = null;
  const client = {
    auth: {
      signInWithPassword: async (a) => { rufe.push(`auth:${a.email}:${a.password}`); return { error: a.password === 'richtig' ? null : { message: 'Invalid login credentials' } }; },
      mfa: {
        listFactors: async () => (faktorFehler ? { data: null, error: faktorFehler } : { data: { totp: faktoren }, error: null }),
        challengeAndVerify: async (a) => { rufe.push(`code:${a.factorId}:${a.code}`); return { error: a.factorId === 'f2' && a.code === '123456' ? null : { message: 'Invalid TOTP code' } }; },
      },
    },
    rpc: async (f, arg) => { rufe.push(`rpc:${f}:${JSON.stringify(arg || {})}`); return { data: { ok: true }, error: null }; },
    storage: { from: () => { throw new Error('Der Client löscht keine Dateien mehr'); } },
  };
  const RPCS = 'rpc:konto_loeschen_probe:{}|rpc:konto_loeschen:{"p_bestaetigung":"LOESCHEN"}';
  let abgemeldet = 0;
  let angestossen = 0;
  const schritte = K.schritteFuer(client, 'ich@test', async () => { abgemeldet++; }, undefined, async () => { angestossen++; });
  const lauf = async (passwort, code) => { rufe.length = 0; r = await K.ablauf(passwort, schritte, code); return rufe.join('|'); };

  let weg = await lauf('falsch');
  pruefe('falsches Passwort: nur die Anmeldung, nichts gelöscht', r.grund === 'passwort' && weg === 'auth:ich@test:falsch', weg);
  weg = await lauf('richtig');
  pruefe('richtiger Weg: Anmeldung → Trockenlauf → konto_loeschen(LOESCHEN) → Server → abmelden',
    r.ok && abgemeldet === 1 && angestossen === 1 && weg === `auth:ich@test:richtig|${RPCS}`, weg);
  rufe.length = 0;
  r = await K.ablauf('richtig', K.schritteFuer(client, '', async () => {}));
  pruefe('ohne E-Mail: abgelehnt, nichts gefragt', !r.ok && r.grund === 'passwort' && rufe.length === 0, rufe.join('|'));

  console.log('\n6. Zwei-Faktor');
  faktoren = [{ id: 'f0', status: 'unverified' }];
  weg = await lauf('richtig');
  pruefe('unbestätigte Authenticator-App zählt nicht', r.ok && weg === `auth:ich@test:richtig|${RPCS}`, weg);
  faktoren = [{ id: 'f1', status: 'verified' }, { id: 'f2', status: 'verified' }];
  weg = await lauf('richtig');
  pruefe('ohne Code: gefragt, BEVOR die Sitzung herabgestuft wird', r.grund === 'zwei_faktor' && K.brauchtCode(r.grund) && weg === '', weg);
  weg = await lauf('richtig', '12 34');
  pruefe('unvollständiger Code: ebenso', r.grund === 'zwei_faktor' && weg === '', weg);
  weg = await lauf('richtig', '999999');
  pruefe('falscher Code: nichts gelöscht', r.grund === 'zwei_faktor_falsch' && K.brauchtCode(r.grund) && !/rpc:/.test(weg), weg);
  weg = await lauf('richtig', '123 456');
  pruefe('richtiger Code der zweiten App: gelöscht', r.ok && weg === `auth:ich@test:richtig|code:f1:123456|code:f2:123456|${RPCS}`, weg);
  faktorFehler = { message: 'Failed to fetch' };
  weg = await lauf('richtig', '123456');
  pruefe('Faktoren unklar: nicht neu anmelden', r.grund === 'netz' && weg === '', weg);
  pruefe('Code-Feld nur für die Zwei-Faktor-Gründe', !K.brauchtCode('passwort') && !K.brauchtCode('netz'));

  console.log(`\n${anzahl - fehler}/${anzahl} bestanden.`);
  process.exit(fehler ? 1 : 0);
})();
