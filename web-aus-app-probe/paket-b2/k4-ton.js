// Punkt 4: Nachrichtenton im Browser (lib/toene.ts, expo-audio). Web öffnet den Testpaar-Chat, @test schreibt
// eine Nachricht hinein, gemessen wird jedes play() der Seite. Die Nachricht wird danach gelöscht.
const { mit, env, WT, BILDER } = require('./cdp');
const { createClient } = require(WT + '/app/node_modules/@supabase/supabase-js');
const { pruefAnmelden } = require(WT + '/app/test/_anmelden');
const CHAT = '5fd52e5d-1c07-4004-bd29-9ca3359a25dd';
mit(async (p) => {
  await p.addInitScript(() => {
    window.__spiel = [];
    const alt = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const r = alt.call(this); const e = { src: (this.currentSrc || this.src || '').slice(-40), ok: null };
      window.__spiel.push(e); Promise.resolve(r).then(() => { e.ok = true; }, (f) => { e.ok = String(f && f.name); });
      return r;
    };
  });
  const c = createClient(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: an, error } = await pruefAnmelden(c, { email: 'test@all-media.app', password: env.AM_TESTKONTO_PASS });
  if (error) throw new Error(error.message);
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.getByPlaceholder(/Suche hier nach deinen Chats/).waitFor({ timeout: 60000 });
  await p.getByPlaceholder(/Suche hier nach deinen Chats/).fill('Test Nutzer'); await p.waitForTimeout(1500);
  await p.getByText('Test Nutzer', { exact: true }).first().click(); await p.waitForTimeout(5000);
  const { data: n, error: eN } = await c.from('messages').insert({ chat_id: CHAT, sender_id: an.user.id, text: 'Tonprobe B2' }).select('id').single();
  console.log('GESENDET', !!n, eN ? eN.message : '');
  await p.waitForTimeout(8000);
  await p.screenshot({ path: BILDER + '/55-ton-chat.png' });
  console.log('PLAY', JSON.stringify(await p.evaluate(() => window.__spiel)));
  if (n) { await c.from('messages').delete().eq('id', n.id); const { data: r } = await c.from('messages').select('id').eq('id', n.id); console.log('GELÖSCHT', !r || !r.length); }
});
