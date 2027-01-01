#!/usr/bin/env node
/**
 * Kleines Offenes Feedback Kasten 1 im Browser, lokale Supabase, zwei Konten.
 *
 *   npm run test:expo-web-klein1    (NUR=profil|anfrage|instants|meldung, GROESSE=handy|desktop)
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const da = (l) => l.isVisible().catch(() => false);
const REST = (tabelle) => new RegExp(`/rest/v1/${tabelle}\\?`);

const GRUPPEN = {
  // 1.1: Die Orte lädt nur ladeAlles; hängen oder scheitern sie, fehlt der ganze Bestand.
  profil: async (g) => {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    let wie = 'warten', los; const frei = new Promise((r) => { los = r; });
    await ctx.route(REST('places'), async (r) => { if (wie === 'warten') await frei; return wie === 'kaputt' ? r.abort() : r.continue(); });
    for (const b of ['videos', 'communities']) {
      wie = 'warten'; await s.goto(`${BASIS}/?bereich=${b}&ansicht=profile`); await text(s, 'Profil wechseln').waitFor({ timeout: 30000 });
      pruefe(`${b}: Ladehinweis`, !!(await bis(() => da(id(s, 'eigenes-profil-laedt')), 4000))); await A.bilder(`klein1-profil-laedt-${b}-${g}`);
      wie = 'kaputt'; await s.goto(`${BASIS}/?bereich=${b}&ansicht=profile`);
      const nochmal = id(s, 'eigenes-profil-nochmal');
      pruefe(`${b}: nach Fehler „Erneut versuchen“`, !!(await bis(() => da(nochmal), 15000))); await A.bilder(`klein1-profil-fehler-${b}-${g}`);
      wie = 'gut'; if (await da(nochmal)) await nochmal.click();
      pruefe(`${b}: danach steht das Profil da`, !!(await bis(() => da(id(s, 'profil-einstellungen')), 20000)) && !(await da(nochmal)));
    }
    los(); return ctx;
  },

  // 1.2: antworten, Annahme auf einem anderen Gerät, Gegenprobe ohne Antwort.
  anfrage: async (g) => {
    const chats = [];
    const neu = async () => {
      const c = randomUUID(); chats.push(c);
      await sql(`insert into chats(id,is_group,bereich,created_by) values('${c}',false,'messenger','${DU}') returning id`);
      await sql(`insert into chat_members(chat_id,user_id) values('${c}','${DU}'),('${c}','${ICH}') returning user_id`);
      await sql(`insert into messages(chat_id,sender_id,text) values('${c}','${DU}','Hallo, kennen wir uns?') returning id`);
      await sql(`update chats set anfrage_zustand='wartet', anfrage_von='${DU}' where id='${c}' returning id`);
      return c;
    };
    const zustand = async (c) => (await sql(`select anfrage_zustand z from chats where id='${c}'`))[0].z;
    const weg = () => sql(`delete from chats c where not c.is_group and exists (select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists (select 1 from chat_members where chat_id=c.id and user_id='${DU}') returning id`);
    await weg();
    try {
      const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
      const auf = async (c) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await id(s, 'chat-' + c).click(); await text(s, 'Annehmen').waitFor(); };
      let c = await neu(); await auf(c); await s.waitForTimeout(12000);
      pruefe('Gegenprobe: ohne Antwort bleibt die Frage stehen', (await zustand(c)) === 'wartet' && await da(text(s, 'Annehmen')) && await da(text(s, 'Ablehnen'))); await A.bilder(`klein1-anfrage-offen-${g}`);
      await id(s, 'chat-eingabe').fill('Ja, vom Training'); await id(s, 'chat-senden').click();
      pruefe('Antwort nimmt in der Datenbank an', !!(await bis(async () => (await zustand(c)) === 'angenommen')));
      const start = Date.now(); const fort = await bis(async () => !(await da(text(s, 'Annehmen'))) && !(await da(text(s, 'Ablehnen'))), 15000);
      pruefe('Nach der Antwort verschwinden die Knöpfe ohne Neuladen', !!fort); console.log(`       nach ${Date.now() - start} ms`); await A.bilder(`klein1-anfrage-beantwortet-${g}`);
      await weg(); c = await neu(); await auf(c); await s.waitForTimeout(3000); await sql(`update chats set anfrage_zustand='angenommen' where id='${c}' returning id`);
      pruefe('Annahme auf einem anderen Gerät kommt an', !!(await bis(async () => !(await da(text(s, 'Annehmen'))), 15000)));
      return ctx;
    } finally { await weg(); }
  },

  // 1.3: Bestand verzögert; der Knopf muss vorher und nachher an derselben Stelle stehen.
  instants: async (g) => {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    let los; const frei = new Promise((r) => { los = r; });
    await ctx.route(REST('places'), async (r) => { await frei; return r.continue(); });
    await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); const k = id(s, 'instants-filter'); await k.waitFor({ timeout: 30000 }); await s.waitForTimeout(2500);
    const leer = !(await A.idBeginn(s, 'story-').count()); const vorher = await k.boundingBox(); await A.bilder(`klein1-instants-vorher-${g}`);
    los(); await A.idBeginn(s, 'story-').first().waitFor({ timeout: 20000 }); await s.waitForTimeout(1000);
    const nachher = await k.boundingBox(); await A.bilder(`klein1-instants-nachher-${g}`);
    pruefe('Vorher war die Storyleiste wirklich leer', leer);
    pruefe('Der Knopf bleibt stehen', Math.abs(vorher.y - nachher.y) < 1 && Math.abs(vorher.height - nachher.height) < 1, `y ${vorher.y} → ${nachher.y}, Höhe ${vorher.height} → ${nachher.height}`);
    return ctx;
  },

  // 1.4: dieselbe Meldung zweimal: kurz vor dem Ausblenden und mitten darin.
  meldung: async (g) => {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    await s.goto(`${BASIS}/?bereich=videos&ansicht=profile`); const zahl = text(s, 'Beiträge'); await zahl.waitFor({ timeout: 30000 });
    const m = s.getByTestId('meldung');
    for (const abstand of [1500, 2090]) {
      await bis(async () => !(await m.count())); await s.waitForTimeout(500);
      // Im Browser getaktet: Zwischen Tipp und Messung liegt sonst die Laufzeit des Prüfprogramms.
      const dauer = await zahl.evaluate(async (e, abstand) => {
        const warte = (ms) => new Promise((r) => setTimeout(r, ms));
        const weg = () => !document.querySelector('[data-testid="meldung"]');
        e.click(); await warte(abstand); if (weg()) return -1;
        e.click(); const t = performance.now(); await warte(60);
        while (!weg() && performance.now() - t < 6000) await warte(20);
        return Math.round(performance.now() - t);
      }, abstand);
      pruefe(`Zweite gleiche Meldung nach ${abstand} ms bleibt volle 2 s`, dauer >= 1950 && dauer < 3000, `${dauer} ms`); console.log(`       stand ${dauer} ms`);
    }
    await zahl.click(); await s.waitForTimeout(400); await A.bilder(`klein1-meldung-${g}`);
    return ctx;
  },
};
A.laufen(GRUPPEN);
