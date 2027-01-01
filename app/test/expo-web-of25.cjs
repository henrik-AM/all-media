#!/usr/bin/env node
/**
 * OF Allein 25: Die angetippte Profilkachel steht im Feed oben und bleibt dort, auch wenn die Personenvorschläge
 * darüber erst später laden; wer selbst rollt, wird nicht zurückgeholt. Dazu Reels und das lange Unterthema.
 *   npm run test:expo-web-of25   (GROESSE=handy|desktop NUR=kachel,reel,lang)
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, BASIS, KONTO, sql, pruefe, warteAuf } = A, ICH = KONTO.pruef.id, DU = KONTO.partner.id;

/** Beiträge anlegen, das Profil öffnen; Vorschläge kommen `spaet` ms später. */
async function profil(g, kind, spaet) {
  const wort = `OF25 ${kind} ${g} ${randomUUID().slice(0, 5)}`, ctx = await A.fenster(g), s = await ctx.newPage(); let vorschlaege = 0;
  const ids = (await sql(`with n as (insert into posts(user_id,kind,description,created_at) select '${DU}','${kind}','${wort} '||i||repeat(' und noch ein Satz dazu', (i*7)%12), now()-(i||' minutes')::interval from generate_series(1,18) i returning id, created_at) select id from n order by created_at desc`)).map((x) => x.id);
  await ctx.route('**/rpc/personen_vorschlaege', async (r) => { await new Promise((ok) => setTimeout(ok, spaet)); vorschlaege++; return r.continue().catch(() => {}); });
  await A.anmelden(s); await id(s, 'bereich-videos').click(); await id(s, 'ansicht-search').click(); await id(s, 'suche-feld').fill(KONTO.partner.handle.replace('@', ''));
  await s.getByText('@' + KONTO.partner.handle.replace('@', ''), { exact: true }).filter({ visible: true }).last().click(); await id(s, 'profil-folgen').waitFor();
  return { ctx, s, ids, zahl: () => vorschlaege, weg: () => sql(`delete from posts where user_id='${DU}' and description like '${wort}%' returning id`) };
}
const oben = async (s, kennung) => { const b = await s.getByTestId(kennung).last().boundingBox().catch(() => null); return b ? Math.round(b.y) : null; };

A.laufen({
  async kachel(g) {
    const p = await profil(g, 'post', 3000), { s, ids } = p, H = s.viewportSize().height;
    try {
      for (const n of [2, 9, 17, 5]) {
        const da = p.zahl(); await id(s, 'profil-kachel-' + ids[n]).click(); const k = 'beitrag-mehr-' + ids[n];
        pruefe(`Kachel ${n + 1}: Der Beitrag steht oben`, !!(await warteAuf(async () => { const y = await oben(s, k); return y !== null && y < H * 0.35 && y >= 0; }, 5000)), await oben(s, k));
        const kam = await warteAuf(async () => p.zahl() > da, 6000); await s.waitForTimeout(1500); const y = await oben(s, k);
        pruefe(`Kachel ${n + 1}: Vorschläge kamen später, der Beitrag steht noch oben`, kam && y !== null && y < H * 0.35 && y >= 0, `kam ${kam}, y ${y}`);
        if (n === 5) await s.screenshot({ path: `${process.env.BILDER || A.WURZEL + '/pruefstand/expo-web'}/of25-kachel-${g}.png` });
        await id(s, 'feed-zurueck').click(); await id(s, 'profil-kachel-' + ids[0]).waitFor();
      }
      // „Gefällt mir“ vor den Vorschlägen ist kein Rollen: Der Beitrag bleibt oben.
      { const d = p.zahl(), k = 'beitrag-mehr-' + ids[9]; await id(s, 'profil-kachel-' + ids[9]).click(); await warteAuf(async () => (await oben(s, k)) !== null && (await oben(s, k)) < H * 0.35, 5000); await id(s, 'beitrag-like-' + ids[9]).click(); await s.keyboard.press('Tab'); const vorher = p.zahl() === d; await warteAuf(async () => p.zahl() > d, 6000); await s.waitForTimeout(1500); const y = await oben(s, k);
        pruefe('Gefällt mir vor den Vorschlägen: Der Beitrag bleibt oben', vorher && y !== null && y >= 0 && y < H * 0.35, `y ${y}, vorher ${vorher}`); await id(s, 'feed-zurueck').click(); await id(s, 'profil-kachel-' + ids[0]).waitFor(); }
      // Rad vor den Vorschlägen: Danach springt nichts zurück.
      const da = p.zahl(); await id(s, 'profil-kachel-' + ids[9]).click(); const k = 'beitrag-mehr-' + ids[9]; await warteAuf(async () => (await oben(s, k)) !== null && (await oben(s, k)) < H * 0.35, 5000); await s.waitForTimeout(500);
      const v = s.viewportSize(); await s.mouse.move(v.width / 2, v.height / 2); await s.mouse.wheel(0, -350); await s.waitForTimeout(300); const vor = await oben(s, k);
      const nochNicht = p.zahl() === da; await warteAuf(async () => p.zahl() > da, 6000); await s.waitForTimeout(1500); const nach = await oben(s, k);
      pruefe('Mit dem Rad gerollt, bevor die Vorschläge kamen: kein Zurückspringen', nochNicht && vor > 250 && (nach === null || nach >= vor - 20), `${vor} → ${nach}, vorher ${nochNicht}`);
      return p.ctx;
    } finally { await p.weg(); }
  },
  async reel(g) {
    const p = await profil(g, 'reel', 0), { s, ids } = p;
    try {
      for (const n of [2, 9, 17]) {
        await id(s, 'profil-kachel-' + ids[n]).click(); const k = 'video-mehr-' + ids[n], H = s.viewportSize().height;
        const steht = async () => { const y = await oben(s, k); return y !== null && y > 0 && y < H; }; await warteAuf(steht, 5000); await s.waitForTimeout(1200);
        pruefe(`Reel ${n + 1}: steht im Bild und bleibt`, await steht(), await oben(s, k)); await id(s, 'feed-zurueck').click(); await id(s, 'profil-kachel-' + ids[0]).waitFor();
      }
      return p.ctx;
    } finally { await p.weg(); }
  },
  /** Früher 2,6 s, jetzt rund 1 s bis zum Ende; die Grenze lässt Luft für einen beschäftigten Rechner. */
  async lang(g) {
    const COMM = randomUUID(), K = randomUUID(), ctx = await A.fenster(g), s = await ctx.newPage();
    try {
      await sql(`insert into communities(id,name,created_by) values('${COMM}','Lang ${COMM.slice(0, 5)}','${DU}') returning id`); await sql(`insert into community_members(community_id,user_id) values('${COMM}','${ICH}'),('${COMM}','${DU}') on conflict do nothing returning user_id`);
      await sql(`insert into community_channels(id,community_id,name,slug) values('${K}','${COMM}','runde','runde') returning id`);
      const zeilen = await sql(`with n as (insert into community_channel_messages(channel_id,sender_id,text,created_at) select '${K}','${DU}','Z'||i||repeat(' Wort', (i*37)%60), now()-(i||' minutes')::interval from generate_series(1,520) i returning id, created_at) select id from n order by created_at desc limit 1`);
      await A.anmelden(s); const zeiten = [];
      for (let i = 0; i < 5; i++) {
        await s.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(s); await id(s, 'community-' + COMM).click(); await id(s, 'unterthema-' + K).click(); await id(s, 'chat-eingabe').waitFor(); const ab = Date.now();
        const da = async () => { const b = await s.getByTestId('nachricht-' + zeilen[0].id).last().boundingBox({ timeout: 50 }).catch(() => null), f = await id(s, 'chat-eingabe').boundingBox(); return !!b && b.y + b.height <= f.y + 5 && b.y + b.height > f.y - 160; };
        zeiten.push((await warteAuf(da, 12000)) ? Date.now() - ab : 99999); await s.waitForTimeout(700); if (!(await da())) zeiten[i] = 99999;
      }
      let langsam = true; await ctx.route('**/rest/v1/community_channel_messages?**', async (r) => { if (langsam) await new Promise((ok) => setTimeout(ok, 2000)); return r.continue().catch(() => {}); });
      await s.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(s); await id(s, 'community-' + COMM).click(); await id(s, 'unterthema-' + K).click(); await id(s, 'chat-eingabe').waitFor(); await s.waitForTimeout(400);
      const zeigt = await id(s, 'verlauf-laedt').isVisible().catch(() => false); await s.getByTestId('nachricht-' + zeilen[0].id).last().waitFor({ timeout: 12000 }); langsam = false; pruefe('Langsamer Server: Ladeanzeige statt leerer Fläche, danach weg', zeigt && !(await id(s, 'verlauf-laedt').isVisible().catch(() => false)), `zeigt ${zeigt}`);
      let aus = true; await ctx.route('**/rest/v1/community_channel_messages?**', (r) => (aus ? r.abort() : r.fallback()));
      await s.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(s); await id(s, 'community-' + COMM).click(); await id(s, 'unterthema-' + K).click(); await id(s, 'verlauf-nochmal').waitFor({ timeout: 15000 });
      if (process.env.BILDER) await s.screenshot({ path: `${process.env.BILDER}/of25-fehler-${g}.png` });
      aus = false; await id(s, 'verlauf-nochmal').click({ timeout: 2000 }).catch(() => {}); const kam = await s.getByTestId('nachricht-' + zeilen[0].id).last().waitFor({ timeout: 12000 }).then(() => true, () => false); pruefe('Ohne Netz: Meldung mit „Erneut versuchen“, danach der Verlauf', kam && !(await id(s, 'verlauf-fehler').isVisible().catch(() => false)));
      zeiten.sort((a, b) => a - b); pruefe('Langes Unterthema: fünfmal am Ende, Median unter 2 s', zeiten[2] < 2000 && zeiten[4] < 99999, zeiten.join(' ')); console.log('  ' + zeiten.join(' '));
      return ctx;
    } finally { await sql(`delete from communities where id='${COMM}' returning id`); }
  },
});
