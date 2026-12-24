#!/usr/bin/env node
/**
 * OF Allein 1 im Browser, lokale Supabase: Telefonnummer ändern, Kommentar direkt am
 * Beitrag löschen (Autor des Beitrags, Autor des Kommentars, unbeteiligtes Konto),
 * QuickTime-Aufnahme hochladen. Prüft Anzeige UND Datenbank, räumt eigene Zeilen weg.
 *
 *   npm run test:expo-web-of1
 */
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id;
const DU = KONTO.partner.id;
const sichtbar = (l) => l.isVisible().catch(() => false);
const da = async (c) => (await sql(`select count(*)::int n from comments where id='${c}'`))[0].n === 1;
const sitzung = (s) => s.evaluate(() => JSON.parse(localStorage.getItem('all-media-sitzung')).access_token);

const beitrag = async (wer, wort) => (await sql(`insert into posts(user_id,kind,description) values('${wer}','post','${wort}') returning id`))[0].id;
const kommentar = async (b, wer, wort, wurzel) => (await sql(`insert into comments(post_id,user_id,text,reply_to,antwort_an) values('${b}','${wer}','${wort}',${wurzel ? `'${wurzel}','${wurzel}'` : 'null,null'}) returning id`))[0].id;
const oeffnen = async (s, b) => { await s.goto(`${BASIS}/?beitrag=${b}`); await id(s, 'beitrag-kommentar-' + b).click(); await id(s, 'kommentar-eingabe').waitFor(); };

const GRUPPEN = {
  async nummer(g) {
    const [{ phone: alt }] = await sql(`select phone from profiles where id='${ICH}'`);
    const neu = '+4915550182' + String(Math.floor(Math.random() * 900) + 100);
    const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s); await A.bereich(s, 'settings');
    const aendern = async (nummer) => { await id(s, 'einstellung-konto-Telefonnummer ändern').click(); await id(s, 'formular-nummer').fill(nummer); await id(s, 'formular-absenden').click(); };
    const steht = async () => (await sql(`select phone from profiles where id='${ICH}'`))[0].phone;
    try {
      await aendern(neu);
      pruefe('Neue Nummer steht in der Datenbank', await warteAuf(async () => (await steht()) === neu), await steht());
      pruefe('Das Blatt schließt ohne Fehler', await warteAuf(async () => !(await sichtbar(id(s, 'formular-nummer')))));
      await A.bilder(`of1-nummer-${g}`);
      const [{ phone: fremd }] = await sql(`select phone from profiles where id='${DU}'`);
      await aendern(fremd);
      pruefe('Vergebene Nummer wird mit Grund abgelehnt', await warteAuf(async () => sichtbar(text(s, 'Diese Nummer gehört schon zu einem anderen Konto', false))) && (await steht()) === neu);
    } finally { await sql(`update profiles set phone='${alt}' where id='${ICH}' returning id`); }
    return ctx;
  },
  async kommentar(g) {
    const wort = 'OF1 ' + randomUUID().slice(0, 8);
    const meiner = await beitrag(ICH, wort); const seiner = await beitrag(DU, wort);
    const [{ id: annas }] = await sql(`select p.id from posts p join profiles r on r.id=p.user_id where r.handle='@anna' and p.kind='post' limit 1`);
    try {
      const w = await kommentar(meiner, DU, wort + ' Wurzel');
      const r = await kommentar(meiner, ICH, wort + ' Antwort', w);
      const e = await kommentar(meiner, ICH, wort + ' eigener');
      const dort = await kommentar(seiner, ICH, wort + ' bei ihm');
      const dortSeiner = await kommentar(seiner, DU, wort + ' von ihm');
      const beiAnna = await kommentar(annas, ICH, wort + ' bei Anna');

      const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s);
      let antwort = 'nein'; let gefragt = '';
      s.on('dialog', (d) => { gefragt = d.message(); return antwort === 'ja' ? d.accept() : d.dismiss(); });

      await oeffnen(s, meiner);
      pruefe('Mein Beitrag: Löschen am fremden und am eigenen Kommentar', await warteAuf(async () => (await sichtbar(id(s, 'kommentar-loeschen-' + w))) && (await sichtbar(id(s, 'kommentar-loeschen-' + e)))));
      await A.bilder(`of1-kommentar-vorher-${g}`);
      await id(s, 'kommentar-antworten-' + w).click();
      await id(s, 'kommentar-loeschen-' + w).click(); await s.waitForTimeout(600);
      pruefe('Es wird gefragt, Abbrechen lässt ihn stehen', /Kommentar löschen\?/.test(gefragt) && (await da(w)));
      antwort = 'ja';
      await id(s, 'kommentar-loeschen-' + w).click();
      pruefe('Fremder Kommentar unter meinem Beitrag ist weg', await warteAuf(async () => !(await da(w)) && !(await sichtbar(id(s, 'kommentar-loeschen-' + w)))));
      pruefe('Seine Antwort steht jetzt als eigener Kommentar da', (await da(r)) && (await sichtbar(text(s, wort + ' Antwort', false))));
      pruefe('Zähler im Blatt stimmt', await sichtbar(text(s, '2 Kommentare')));
      pruefe('Angefangene Antwort ist abgebrochen', !(await sichtbar(s.getByLabel('Antworten abbrechen'))) && (await id(s, 'kommentar-eingabe').inputValue()) === '');
      await id(s, 'kommentar-loeschen-' + e).click();
      pruefe('Eigener Kommentar ist weg', await warteAuf(async () => !(await da(e))));
      await A.bilder(`of1-kommentar-nachher-${g}`);

      // Senden und Löschen überschneiden sich: Der gelöschte Kommentar darf nicht zurückkommen.
      const u = await kommentar(meiner, DU, wort + ' Rennen');
      await oeffnen(s, meiner); await id(s, 'kommentar-loeschen-' + u).waitFor();
      const halt = async (route) => { if (route.request().method() !== 'POST') return route.fallback(); await route.fetch().then(async (a) => { await s.waitForTimeout(2500); await route.fulfill({ response: a }); }); };
      await ctx.route('**/rest/v1/comments*', halt);
      await id(s, 'kommentar-eingabe').fill(wort + ' langsam'); await id(s, 'kommentar-senden').click(); await s.waitForTimeout(700);
      await id(s, 'kommentar-loeschen-' + u).click();
      pruefe('Während des Sendens gelöscht', await warteAuf(async () => !(await da(u))));
      pruefe('Gesendetes erscheint, Gelöschtes kommt nicht zurück', await warteAuf(() => sichtbar(text(s, wort + ' langsam', false))) && !(await sichtbar(id(s, 'kommentar-loeschen-' + u))) && (await sichtbar(text(s, '2 Kommentare'))));
      await ctx.unroute('**/rest/v1/comments*', halt);

      // Auf eine Antwort schreiben und dabei deren Wurzel löschen: Der Entwurf geht trotzdem durch.
      const wz = await kommentar(meiner, DU, wort + ' Wurzel zwei'); const an = await kommentar(meiner, DU, wort + ' Antwort zwei', wz);
      await oeffnen(s, meiner); await text(s, '1 Antwort ansehen', false).click();
      await id(s, 'kommentar-antworten-' + an).click(); await id(s, 'kommentar-eingabe').fill(wort + ' verspaetet');
      await id(s, 'kommentar-loeschen-' + wz).click(); await warteAuf(async () => !(await da(wz)));
      await id(s, 'kommentar-senden').click();
      pruefe('Antwort nach gelöschter Wurzel hängt an der Antwort', await warteAuf(async () => (await sql(`select reply_to from comments where post_id='${meiner}' and text like '%verspaetet'`))[0]?.reply_to === an));
      await sql(`delete from comments where post_id='${meiner}' and (id='${an}' or text like '%verspaetet') returning id`);

      // Wurzel verschwindet auf einem anderen Gerät: Der Text bleibt, der zweite Versuch geht durch.
      for (const [name, ganz] of [['nur die Wurzel', false], ['auch die Antwort', true]]) {
        const wd = await kommentar(meiner, DU, wort + ' Wurzel drei'); const ad = await kommentar(meiner, DU, wort + ' Antwort drei', wd);
        await oeffnen(s, meiner); await text(s, '1 Antwort ansehen', false).click();
        await id(s, 'kommentar-antworten-' + ad).click(); await id(s, 'kommentar-eingabe').fill(wort + ' nochmal');
        await sql(`delete from comments where id in ('${wd}'${ganz ? `,'${ad}'` : ''}) returning id`);
        await id(s, 'kommentar-senden').click();
        pruefe(`Fremd gelöscht (${name}): Entwurf bleibt mit Hinweis`, await warteAuf(() => sichtbar(text(s, ganz ? 'Dieser Kommentar ist nicht mehr da' : 'Der Kommentar ging nicht durch', false))) && /nochmal/.test(await id(s, 'kommentar-eingabe').inputValue()));
        await s.waitForTimeout(600); await id(s, 'kommentar-senden').click();
        pruefe('… der zweite Versuch geht durch', await warteAuf(async () => { const [z] = await sql(`select reply_to from comments where post_id='${meiner}' and text like '%nochmal'`); return !!z && z.reply_to === (ganz ? null : ad); }));
        await sql(`delete from comments where post_id='${meiner}' and (id='${ad}' or text like '%nochmal') returning id`);
      }

      // Blatt zu, während das Löschen läuft: Die Zahl am Beitrag stimmt trotzdem.
      const zu = await kommentar(meiner, DU, wort + ' zu');
      await oeffnen(s, meiner); await id(s, 'kommentar-loeschen-' + zu).waitFor();
      const vorher = (await sql(`select count(*)::int n from comments where post_id='${meiner}'`))[0].n;
      const bremse = async (route) => { if (route.request().method() !== 'DELETE') return route.fallback(); const a = await route.fetch(); await s.waitForTimeout(1500); await route.fulfill({ response: a }); };
      await ctx.route('**/rest/v1/comments*', bremse);
      await id(s, 'kommentar-loeschen-' + zu).click(); await s.waitForTimeout(300); await s.mouse.click(20, 80);
      pruefe('Blatt ist zu, bevor das Löschen fertig ist', await warteAuf(async () => !(await sichtbar(id(s, 'kommentar-eingabe'))), 1000));
      await s.waitForTimeout(2200);
      const zeile = async () => (await id(s, 'beitrag-' + meiner).innerText()).replace(/\s+/g, ' ');
      pruefe('Zahl am Beitrag stimmt auch bei geschlossenem Blatt', await warteAuf(async () => new RegExp(`\\b${vorher - 1} Kommentar`).test(await zeile())), `erwartet ${vorher - 1}: ${await zeile()}`);
      await ctx.unroute('**/rest/v1/comments*', bremse);

      // Mehr als 200: Das Blatt lädt 200, am Beitrag muss die ganze Zahl stehen.
      await sql(`insert into comments(post_id,user_id,text,created_at) select '${meiner}','${DU}','${wort} viele '||i,now()-interval '1 hour'+i*interval '1 second' from generate_series(1,230) i returning id`);
      await oeffnen(s, meiner);
      const weg = await kommentar(meiner, DU, wort + ' viele zuerst'); await sql(`update comments set created_at=now()-interval '1 day' where id='${weg}' returning id`);
      await oeffnen(s, meiner); await id(s, 'kommentar-loeschen-' + weg).click();
      pruefe('Über 200 Kommentare: Zähler am Beitrag stimmt', await warteAuf(async () => (await sql(`select count(*)::int n from comments where post_id='${meiner}'`))[0].n === 232) && await warteAuf(async () => /\b232\b/.test(await s.locator('#root').innerText())));
      const mehr = await sql(`select id from comments where post_id='${meiner}' and text like '${wort} viele%' order by created_at,id limit 40`);
      await sql(`delete from comments where id in (${mehr.slice(0, 29).map((k) => `'${k.id}'`).join()}) returning id`); // 203 übrig
      await oeffnen(s, meiner); for (const k of mehr.slice(29, 32)) { await id(s, 'kommentar-loeschen-' + k.id).click(); await warteAuf(async () => !(await da(k.id))); await s.waitForTimeout(300); }
      pruefe('Auch nach drei Löschungen in Folge stimmt der Zähler', (await sql(`select count(*)::int n from comments where post_id='${meiner}'`))[0].n === 200 && await warteAuf(async () => /\b200\b/.test(await s.locator('#root').innerText())));
      await sql(`delete from comments where post_id='${meiner}' and text like '${wort} viele%' returning id`);
      await oeffnen(s, meiner); await id(s, 'kommentar-loeschen-' + r).waitFor();

      await sql(`delete from comments where id='${r}' returning id`); // hinter dem Rücken der Seite
      await id(s, 'kommentar-loeschen-' + r).click();
      pruefe('Scheitert es, steht der Grund im Blatt', await warteAuf(() => sichtbar(text(s, 'Der Kommentar ließ sich nicht löschen', false))));

      await oeffnen(s, seiner);
      pruefe('Fremder Beitrag: nur am eigenen Kommentar', await warteAuf(() => sichtbar(id(s, 'kommentar-loeschen-' + dort))) && !(await sichtbar(id(s, 'kommentar-loeschen-' + dortSeiner))) && (await sichtbar(id(s, 'kommentar-melden-' + dortSeiner))));
      await id(s, 'kommentar-loeschen-' + dort).click();
      pruefe('Eigener Kommentar unter fremdem Beitrag ist weg', await warteAuf(async () => !(await da(dort))));

      // Unbeteiligt: weder Annas Beitrag noch mein Kommentar gehören dem zweiten Konto.
      const zwei = await A.fenster(g); const p = await zwei.newPage(); await A.anmelden(p, KONTO.partner); await oeffnen(p, annas);
      pruefe('Unbeteiligtes Konto sieht nur „Melden“', await warteAuf(() => sichtbar(id(p, 'kommentar-melden-' + beiAnna))) && !(await sichtbar(id(p, 'kommentar-loeschen-' + beiAnna))));
      const versuch = await fetch(`${SUPABASE}/rest/v1/comments?id=eq.${beiAnna}`, { method: 'DELETE', headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: `Bearer ${await sitzung(p)}`, Prefer: 'return=representation' } });
      pruefe('Auch direkt an der Datenbank löscht es nichts', (await versuch.json()).length === 0 && (await da(beiAnna)));
      return ctx;
    } finally {
      await sql(`delete from comments where text like '${wort}%' returning id`);
      await sql(`delete from posts where id in ('${meiner}','${seiner}') returning id`);
    }
  },
  async quicktime(g) {
    const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s);
    const mov = fs.readFileSync(path.join(__dirname, 'ersatzmedien/iphone-hochkant.mov')); const token = await sitzung(s);
    const r = await fetch(`${BASIS}/api/hochladen/datei?ordner=insights`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'video/quicktime' }, body: mov });
    const a = await r.json();
    pruefe('Server nimmt die iPhone-Aufnahme an', a.ok && /\.mp4$/.test(a.url || ''), JSON.stringify(a).slice(0, 200));
    if (a.ok) {
      const pfad = a.url.split('/public/media/')[1]; const kopf = { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` };
      const datei = await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { headers: kopf });
      const bytes = Buffer.from(await datei.arrayBuffer());
      pruefe('Im Speicher liegt MP4 ohne Aufnahmeort', datei.headers.get('content-type') === 'video/mp4' && bytes.toString('latin1', 4, 12) === 'ftypisom' && !bytes.includes('+52.5200'), datei.headers.get('content-type'));
      await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'DELETE', headers: kopf });
    }
    return ctx;
  },
};
A.laufen(GRUPPEN);
