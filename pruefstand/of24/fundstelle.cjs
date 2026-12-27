// Messung OF Allein 24: Bleibt der Treffer stehen, wenn eine Nachricht kommt? Mehrere Runden mit Verlauf der Stelle.
//   RUNDEN=8 PAUSEN=0,300,900 GROESSE=desktop … node ../pruefstand/of24/fundstelle.cjs
const { randomUUID } = require('node:crypto');
const A = require('../../app/test/expo-web-adapter.cjs');
const { id, KONTO, BASIS, sql, warteAuf } = A; const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const GEDULD = Number(process.env.GEDULD || 20000), DAUER = Number(process.env.DAUER || 8000); const RUNDEN = Number(process.env.RUNDEN || 6), PAUSEN = (process.env.PAUSEN || '0').split(',').map(Number);
const lage = (s, m) => s.evaluate((m) => {
  const e = [...document.querySelectorAll(`[data-testid="nachricht-${m}"]`)].pop(); if (!e) return { da: false };
  const r = e.getBoundingClientRect(); let l = e; while (l && !(l.scrollHeight > l.clientHeight + 50 && getComputedStyle(l).overflowY !== 'visible')) l = l.parentElement;
  return { da: true, im: r.height > 0 && r.top >= 40 && r.bottom <= innerHeight - 20, y: Math.round(r.top), st: Math.round(l?.scrollTop), sh: l?.scrollHeight };
}, m);
(async () => {
  await A.starten(); let weg = 0, n = 0, spaet = 0;
  for (const g of (process.env.GROESSE || 'desktop').split(',')) {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    if (process.env.LAUT) { const t = Date.now(); s.on('response', (r) => /rest\/v1\/(rpc|messages|community)/.test(r.url()) && console.log('  net', Date.now() - t, r.status(), decodeURIComponent(r.url().split('/rest/v1/')[1]).slice(0, 60) + '…' + decodeURIComponent(r.url()).slice(-170))); s.on('requestfailed', (r) => console.log('  net FEHL', r.url().slice(0, 200), r.failure()?.errorText)); s.on('console', (m) => ['warning', 'error'].includes(m.type()) && console.log('  konsole', m.text().slice(0, 300))); }
    for (let r = 0; r < RUNDEN; r++) {
      const C = randomUUID(), name = 'Fundstelle ' + C.slice(0, 6), pause = PAUSEN[r % PAUSEN.length];
      try {
        await sql(`insert into chats(id,is_group,name,created_by) values('${C}',true,'${name}','${ICH}') returning id`);
        await sql(`insert into chat_members(chat_id,user_id) values('${C}','${ICH}'),('${C}','${DU}') on conflict do nothing returning chat_id`);
        const nad = await sql(`with neu as (insert into messages(chat_id,sender_id,text,created_at) select '${C}','${DU}', case when i % 100 = 0 then 'Hier ist die Nadel Nummer '||i else 'Heu '||i||repeat(' noch mehr Heu', i % 7) end, now() - (i||' minutes')::interval - interval '10 minutes' from generate_series(1,1210) i returning id, created_at, text) select id from neu where text like '%Nadel%' order by created_at desc`);
        await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await A.chatOeffnen(s, name);
        await id(s, 'chat-kopf-name').click(); await id(s, 'info-liste').waitFor();
        await s.getByText('Suchen', { exact: true }).filter({ visible: true }).last().click(); await id(s, 'liste-suche').fill('NADEL');
        await s.getByTestId('liste-nachricht').filter({ hasText: process.env.KURZ ? 'Nadel Nummer 500' : 'Nadel Nummer 1000' }).last().click({ timeout: GEDULD + 5000 });
        const im = async (k) => { if (!(await warteAuf(async () => (await id(s, 'chat-suche-stand').textContent().catch(() => '')) === `${k + 1} von 12` && (await lage(s, nad[k].id)).im, GEDULD))) throw new Error('Treffer ' + (k + 1) + ' kam nicht ins Bild'); };
        if (process.env.KURZ) await im(4); else {
        await im(9); for (let i = 10; i < 12; i++) { await id(s, 'chat-suche-hoch').click(); await im(i); }
        for (let i = 10; i >= 0; i--) { await id(s, 'chat-suche-runter').click(); await im(i); }
        for (let i = 1; i < 5; i++) { await id(s, 'chat-suche-hoch').click(); await im(i); }
        }
        await s.waitForTimeout(pause); await s.evaluate(() => { globalThis.__fs = []; globalThis.__t0 = Math.round(performance.now()); });
        await sql(`insert into messages(chat_id,sender_id,text) values('${C}','${DU}','ganz neu') returning id`);
        const t0 = Date.now(), v = []; let neu = null, ausAb = null; const aus = []; let letzte = '', bei65 = null;
        while (Date.now() - t0 < DAUER) { const l = await lage(s, nad[4].id), k = JSON.stringify(l); if (k !== letzte) { v.push(`${Date.now() - t0}:${l.da ? `${l.im ? '' : 'AUS '}y${l.y} st${l.st} sh${l.sh}` : 'NICHT GEZEICHNET'}`); letzte = k; } if (neu === null && await s.getByText('ganz neu').count()) neu = Date.now() - t0; if (!l.im && ausAb === null) ausAb = Date.now() - t0; if (l.im && ausAb !== null) { aus.push(`${ausAb}–${Date.now() - t0}`); ausAb = null; } if (bei65 === null && Date.now() - t0 >= 6500) bei65 = l.im === true; await s.waitForTimeout(60); }
        const ende = (await lage(s, nad[4].id)).im === true; n++; if (!bei65) weg++; if (!ende) spaet++;
        console.log(`${g} Runde ${r + 1} Pause ${pause}: Nachricht da nach ${neu} ms, aus dem Bild [${aus.join(', ')}${ausAb !== null ? `, ab ${ausAb}` : ''}] · ${bei65 ? 'steht' : 'WEG'} · am Ende ${ende ? 'steht' : 'WEG'}\n   ${v.slice(0, 40).join(' | ')}`);
        console.log('   Wechsel ' + JSON.stringify(await s.evaluate((t) => globalThis.__fs.filter((x) => x[1] === 'wechsel' || x[1] === 'nachgesehen' || x[3] === -1).map((x) => [x[0] - t, ...x.slice(1)]), await s.evaluate(() => globalThis.__t0))));
        if (!bei65 || !ende || process.env.LAUT) console.log('   Spur ' + JSON.stringify(await s.evaluate(() => globalThis.__fs)));
      } catch (e) { console.log(`Runde ${r + 1} ABBRUCH ${String(e.message).split('\n').slice(0, 4).join(' ')}`); await A.bilder('fund-abbruch-' + r); }
      await sql(`delete from chats where id='${C}' returning id`);
    }
    await A.schliessen();
  }
  console.log(`ERGEBNIS weg nach 6,5 s: ${weg}/${n}, am Ende: ${spaet}/${n}`); await A.beenden(); process.exit(0);
})().catch(async (e) => { console.log('ABBRUCH', e.message); await A.beenden(); process.exit(2); });
