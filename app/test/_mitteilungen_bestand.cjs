const path = require('node:path');
const assert = require('node:assert/strict');
const { createClient } = require('@supabase/supabase-js');
const { aufraeumen, frage } = require('./_aufraeumen');
const { tokenHolen } = require('./_anmelden');
const { PRUEFKONTO_PASS, TESTKONTO_PASS } = require('./_testpasswoerter');
const { konten } = require('./_kontenpool');
const { testpaarSichern, testpaarLoesen, eigenesMedium } = require('./_testpaar');
const M = require('../../gemeinsam/mitteilungseinstellungen');
const { pruefId, partnerId, pruef, partner, partnerName, pruefHandle } = konten();
const dotenv = require('node:fs').readFileSync(path.join(__dirname, '../.env.local'), 'utf8');
const env = (key) => process.env[key] || dotenv.split('\n').find((l) => l.startsWith(key + '='))?.slice(key.length + 1);
const url = env('EXPO_PUBLIC_SUPABASE_URL');
const anon = env('EXPO_PUBLIC_SUPABASE_ANON_KEY');
const basis = process.env.ZIEL || 'http://127.0.0.1:3317';
const gruppeName = 'E16-7 Prüfgruppe';
const comName = 'E16-7 Prüfcommunity';
const keys = ['toene', 'vibration', 'vorschau', ...Object.keys(M.BEREICHE).flatMap((b) =>
  ['toene', 'vibration', 'vorschau'].map((a) => M.schluessel(a, b)))];
const api = (sitzung, ende, koerper) => fetch(basis + ende, {
  method: koerper !== undefined ? 'POST' : 'GET',
  headers: { Authorization: 'Bearer ' + sitzung.access_token, 'Content-Type': 'application/json' },
  ...(koerper !== undefined && { body: JSON.stringify(koerper) }),
}).then(async (r) => {
  const d = await r.json();
  if (!r.ok || d.ok === false) throw new Error(ende + ' · ' + (d.error || r.status));
  return d;
});
const client = async (mail, pass) => {
  const sitzung = await tokenHolen(mail, pass);
  const c = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + sitzung.access_token } },
  });
  return { c, sitzung, me: sitzung.user.id };
};
const db = async (builder) => {
  const { data } = await builder.throwOnError();
  return data;
};

async function aufbauen() {
  const [A, B] = await Promise.all([client(pruef, PRUEFKONTO_PASS), client(partner, TESTKONTO_PASS)]);
  assert.equal(A.me, pruefId);
  assert.equal(B.me, partnerId);
  const vorher = await db(A.c.from('user_settings').select('schluessel,wert').eq('user_id', A.me));
  const sichtVorher = await db(A.c.from('visibility_settings').select('*').eq('user_id', A.me).eq('bereich', 'ptt').maybeSingle());
  const ausVorher = await db(A.c.from('visibility_exceptions').select('*').eq('user_id', A.me).eq('bereich', 'ptt'));
  const cleanup = [];
  let gruppe, com, testChat, communityChat, medienPfad;
  const pruefbeitraege = [];
  const ende = async () => {
    for (const id of pruefbeitraege) await frage(`delete from public.posts where id='${id}' and user_id='${A.me}'`);
    if (communityChat) await frage(`delete from public.chats where id='${communityChat}' and created_by='${B.me}'`);
    if (gruppe) await frage(`delete from public.chats where id='${gruppe}' and created_by='${B.me}'`);
    if (com) await frage(`delete from public.communities where id='${com}' and created_by='${B.me}'`);
    if (medienPfad) await frage(`delete from public.medien_objekte where pfad='${medienPfad}' and owner_id='${B.me}'`);
    await db(A.c.from('visibility_exceptions').delete().eq('user_id', A.me).eq('bereich', 'ptt'));
    if (ausVorher.length) await db(A.c.from('visibility_exceptions').insert(ausVorher));
    await db(A.c.from('visibility_settings').delete().eq('user_id', A.me).eq('bereich', 'ptt'));
    if (sichtVorher) await db(A.c.from('visibility_settings').insert(sichtVorher));
    const eigene = keys.concat(cleanup);
    await db(A.c.from('user_settings').delete().eq('user_id', A.me).in('schluessel', eigene));
    const wiederherstellen = vorher.filter((s) => eigene.includes(s.schluessel));
    if (wiederherstellen.length) await db(A.c.from('user_settings').insert(wiederherstellen.map((s) => ({ user_id: A.me, ...s }))));
    await db(A.c.from('mutes').delete().eq('user_id', A.me).eq('muted_user_id', B.me));
    await testpaarLoesen();
    await aufraeumen({ still: true });
  };

  try {
    testChat = await testpaarSichern();
    assert.ok(testChat);
    const hinweis = 'E16-7 Testnachricht';
    const [grp] = await frage(`insert into public.chats (name,is_group,bereich,created_by) values ('${gruppeName}',true,'messenger','${B.me}') returning id`);
    gruppe = grp.id;
    await frage(`insert into public.chat_members (chat_id,user_id) values ('${gruppe}','${A.me}'),('${gruppe}','${B.me}')`);
    const [neu] = await frage(`insert into public.communities (name,topic,visibility,created_by) values ('${comName}','PTT','public','${B.me}') returning id`);
    com = neu.id;
    await frage(`insert into public.community_members (community_id,user_id,ptt_benachrichtigung) values ('${com}','${A.me}',true),('${com}','${B.me}',true) on conflict (community_id,user_id) do update set ptt_benachrichtigung=true`);
    const kanaele = await frage(`insert into public.community_channels (community_id,slug,name,topics)
      select '${com}', 'e16-7-' || n, 'Prüfkanal ' || n, '{}' from generate_series(1,8) n returning id,name`);
    const medium = await eigenesMedium(url, B.me, 'ptt', 'e16-7-' + Date.now() + '.m4a', 'audio/mp4');
    medienPfad = medium.pfad;
    for (const [b, art, id] of [
      ['communities', 'c', com], ['videos', 'p', B.me], ['communities', 'p', B.me],
      ['messenger', 'p', B.me], ['messenger', 'g', gruppe],
    ]) cleanup.push(M.stummSchluessel(b, art, id));
    await db(A.c.from('user_settings').delete().eq('user_id', A.me).in('schluessel', [...keys, ...cleanup]));
    await db(A.c.from('mutes').delete().eq('user_id', A.me).eq('muted_user_id', B.me));
    await db(A.c.from('visibility_exceptions').delete().eq('user_id', A.me).eq('bereich', 'ptt'));
    await db(A.c.from('visibility_settings').upsert({ user_id: A.me, bereich: 'ptt', stufe: 'alle' }, { onConflict: 'user_id,bereich' }));
    const sprechen = async (n) => {
      const kanal = kanaele.find((k) => k.name === 'Prüfkanal ' + n).id;
      await db(B.c.from('ptt_messages').insert({ channel_id: kanal, community_id: com, sender_id: B.me, audio_url: medium.url, dauer: 2 }));
      return db(A.c.from('notifications').select('id').eq('user_id', A.me).eq('actor_id', B.me).eq('art', 'ptt').eq('target_id', kanal));
    };
    const videoMeldung = async () => {
      const post = await db(A.c.from('posts').insert({ user_id: A.me, kind: 'post', title: 'E16-7 Vorschau' }).select('id').single());
      pruefbeitraege.push(post.id);
      await db(B.c.from('post_likes').insert({ user_id: B.me, post_id: post.id }));
      return db(A.c.from('notifications').select('id').eq('user_id', A.me).eq('actor_id', B.me).eq('art', 'like').eq('target_id', post.id).single());
    };
    const communityChatAnlegen = async () => {
      const [chat] = await frage(`insert into public.chats (name,is_group,bereich,created_by)
        values ('E16-7 Community-Prüfchat',true,'community','${B.me}') returning id`);
      communityChat = chat.id;
      await frage(`insert into public.chat_members (chat_id,user_id) values ('${chat.id}','${A.me}'),('${chat.id}','${B.me}')`);
      return chat.id;
    };
    return { A, B, gruppe, com, testChat, hinweis, sprechen, videoMeldung, communityChatAnlegen, ende };
  } catch (e) {
    await ende();
    throw e;
  }
}
module.exports = { aufbauen, api, basis, gruppeName, comName, partnerName, partnerId, pruefId, pruefHandle, M, db, frage };
