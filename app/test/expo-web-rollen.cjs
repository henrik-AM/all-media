#!/usr/bin/env node
/**
 * Rollen im langen Chat: Wer hochrollt, wird nicht ans Ende gezogen; wer unten steht, folgt.
 *   npm run test:expo-web-rollen   (GROESSE=handy|desktop)
 */
const A = require('./expo-web-adapter.cjs');
const { id, BASIS, pruefe, warteAuf } = A;

A.laufen({
  /** Wer von Hand hochgerollt hat, wird nicht ans Ende gezogen: nicht beim Nachmessen, nicht durch neue Nachrichten. */
  async lesen(g) {
    const { sql, KONTO } = A, ICH = KONTO.pruef.id, DU = KONTO.partner.id, G = require('node:crypto').randomUUID();
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    const ort = () => s.evaluate(() => { const z = [...document.querySelectorAll('[data-testid^="nachricht-"]')].filter((e) => e.offsetParent); let e = z[0]; while (e && !(e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; return e ? Math.round(e.scrollHeight - e.scrollTop - e.clientHeight) : -1; });
    const neu = (t) => sql(`insert into messages(chat_id,sender_id,text,created_at) values('${G}','${DU}','${t}',now()) returning id`);
    const rad = async (dy) => { const v = s.viewportSize(); await s.mouse.move(v.width / 2 + (g === 'desktop' ? 200 : 0), v.height / 2); await s.mouse.wheel(0, dy); await s.waitForTimeout(120); };
    try {
      await sql(`insert into chats(id,is_group,name,created_by) values('${G}',true,'Lesen ${G.slice(0, 5)}','${ICH}') returning id`);
      await sql(`insert into chat_members(chat_id,user_id) values('${G}','${ICH}'),('${G}','${DU}') on conflict do nothing returning chat_id`);
      await sql(`insert into messages(chat_id,sender_id,text,created_at) select '${G}','${DU}','Z'||i||repeat(' Wort', (i*37)%90), now()-(i||' minutes')::interval from generate_series(1,400) i returning id`);
      await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + G).click(); await id(s, 'chat-eingabe').waitFor();
      pruefe('Beim Öffnen steht die Liste am Ende', !!(await warteAuf(async () => (await s.locator('[data-testid^="nachricht-"]').count()) > 5 && (await ort()) < 60)), await ort());
      const spur = []; let sprung = 0, davor = await ort();
      for (let i = 0; i < 40; i++) { await rad(-400); const jetzt = await ort(); spur.push(jetzt); if (jetzt < davor - 800) sprung++; davor = jetzt; }
      pruefe('Hochrollen: keine Bewegung zurück ans Ende', !sprung && davor > 5000, `${sprung} Sprünge: ${spur.join(' ')}`);
      const vor = await ort(); await neu('Neu von unten'); await s.waitForTimeout(6000);
      pruefe('Neue Nachricht: Wer oben liest, bleibt oben', (await ort()) > vor - 800, `${vor} → ${await ort()}`);
      await id(s, 'chat-eingabe').fill('Von mir'); await id(s, 'chat-senden').click();
      pruefe('Eigenes Senden führt ans Ende', !!(await warteAuf(async () => (await ort()) < 60, 15000)), await ort());
      await neu('Danach von dir'); await s.getByText('Danach von dir', { exact: true }).last().waitFor({ timeout: 15000 }); 
      const folgt = []; for (let i = 0; i < 25; i++) { folgt.push(await ort()); await s.waitForTimeout(200); }
      pruefe('Wer am Ende steht, folgt neuen Nachrichten', folgt.at(-1) < 60, folgt.join(' '));
      await rad(-300); for (let i = 0; i < 6; i++) await rad(3000);
      await neu('Wieder unten'); await s.getByText('Wieder unten', { exact: true }).last().waitFor({ timeout: 15000 });
      pruefe('Zurück ans Ende gerollt: folgt wieder', !!(await warteAuf(async () => (await ort()) < 60, 5000)), await ort());
      return ctx;
    } finally { await sql(`delete from chats where id='${G}' returning id`); }
  },
});
