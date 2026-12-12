/*
 * E16-10 Simulator-Aufbau: Einzelchat Partner ↔ Prüfkonto (Kontenpool) mit
 * fremdem 6-MB-Foto, fremdem Video und eigenem großen Foto. Bleibt stehen,
 * bis `node test/_e16_10_aufbau.js weg` aufräumt (Zustand in ZUSTAND).
 *
 *   SUPABASE_TOKEN=… ZIEL=http://localhost:3310/ node test/_e16_10_aufbau.js [weg]
 */
const KONTENPOOL = require('./_kontenpool').konten();
const { pruefAnmelden } = require('./_anmelden');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');
const { frage } = require('./_aufraeumen');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');

process.loadEnvFile(path.join(__dirname, '../.env.local'));
const ZIEL = (process.env.ZIEL || 'http://localhost:3000/').replace(/\/?$/, '/');
const ZUSTAND = path.join(os.tmpdir(), 'e16-10-aufbau.json');
const sql = (t) => `'${String(t).replace(/'/g, "''")}'`;

async function anmelden(email, passwort, id) {
  const client = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await pruefAnmelden(client, { email, password: passwort });
  if (error || data.user?.id !== id) throw new Error(`${email}: ${error?.message || 'falsches Konto'}`);
  return { client, id, token: data.session.access_token };
}
async function api(pfad, konto, optionen = {}) {
  const res = await fetch(new URL(pfad, ZIEL), { ...optionen, headers: { Authorization: 'Bearer ' + konto.token, ...(optionen.headers || {}) } });
  return res.json().catch(() => ({}));
}

(async () => {
  const p = await anmelden(KONTENPOOL.pruef, PRUEFKONTO_PASS, KONTENPOOL.pruefId);
  const t = await anmelden(KONTENPOOL.partner, TESTKONTO_PASS, KONTENPOOL.partnerId);
  if (process.argv[2] === 'weg') {
    const z = JSON.parse(fs.readFileSync(ZUSTAND, 'utf8'));
    // Erst den Chat (Nachrichten fallen mit), sonst verweigert medium_loeschrecht das Löschen der noch referenzierten Dateien.
    await frage(`delete from public.chats where id = ${sql(z.chatId)} and name = 'Prüflauf E16-10';`);
    for (const { wer, pfad } of z.pfade) await api('/api/medien/loeschen', wer === 'p' ? p : t, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pfad }) });
    await frage(`delete from public.user_settings where user_id = ${sql(p.id)} and schluessel in ('autoDownloadFotos','autoDownloadVideos','autoDownloadGrenze','medienqualitaet','datensparen');`);
    const rest = await frage(`select count(*)::int as n from public.medien_objekte where pfad in (${z.pfade.map((x) => sql(x.pfad)).join(',')})`);
    console.log('aufgeräumt, Restdateien', rest?.[0]?.n);
    fs.rmSync(ZUSTAND);
    return;
  }
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'e16-10-'));
  const f = (n) => path.join(ordner, n);
  const ff = (args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);
  ff(['-f', 'lavfi', '-i', 'nullsrc=s=3000x2250,geq=random(1)*255:random(1)*255:random(1)*255', '-frames:v', '1', '-q:v', '3', f('gross.jpg')]);
  ff(['-f', 'lavfi', '-i', 'nullsrc=s=2900x2175,geq=random(1)*255:random(1)*255:random(1)*255', '-frames:v', '1', '-q:v', '3', f('gross2.jpg')]);
  ff(['-f', 'lavfi', '-i', 'testsrc=s=640x360:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', f('klein.mp4')]);
  const angelegt = await frage(`insert into public.chats (name, is_group, bereich, created_by)
    select 'Prüflauf E16-10', false, 'messenger', ${sql(t.id)}
    where public.ist_testkonto(${sql(t.id)}) and public.ist_testkonto(${sql(p.id)}) returning id;`);
  const chatId = angelegt[0].id;
  await frage(`insert into public.chat_members (chat_id, user_id) values (${sql(chatId)}, ${sql(t.id)}), (${sql(chatId)}, ${sql(p.id)});`);
  const pfade = [];
  const nachrichten = {};
  for (const [name, wer, datei, typ, art] of [['fremdFoto', 't', 'gross.jpg', 'image/jpeg', 'image'], ['fremdVideo', 't', 'klein.mp4', 'video/mp4', 'video'], ['eigenGross', 'p', 'gross2.jpg', 'image/jpeg', 'image']]) {
    const konto = wer === 'p' ? p : t;
    const hoch = await api('/api/hochladen/datei?ordner=messages', konto, { method: 'POST', headers: { 'Content-Type': typ }, body: fs.readFileSync(f(datei)) });
    if (!hoch.ok) throw new Error(JSON.stringify(hoch));
    pfade.push({ wer, pfad: hoch.pfad });
    const { data, error } = await konto.client.from('messages').insert({ chat_id: chatId, sender_id: konto.id, text: '', media_url: hoch.url, media_type: art }).select('id').single();
    if (error) throw error;
    nachrichten[name] = { id: data.id, pfad: hoch.pfad, bytes: fs.statSync(f(datei)).size };
  }
  fs.writeFileSync(ZUSTAND, JSON.stringify({ chatId, pfade, nachrichten }, null, 2));
  console.log(JSON.stringify({ chatId, nachrichten }, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
