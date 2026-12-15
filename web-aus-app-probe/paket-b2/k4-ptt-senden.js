// Punkt 4: Push-to-Talk wirklich senden. @prueflauf legt eine eigene Prüfcommunity mit einem Unterthema an
// (nur dieses Konto ist Mitglied), spricht im Browser 3 s (Fake-Mikrofon), prüft ptt_messages + Datei
// (Typ/Codec) und räumt die Community wieder ab. OHNE_CSP=1: ohne Live-CSP.
const fs = require('fs');
const { mit, env, WT, BILDER } = require('./cdp');
const { createClient } = require(WT + '/app/node_modules/@supabase/supabase-js');
const { pruefAnmelden } = require(WT + '/app/test/_anmelden');
mit(async (p) => {
  const c = createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: an, error: eAn } = await pruefAnmelden(c, { email: 'all.media.prueflauf@web.de', password: env.AM_PRUEFKONTO_PASS });
  if (eAn) throw new Error('Anmeldung: ' + eAn.message);
  const ich = an.user.id;
  const name = 'Prüfcommunity B2 PTT ' + Date.now();
  const { data: com } = await c.from('communities').insert({ name, topic: 'Prüflauf', visibility: 'private', created_by: ich }).select().single().throwOnError();
  try {
    const { data: m } = await c.from('community_members').select('user_id').eq('community_id', com.id).eq('user_id', ich).maybeSingle();
    if (!m) await c.from('community_members').insert({ community_id: com.id, user_id: ich }).throwOnError();
    const { data: k } = await c.from('community_channels').insert({ community_id: com.id, slug: 'pttprobe', name: 'pttprobe', topics: [] }).select('id').single().throwOnError();
    await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(8000);
    await p.getByText('Communitys', { exact: true }).last().click(); await p.waitForTimeout(4000);
    await p.getByText(name, { exact: true }).first().click(); await p.waitForTimeout(4000);
    await p.getByText('pttprobe').first().click(); await p.waitForTimeout(5000);
    await p.screenshot({ path: BILDER + '/51-ptt-kanal.png' });
    const knopf = p.locator('[aria-label="Push to Talk"]').first();
    const box = await knopf.boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down();
    await p.waitForTimeout(3500); await p.screenshot({ path: BILDER + '/52-ptt-spricht.png' });
    await p.mouse.up(); await p.waitForTimeout(8000);
    await p.screenshot({ path: BILDER + '/53-ptt-gesendet.png' });
    const meldung = (await p.innerText('body')).match(/Push-to-Talk gesendet|Die Aufnahme ging nicht raus|Die Aufnahme ließ sich nicht starten|Zu kurz[^\n]*|ging nicht durch/);
    console.log('MELDUNG', meldung ? meldung[0] : 'keine');
    const { data: z } = await c.from('ptt_messages').select('id, audio_url, dauer').eq('community_id', com.id);
    console.log('ZEILEN', JSON.stringify((z || []).map(r => ({ dauer: r.dauer, url: (r.audio_url || '').replace(/\?.*/, '').slice(-60) }))));
    // Verlauf öffnen und abspielen (PttVerlaufSheet, expo-audio im Web). Signierte Adresse kommt aus dem Audio-Element.
    const geholt = [];
    p.on('response', (r) => { if (/medien\.all-media\.app\/.*\.m4a/.test(r.url())) geholt.push(r.url()); });
    await p.getByText(/^Push to Talk ·/).first().click(); await p.waitForTimeout(4000);
    await p.locator('[aria-label^="Abspielen:"]').first().click(); await p.waitForTimeout(2500);
    await p.screenshot({ path: BILDER + '/54-ptt-verlauf.png' });
    const spielt = await p.evaluate(() => [...document.querySelectorAll('audio')].map(a => ({ t: Math.round(a.currentTime * 10) / 10, paused: a.paused, err: a.error && a.error.code, src: a.currentSrc })));
    console.log('ABSPIELEN', JSON.stringify(spielt.map(({ src, ...r }) => r)), '| Pause-Knopf:', await p.locator('[aria-label^="Pause:"]').count());
    const quelle = (spielt.find(a => a.src) || {}).src || geholt[0];
    if (quelle) {
      const r = await fetch(quelle); const b = Buffer.from(await r.arrayBuffer());
      fs.writeFileSync(__dirname + '/downloads/ptt-web.m4a', b);
      console.log('DATEI', r.status, r.headers.get('content-type'), b.length, b.slice(4, 12).toString());
    }
    if (false) {
      const roh = z[0].audio_url;
      const url = /^https?:/.test(roh) ? roh : null;
      const signiert = url || (await p.evaluate(async () => null));
      if (signiert) {
        const r = await fetch(signiert); const b = Buffer.from(await r.arrayBuffer());
        fs.writeFileSync(__dirname + '/downloads/ptt-web.m4a', b);
        console.log('DATEI', r.status, r.headers.get('content-type'), b.length, b.slice(4, 12).toString());
      }
    }
  } finally {
    await c.from('communities').delete().eq('id', com.id);
    const { data: rest } = await c.from('communities').select('id').eq('id', com.id);
    console.log('AUFGERÄUMT', !rest || rest.length === 0);
  }
});
