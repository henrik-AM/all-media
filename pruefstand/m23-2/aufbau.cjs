// Storys für die Geräteabnahme (nur lokale Supabase, Konten von Platz 1). iOS ist als Prüfkonto, Android als Partner angemeldet.
const { execFileSync } = require('node:child_process'); const { randomUUID } = require('node:crypto'); const fs = require('node:fs');
const { konten } = require('../../app/test/_kontenpool');
const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-qtAc', q], { encoding: 'utf8' }).trim();
const { pruefId: P, partnerId: T } = konten();
const story = async (wer, titel, { sek = 80000, vor = 60, art = 'image' } = {}) => {
  const id = randomUUID(), pfad = `stories/${wer}-k2-${id}.${art === 'video' ? 'mp4' : 'jpg'}`, S = process.env.SUPABASE_URL, D = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const datei = art === 'video' ? process.env.VIDEO : process.env.VIDEO.replace('.mp4', '.jpg');
  const r = await fetch(`${S}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { apikey: D, Authorization: `Bearer ${D}`, 'Content-Type': art === 'video' ? 'video/mp4' : 'image/jpeg' }, body: fs.readFileSync(datei) });
  if (!r.ok) throw new Error(await r.text());
  sql(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,created_at,expires_at) values('${id}','${wer}','${S}/storage/v1/object/public/media/${pfad}','${art}','Kasten 2 ${titel}',true,true,now()-interval '${vor} seconds',now()+interval '${sek} seconds')`); return id;
};
const weg = (wer) => { sql(`delete from stories where user_id='${wer}' and caption like 'Kasten 2%'`); sql(`delete from mutes where user_id in ('${P}','${T}') and muted_user_id in ('${P}','${T}')`); };
/** Ältere Teststorys stünden vor den eigenen; ihr Ablauf wird gemerkt und mit zurueck() wiederhergestellt. */
const merk = __dirname + '/../lokale-supabase/m23-2-alt.json';
const auf = () => { const alt = sql(`select coalesce(json_agg(json_build_object('id',id,'bis',expires_at)),'[]') from stories where user_id in ('${P}','${T}') and expires_at>now() and coalesce(caption,'') not like 'Kasten 2%'`);
  if (JSON.parse(alt).length) { fs.writeFileSync(merk, alt); sql(`update stories set expires_at=now()-interval '1 second' where user_id in ('${P}','${T}') and expires_at>now()`); }
  sql(`insert into contacts(user_id,contact_id,status) values('${P}','${T}','friend'),('${T}','${P}','friend') on conflict (user_id,contact_id) do update set status='friend'`); };
const zurueck = () => { weg(P); weg(T); sql(`delete from contacts where (user_id='${P}' and contact_id='${T}') or (user_id='${T}' and contact_id='${P}')`); sql(`set session_replication_role=replica; delete from storage.objects where bucket_id='media' and (name like 'stories/${P}-k2-%' or name like 'stories/${T}-k2-%')`); if (fs.existsSync(merk)) { for (const x of JSON.parse(fs.readFileSync(merk))) sql(`update stories set expires_at='${x.bis}' where id='${x.id}'`); fs.unlinkSync(merk); } };
module.exports = { sql, P, T, story, weg, auf, zurueck };
if (require.main === module) { ({ auf, zurueck })[process.argv[2]](); console.log('ok'); }
