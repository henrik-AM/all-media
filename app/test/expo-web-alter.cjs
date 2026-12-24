#!/usr/bin/env node
/**
 * Alter prüfen, Geburtsdatum festhalten, Elternalter (Kasten G15-2 A12, V3, A5.2; Schema 178)
 * auf der Expo-Website, mit mehreren Wegwerfkonten, so wie Menschen es bedienen.
 * Start: npm run test:expo-web-alter (nur lokale Supabase). Bilder: pruefstand/g15-2/.
 */
const fs = require('node:fs');
const { join } = require('node:path');
const A = require('./expo-web-adapter.cjs');
const W = require('./_wegwerfkonto');
const { id, text, sql, pruefe, warteAuf, BASIS, WURZEL } = A;

const ORDNER = process.env.BILDER || join(WURZEL, 'pruefstand/g15-2');
const bild = async (s, name) => { fs.mkdirSync(ORDNER, { recursive: true }); await s.screenshot({ path: join(ORDNER, `web-${name}.png`) }); };
const sichtbar = (l) => l.isVisible().catch(() => false);
const inhalt = (s) => s.locator('body').innerText();
const stand = async (k) => (await sql(`select public.konto_stand('${k.id}') s`))[0].s;
const nummer = () => '+49155' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const vor = (jahre) => { const d = new Date(); d.setFullYear(d.getFullYear() - jahre); d.setDate(d.getDate() - 40); return d.toISOString().slice(0, 10); };
const tippform = (iso) => iso.split('-').reverse().join('');

async function mitKonten(namen, tun) {
  const k = {};
  try {
    for (const n of namen) k[n] = await W.anlegen(sql, n);
    return await tun(k);
  } finally {
    const ids = Object.values(k).map((x) => `'${x.id}'`).join(',');
    if (ids) {
      const m = `select id from public.reports where reported_by in (${ids}) or ziel_profil in (${ids})`;
      await sql(`delete from public.alter_pruefungen where user_id in (${ids}) returning id`);
      await sql(`delete from public.moderation_protokoll where meldung_id in (${m}) or wer in (${ids}) returning nr`);
      await sql(`delete from public.reports where id in (${m}) returning id`);
      await sql(`delete from public.moderatoren where user_id in (${ids}) returning user_id`);
    }
    for (const x of Object.values(k)) await W.weg(sql, x.id).catch((e) => console.log('       Aufräumen:', e.message));
  }
}
const moderation = async (s, rubrik) => {
  await A.bereich(s, 'settings'); await id(s, 'moderation-oeffnen').scrollIntoViewIfNeeded(); await id(s, 'moderation-oeffnen').click();
  if (rubrik) await s.getByRole('button', { name: rubrik }).click();
};
const einstellung = async (s) => { await A.bereich(s, 'settings'); await s.getByRole('button', { name: /^Geburtsdatum/ }).first().click(); };

const GRUPPEN = {
  // A12: melden → pausieren → Stellungnahme → zweite Person → jüngeres Datum → Elternteil
  pruefung: (g) => mitKonten(['k', 'x', 'm', 'n', 'e'], async ({ k, x, m, n, e }) => {
    const eltern = nummer();
    await sql(`update public.profiles set phone='${eltern}' where id='${e.id}' returning id`);
    await sql(`insert into public.moderatoren(user_id) values ('${m.id}'),('${n.id}') returning user_id`);
    const [{ handle }] = await sql(`select handle from public.profiles where id='${k.id}'`);

    const cx = await A.fenster(g), sx = await cx.newPage(); await A.anmelden(sx, x);
    await sx.goto(`${BASIS}/?profil=${encodeURIComponent(handle.slice(1))}`);
    await sx.getByLabel('Profiloptionen').filter({ visible: true }).first().click(); await text(sx, 'Profil melden').click();
    await id(sx, 'melden-kategorie-zu_jung').scrollIntoViewIfNeeded(); await bild(sx, `melden-${g}`); await id(sx, 'melden-kategorie-zu_jung').click();
    await id(sx, 'melden-text').fill('Das Kind geht in die 5. Klasse meines Sohnes.'); await id(sx, 'melden-haken').click(); await id(sx, 'melden-senden').click();
    await id(sx, 'melden-bestaetigung').waitFor();
    pruefe('Meldung gespeichert, Konto läuft weiter', (await sql(`select kategorie from public.reports where ziel_profil='${k.id}'`))[0]?.kategorie === 'zu_jung' && await stand(k) === 'frei');

    const ck = await A.fenster(g), sk = await ck.newPage(); await A.anmelden(sk, k);
    const cm = await A.fenster(g), sm = await cm.newPage(); await A.anmelden(sm, m); await moderation(sm);
    await sm.locator('section button').filter({ has: sm.locator('strong') }).filter({ hasText: 'Lösch k' }).first().click();
    await sm.getByLabel('Maßnahme').selectOption('alter_pruefen');
    pruefe('Ohne eigene Tatsachen nicht speicherbar', await (async () => { await sm.getByRole('button', { name: 'Entscheidung speichern' }).click(); return warteAuf(async () => /ergänze die Vorlage/.test(await inhalt(sm)), 4000); })() && await stand(k) === 'frei');
    await sm.getByRole('textbox', { name: 'Begründung' }).fill('Eine Person berichtet, dass du in die 5. Klasse gehst.');
    pruefe('Keine Klausel- und Grundlagenfelder', !(await sichtbar(sm.getByLabel('Grundlage')))); await bild(sm, `moderation-${g}`);
    await sm.getByRole('button', { name: 'Entscheidung speichern' }).click();
    pruefe('Konto ruht', await warteAuf(async () => await stand(k) === 'alter_pruefen'));

    // Offene App des Kindes: beim Zurückkehren steht der Grund da.
    await sk.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); });
    pruefe('Laufende App sperrt beim Zurückkehren', await warteAuf(() => sichtbar(id(sk, 'alterspruefung'))));
    if (!(await sichtbar(id(sk, 'alterspruefung')))) { await sk.reload(); await id(sk, 'alterspruefung').waitFor(); }
    pruefe('Grund steht auf dem Sperrbildschirm', /5\. Klasse gehst/.test(await id(sk, 'alter-grund').innerText())); await bild(sk, `gesperrt-${g}`);
    await sx.reload(); pruefe('Für andere nicht mehr sichtbar', (await x.client.from('profiles').select('id').eq('id', k.id)).data?.length === 0);
    await id(sk, 'alter-absenden').click(); pruefe('Leere Stellungnahme wird abgelehnt', await warteAuf(() => sichtbar(id(sk, 'alter-meldung')), 4000));
    await id(sk, 'alter-stellungnahme').fill('Ich bin 36 und der Bruder von Max.'); await id(sk, 'alter-absenden').click();
    pruefe('Stellungnahme angekommen', !!(await warteAuf(() => sichtbar(id(sk, 'alter-wartet')))));

    await sm.reload(); await A.angemeldet(sm); await moderation(sm, 'Altersprüfungen');
    const fall = (s) => s.getByTestId('altersfall').filter({ hasText: 'Bruder von Max' }); await fall(sm).waitFor();
    pruefe('Wer pausiert hat, kann das Ruhen nicht selbst bestätigen', !(await sichtbar(fall(sm).getByRole('button', { name: 'Konto ruht weiter' })))); await bild(sm, `altersfall-${g}`);
    const cn = await A.fenster(g), sn = await cn.newPage(); await A.anmelden(sn, n); await moderation(sn, 'Altersprüfungen');
    await fall(sn).getByRole('textbox').fill('Dein Profilbild zeigt eine Schulklasse, das überzeugt uns nicht.'); await fall(sn).getByRole('button', { name: 'Konto ruht weiter' }).click();
    pruefe('Zweite Person: Ergebnis gespeichert', !!(await warteAuf(async () => (await sql(`select geprueft_text from public.alter_pruefungen where user_id='${k.id}'`))[0]?.geprueft_text)));
    await sk.reload(); pruefe('Betroffene Person sieht das Ergebnis', /überzeugt uns nicht/.test(await id(sk, 'alter-ergebnis').innerText()));

    await id(sk, 'alter-weg').click(); await id(sk, 'alter-neues-datum').fill(tippform(vor(12))); await id(sk, 'alter-eltern').fill(eltern); await bild(sk, `datum-${g}`); await id(sk, 'alter-absenden').click();
    pruefe('Berichtigt: wartet auf Elternteil', await warteAuf(async () => await stand(k) === 'wartet') && !!(await warteAuf(async () => /Warte auf Zustimmung/.test(await inhalt(sk)))));
    const ce = await A.fenster(g), se = await ce.newPage(); await A.anmelden(se, e); await id(se, 'elternblatt-ja').click({ timeout: 40000 });
    pruefe('Elternteil stimmt zu: Konto frei', !!(await warteAuf(async () => await stand(k) === 'frei')));
    await sk.reload(); pruefe('Kind kommt wieder in die App', !!(await warteAuf(() => sichtbar(id(sk, 'bereich-messenger')), 20000)));
    pruefe('Keine Fehler in den anderen Fenstern', [cx, cm, cn, ce].every((c) => !c.protokoll.fehler.length && !c.protokoll.csp.length), [cx, cm, cn, ce].flatMap((c) => [...c.protokoll.fehler, ...c.protokoll.csp]).slice(0, 2).join(' | '));
    return ck;
  }),
  // A12, anderer Ausgang: Alter bestätigt
  bestaetigt: (g) => mitKonten(['k', 'x', 'm'], async ({ k, x, m }) => {
    await sql(`insert into public.moderatoren(user_id) values ('${m.id}') returning user_id`);
    const r = await x.client.rpc('inhalt_melden', { p_art: 'user', p_ziel: k.id, p_kategorie: 'zu_jung', p_begruendung: 'Sieht sehr jung aus auf dem Bild.', p_gutglaeubig: true });
    const meldung = (await sql(`select id from public.reports where ziel_profil='${k.id}'`))[0]?.id; pruefe('Meldung über die Schnittstelle', !r.error && !!meldung, r.error?.message);
    const cm = await A.fenster(g), sm = await cm.newPage(); await A.anmelden(sm, m); await moderation(sm);
    await sm.locator('section button').filter({ has: sm.locator('strong') }).filter({ hasText: 'Lösch k' }).first().click();
    await sm.getByLabel('Maßnahme').selectOption('alter_pruefen'); await sm.getByRole('textbox', { name: 'Begründung' }).fill('Auf dem Bild wirkst du deutlich jünger als 16.'); await sm.getByRole('button', { name: 'Entscheidung speichern' }).click();
    await warteAuf(async () => await stand(k) === 'alter_pruefen');
    const ck = await A.fenster(g), sk = await ck.newPage(); await A.anmelden(sk, k, { fertig: 'alterspruefung' });
    await id(sk, 'alter-stellungnahme').fill('Das Bild ist zwanzig Jahre alt.'); await id(sk, 'alter-absenden').click(); await id(sk, 'alter-wartet').waitFor();
    await sm.reload(); await A.angemeldet(sm); await moderation(sm, 'Altersprüfungen'); const fall = sm.getByTestId('altersfall').filter({ hasText: 'zwanzig Jahre alt' });
    await fall.getByRole('textbox').fill('Deine Erklärung ist schlüssig, danke.'); await fall.getByRole('button', { name: 'Alter bestätigt, Konto öffnen' }).click();
    pruefe('Bestätigt: Konto frei', !!(await warteAuf(async () => await stand(k) === 'frei')));
    pruefe('App öffnet sich von selbst', !!(await warteAuf(() => sichtbar(id(sk, 'bereich-messenger')), 30000)));
    return ck;
  }),
  // V3: einmal eintragen, danach fest
  datum: (g) => mitKonten(['a'], async ({ a }) => {
    await sql(`update public.konto_alter set status='frei',geburtsdatum=null where user_id='${a.id}' returning user_id`);
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s, a); await einstellung(s);
    await id(s, 'alter-eingabe').fill('31.02.1990'); await id(s, 'alter-speichern').click(); pruefe('Unmögliches Datum wird abgelehnt', !!(await warteAuf(() => sichtbar(id(s, 'geheim-fehler')), 4000)));
    await id(s, 'alter-eingabe').fill('14031990'); await id(s, 'alter-speichern').click(); pruefe('Fragt vor dem Festschreiben nach', await warteAuf(async () => /14\.03\.1990 richtig/.test(await inhalt(s)))); await bild(s, `geburtsdatum-frage-${g}`);
    await id(s, 'alter-speichern').click(); pruefe('Danach nur noch Anzeige', !!(await warteAuf(() => sichtbar(id(s, 'alter-datum')))) && !(await sichtbar(id(s, 'alter-eingabe')))); await bild(s, `geburtsdatum-fest-${g}`);
    pruefe('In der Datenbank', (await sql(`select geburtsdatum::text d from public.konto_alter where user_id='${a.id}'`))[0]?.d === '1990-03-14');
    await s.reload(); await A.angemeldet(s); await einstellung(s); pruefe('Nach Neuladen noch da', (await id(s, 'alter-datum').innerText()) === '14.03.1990');
    return ctx;
  }),
  // A5.2: Elternteil ohne Datum trägt es im Zustimmungsblatt ein
  eltern: (g) => mitKonten(['k', 'e'], async ({ k, e }) => {
    await sql(`update public.konto_alter set status='frei',geburtsdatum=null where user_id='${e.id}' returning user_id`);
    await sql(`update public.konto_alter set status='wartet',geburtsdatum='${vor(12)}',mindestalter=16,eltern_id='${e.id}' where user_id='${k.id}' returning user_id`);
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s, e); await id(s, 'elternblatt-ja').click({ timeout: 40000 });
    pruefe('Ohne eigenes Datum keine Zustimmung', !!(await warteAuf(() => sichtbar(id(s, 'elternblatt-datum')))) && await stand(k) === 'wartet'); await bild(s, `eltern-ohne-datum-${g}`);
    await id(s, 'elternblatt-datum').click(); await id(s, 'alter-eingabe').fill('02051985'); await id(s, 'alter-speichern').click(); await id(s, 'alter-speichern').click(); await id(s, 'alter-datum').waitFor(); await bild(s, `eltern-datum-${g}`);
    await id(s, 'blatt-zurueck').click();
    await id(s, 'elternblatt-ja').click(); pruefe('Mit Datum ab 18: Kind ist frei', !!(await warteAuf(async () => await stand(k) === 'frei')));
    return ctx;
  }),
  // A5.2: ein „Elternteil“ unter 18 darf nicht zustimmen und landet nicht in einer Schleife
  jungeltern: (g) => mitKonten(['k', 'e'], async ({ k, e }) => {
    await sql(`update public.konto_alter set status='frei',geburtsdatum=null where user_id='${e.id}' returning user_id`);
    await sql(`update public.konto_alter set status='wartet',geburtsdatum='${vor(12)}',mindestalter=16,eltern_id='${e.id}' where user_id='${k.id}' returning user_id`);
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s, e); await id(s, 'elternblatt-ja').click({ timeout: 40000 });
    await id(s, 'elternblatt-datum').click(); await id(s, 'alter-eingabe').fill(tippform(vor(17))); await id(s, 'alter-speichern').click(); await id(s, 'alter-speichern').click(); await id(s, 'alter-datum').waitFor(); await id(s, 'blatt-zurueck').click();
    if (await sichtbar(id(s, 'elternblatt-ja'))) { await id(s, 'elternblatt-ja').click(); await warteAuf(() => sichtbar(id(s, 'elternblatt-fehler')), 6000); }
    await bild(s, `eltern-unter-18-${g}`); console.log('       Meldung:', await id(s, 'elternblatt-fehler').innerText({ timeout: 1000 }).catch(() => 'keine'));
    pruefe('Unter 18: keine Zustimmung', await stand(k) === 'wartet'); pruefe('Keine erneute Aufforderung zum Datum', !(await sichtbar(id(s, 'elternblatt-datum'))));
    await s.reload(); await A.angemeldet(s); await s.waitForTimeout(2500); pruefe('Nach Neuladen kein Blatt mehr, App bedienbar', !(await sichtbar(id(s, 'elternblatt-ja'))));
    return ctx;
  }),
  // A4 (Schema 181): Altkonto mit der Zeile, die 181 anlegt
  altkonto: (g) => mitKonten(['a', 'b', 'x'], async ({ a, b, x }) => {
    await sql(`update public.konto_alter set status='ohne_datum',geburtsdatum=null where user_id in ('${a.id}','${b.id}') returning user_id`);
    const sieht = async (wer, wen) => ((await wer.client.from('profiles').select('id').eq('id', wen.id)).data || []).length === 1;
    pruefe('Ohne Datum: sieht andere nicht und wird nicht gesehen', !(await sieht(a, x)) && !(await sieht(x, a)));
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s, a, { fertig: 'warten-konto-loeschen' });
    const feld = s.getByLabel('Geburtsdatum', { exact: true }), weiter = s.getByText('Speichern', { exact: true });
    pruefe('Sperrbildschirm mit Eingabe, Abmelden und Konto löschen', /Geburtsdatum fehlt[\s\S]*Abmelden/.test(await inhalt(s)) && await sichtbar(feld)); await bild(s, `altkonto-${g}`);
    await feld.fill('31.02.1990'); await weiter.click(); await s.waitForTimeout(1500); pruefe('Unmögliches Datum öffnet nichts', await stand(a) === 'ohne_datum' && await sichtbar(feld));
    await feld.fill('14031980'); await weiter.click(); pruefe('Mit Datum sofort wieder in der App', !!(await warteAuf(() => sichtbar(id(s, 'bereich-messenger')), 20000)) && await stand(a) === 'frei');
    pruefe('Danach alles wieder sichtbar', await sieht(a, x) && await sieht(x, a));
    const cb = await A.fenster(g), sb = await cb.newPage(); await A.anmelden(sb, b, { fertig: 'warten-konto-loeschen' });
    await sb.getByLabel('Geburtsdatum', { exact: true }).fill(tippform(vor(14))); await sb.getByText('Speichern', { exact: true }).click();
    pruefe('Mit 14: weiter zum Elternteil', !!(await warteAuf(async () => /Zustimmung nötig/.test(await inhalt(sb)), 8000)) && await stand(b) === 'wartet');
    return ctx;
  }),
  // Freies Konto kehrt zurück: offline und mit Netz bleibt alles offen, Getipptes bleibt stehen
  rueckkehr: (g) => mitKonten(['a'], async ({ a }) => {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s, a);
    const suche = id(s, 'suche-feld'); await suche.click(); const feld = s.locator('input:focus, textarea:focus'); await feld.fill('Entwurf 178');
    let fragen = 0; const zurueck = async () => { await s.evaluate(() => { for (const v of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } }); await s.waitForTimeout(1500); };
    const da = async () => (await s.locator('input').evaluateAll((e) => e.map((x) => x.value))).includes('Entwurf 178') && !(await sichtbar(id(s, 'alterspruefung')));
    await ctx.route('**/rpc/mein_kontostand', (r) => { fragen++; return r.abort(); }); await zurueck();
    pruefe('Ohne Netz: nachgefragt, App bleibt offen, Text steht noch', fragen > 0 && await da(), `Abfragen ${fragen}`);
    await ctx.unroute('**/rpc/mein_kontostand'); await ctx.route('**/rpc/mein_kontostand', (r) => { fragen += 100; return r.continue(); }); await zurueck();
    pruefe('Mit Netz: nachgefragt, App bleibt offen, Text steht noch', fragen >= 100 && await da(), `Abfragen ${fragen}`);
    await sql(`insert into public.alter_pruefungen(user_id,vorher,begruendung) values('${a.id}','frei','Prüflauf Funkloch') returning id`); await sql(`update public.konto_alter set status='alter_pruefen' where user_id='${a.id}' returning user_id`); await zurueck();
    await ctx.unroute('**/rpc/mein_kontostand'); await ctx.route('**/rpc/mein_kontostand', (r) => r.abort()); await zurueck();
    pruefe('Ruhendes Konto: Funkloch öffnet die App nicht', await sichtbar(id(s, 'alterspruefung')));
    // Codex 1.5: Kaltstart ohne Netz zeigt weiter den Sperrbildschirm, nicht die leere App.
    await s.reload(); pruefe('Kaltstart ohne Netz: bleibt gesperrt', !!(await warteAuf(() => sichtbar(id(s, 'alterspruefung')), 30000)) && !(await sichtbar(id(s, 'bereich-messenger'))));
    pruefe('Gemerkt wird nur der Sperrstand', await s.evaluate(() => { const w = Object.entries(localStorage).filter(([k]) => k.includes('kontostand')); return w.length === 1 && !/geburtsdatum|pruefung|eltern/.test(w[0][1]); }));
    await sql(`update public.konto_alter set status='frei' where user_id='${a.id}' returning user_id`); await ctx.unroute('**/rpc/mein_kontostand');
    // Codex 3.2: Antworten, die länger dauern als der 15-s-Takt, kommen trotzdem an.
    await ctx.route('**/rpc/mein_kontostand', async (r) => { await new Promise((ok) => setTimeout(ok, 17000)); await r.continue().catch(() => {}); });
    pruefe('Freigabe kommt auch bei 17 s langer Antwort an, Merker weg', !!(await warteAuf(() => sichtbar(id(s, 'bereich-messenger')), 60000)) && await s.evaluate(() => !Object.keys(localStorage).some((k) => k.includes('kontostand'))));
    return ctx;
  }),
};

W.nurLokal();
void A.laufen(GRUPPEN);
