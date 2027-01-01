/**
 * OF Allein 25: Wie schnell steht ein langes Unterthema im Browser am Ende, und bleibt es dabei nie leer?
 * Stufen abwechselnd im selben Fenster: STUFEN="10/50/10 50/50/10" (Zeilen je Schritt / Pause / Anfang). MAL=6 GROESSE=handy|desktop BREMSE=1|4.
 * Nur zum Messen. Die Stufen wirkten über einen Messeinbau in ChatDetailScreen (localStorage mb/up/ini), der wieder entfernt ist; ohne ihn misst jede Stufe den eingebauten Stand. cwd = <worktree>/app.
 */
const { randomUUID } = require('node:crypto'), path = require('node:path');
const A = require(path.join(process.cwd(), 'test/expo-web-adapter.cjs')); const { id, BASIS, KONTO, sql } = A, ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const g = process.env.GROESSE || 'handy', BREMSE = Number(process.env.BREMSE || 1), STUFEN = (process.env.STUFEN || '10/50/10').split(' ');
    const lage = (s) => s.evaluate(() => {
      const sicht = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].filter((e) => e.offsetParent).pop(); const f = sicht('chat-eingabe')?.getBoundingClientRect(), k = sicht('chat-kopf')?.getBoundingClientRect(); if (!f || !k) return null;
      // Rollbehälter über die Mitte suchen, auch wenn keine Zeile gezeichnet ist; die Daten stehen in den Eigenschaften der Liste.
      const r0 = [...document.querySelectorAll('div')].filter((e) => { if (!e.offsetParent || !/auto|scroll/.test(getComputedStyle(e).overflowY)) return false; const r = e.getBoundingClientRect(); return r.top >= k.bottom - 5 && r.bottom <= f.top + 60 && r.height > 200 && Math.abs(r.left - k.left) < 40; }); 
      const e = r0.sort((a, b) => b.scrollHeight - a.scrollHeight)[0]; if (!e) return { ohneListe: true };
      let fib = e[Object.keys(e).find((x) => x.startsWith('__reactFiber$'))], data = null; while (fib && !data) { const p = fib.memoizedProps; if (Array.isArray(p?.data) && p.renderItem) data = p.data; fib = fib.return; }
      const z = [...e.querySelectorAll('[data-testid^="nachricht-"]')], nr = z.map((x) => (data ?? []).findIndex((m) => 'nachricht-' + m.id === x.dataset.testid)).filter((n) => n >= 0).sort((a, b) => a - b); const b = e.getBoundingClientRect();
      return { da: z.filter((x) => { const r = x.getBoundingClientRect(); return r.bottom > b.top && r.top < b.bottom; }).length, gezeichnet: z.length, erste: nr[0] ?? null, letzte: nr.at(-1) ?? null, geladen: data?.length ?? null, top: Math.round(e.scrollTop), hoehe: e.scrollHeight, fenster: e.clientHeight, rest: Math.round(e.scrollHeight - e.scrollTop - e.clientHeight) };
    });

(async () => {
  await A.starten(); const COMM = randomUUID(), K = randomUUID(), erg = Object.fromEntries(STUFEN.map((x) => [x, { zeiten: [], leer: 0, nichtDa: 0, ruck: [] }]));
  try {
    await sql(`insert into communities(id,name,created_by) values('${COMM}','Lang ${COMM.slice(0, 5)}','${DU}') returning id`); await sql(`insert into community_members(community_id,user_id) values('${COMM}','${ICH}'),('${COMM}','${DU}') on conflict do nothing returning user_id`);
    await sql(`insert into community_channels(id,community_id,name,slug) values('${K}','${COMM}','runde','runde') returning id`);
    await sql(`insert into community_channel_messages(channel_id,sender_id,text,created_at) select '${K}','${DU}','Z'||i||repeat(' Wort', (i*37)%60), now()-(i||' minutes')::interval from generate_series(1,520) i returning id`);
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s); const cdp = await ctx.newCDPSession(s);
    for (let i = 0; i < Number(process.env.MAL || 6); i++) for (const st of (i % 2 ? [...STUFEN].reverse() : STUFEN)) {
      const [mb, up, ini] = st.split('/'), e = erg[st]; if (up) await s.evaluate(([a, b, c]) => { localStorage.mb = a; localStorage.up = b; localStorage.ini = c; }, [mb, up, ini]);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await s.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(s); await id(s, 'community-' + COMM).click(); await id(s, 'unterthema-' + K).waitFor();
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: BREMSE }); await id(s, 'unterthema-' + K).click(); await id(s, 'chat-eingabe').waitFor(); const ab = Date.now(); let ruhe = null, leerAb = null, leerMax = 0, war = false;
      while (Date.now() - ab < 12000) {
        const l = await lage(s), t = Date.now() - ab; if (l?.da) war = true;
        if (war && l?.geladen && !l.da) { leerAb ??= t; leerMax = Math.max(leerMax, t - leerAb); } else leerAb = null;
        if (l?.da && l.rest < 60 && l.letzte === l.geladen - 1 && l.geladen > 400) { ruhe ??= t; if (t - ruhe > 1500) break; } else ruhe = null;
        await s.waitForTimeout(60);
      }
      if (ruhe === null) e.nichtDa++; else e.zeiten.push(ruhe); if (leerMax > 150) e.leer++;
    }
  } finally { await sql(`delete from communities where id='${COMM}' returning id`); }
  for (const [n, e] of Object.entries(erg)) { const z = e.zeiten.sort((a, b) => a - b); console.log(`${g} Bremse ${BREMSE} ${n.padEnd(10)} Median ${z[z.length >> 1]} ms, ${z[0]}–${z.at(-1)}, n ${z.length}, leer ${e.leer}, nicht am Ende ${e.nichtDa}`); }
  await A.beenden(); process.exit(0);
})().catch(async (e) => { console.log('ABBRUCH', g, e.message.slice(0, 500)); await A.beenden().catch(() => {}); process.exit(1); });
