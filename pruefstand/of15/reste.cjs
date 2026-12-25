// Entfernt nur Dateien, die die eigenen OF-15-Läufe in den lokalen Speicher gelegt haben (keine Story verweist mehr darauf).
const { frage } = require('../../app/test/_aufraeumen'); const { PLAETZE } = require('../../app/test/_kontenpool');
const U = process.env.SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY; if (!/127\.0\.0\.1|localhost/.test(U)) throw Error('nur lokal');
(async () => {
  const ids = [1, 2, 3, 4].map((n) => `'${PLAETZE[n].pruefId}'`).join();
  const l = await frage(`select o.name from storage.objects o where o.bucket_id='media' and o.name like 'stories/%' and (o.name like '%-of15-%' or (o.owner_id in (${ids}) and o.created_at > '${process.env.SEIT || '2026-12-25 14:44:00+00'}')) and not exists (select 1 from stories s where s.media_url like '%' || o.name)`);
  const r = await fetch(`${U}/storage/v1/object/media`, { method: 'DELETE', headers: { apikey: K, Authorization: 'Bearer ' + K, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: l.map((x) => x.name) }) });
  console.log('Reste', l.length, 'entfernt', r.status, (await r.json()).length);
})();
