// Testchats für die Geräteabnahme (nur lokale Supabase, Prüfkonto + Partner von Platz 1).
const { execFileSync } = require('node:child_process'); const { randomUUID } = require('node:crypto');
const { konten } = require('../../app/test/_kontenpool');
const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-qtAc', q], { encoding: 'utf8' }).trim();
const k = konten(); const id = (m) => sql(`select id from auth.users where email='${m}'`); const ICH = id(k.pruef), DU = id(k.partner);
const CODE = 'k4geheim';
const schreibe = (c, t, wer = DU, art, url) => sql(`insert into messages(chat_id,sender_id,text,media_type,media_url,created_at) values('${c}','${wer}','${t}',${art ? `'${art}'` : 'null'},${url ? `'${url}'` : 'null'},now()) returning id`);
const auf = () => {
  const o = { ZWEI: randomUUID(), VIELE: randomUUID() };
  sql(`delete from chats c where not c.is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${DU}')`);
  sql(`insert into chats(id,is_group,name,created_by) values('${o.ZWEI}',false,null,'${ICH}'),('${o.VIELE}',true,'K4 Gruppe','${ICH}')`);
  sql(`insert into chat_members(chat_id,user_id) select c,u from unnest(array['${o.ZWEI}','${o.VIELE}']::uuid[]) c, unnest(array['${ICH}','${DU}']::uuid[]) u`);
  schreibe(o.ZWEI, 'Hallo Paar'); schreibe(o.VIELE, 'Geheimwort Pinguin'); return o;
};
const code = (an) => sql(an ? `insert into entsperrcodes(user_id,code_hash) values('${ICH}', extensions.crypt('${CODE}', extensions.gen_salt('bf',8))) on conflict do nothing` : `delete from entsperrcodes where user_id='${ICH}'`);
const ab = (o) => { sql(`delete from chats where id in ('${o.ZWEI}','${o.VIELE}')`); code(false); };
module.exports = { sql, ICH, DU, schreibe, auf, ab, code, CODE };
/** Farbiges Testfoto des Partners in den lokalen Speicher legen. */
module.exports.foto = async (wer = DU, name = Date.now() + '.png') => {
  const pfad = `messages/${wer}-k4g-${name}`; const S = process.env.SUPABASE_URL, D = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${S}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { apikey: D, Authorization: `Bearer ${D}`, 'Content-Type': 'image/png' }, body: require('node:fs').readFileSync(__dirname + '/../../app/test/_testbild.png') });
  if (!r.ok) throw new Error(await r.text()); return `${S}/storage/v1/object/public/media/${pfad}`;
};
