#!/usr/bin/env node
/**
 * Schema 194: Der Verfasser entfernt eine Markierung, während sich die Person selbst austrägt.
 * Echte getrennte Sitzungen, beide Reihenfolgen. NUR lokale Supabase (docker exec psql).
 */
const { execFile, execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { konten } = require('./_kontenpool');
if (process.env.PRUEF_ZIEL !== 'lokal') { console.error('Nur lokal'); process.exit(2); }
const { partnerId: a, pruefId: b } = konten();
const DB = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
const args = (q) => ['exec', DB, 'psql', '-U', 'postgres', '-d', process.env.P5_DB || 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q];
const sql = (q) => execFileSync('docker', args(q)).toString().trim();
const nebenbei = (q) => new Promise((ok) => execFile('docker', args(q), (e, out, err) => ok({ ok: !e, aus: String(out).trim(), fehler: String(err) })));
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const als = (k) => `select set_config('request.jwt.claims', json_build_object('sub','${k}','role','authenticated')::text, true); set local role authenticated;`;
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ` — ${z}`}`); };
const weg = [];
const story = () => { const id = randomUUID(); weg.push(id); sql(`insert into public.stories (id, user_id, caption, overlays) values ('${id}','${a}','gleichzeitig','{"markiert":[{"userId":"${b}"}]}'::jsonb); insert into public.story_tags (story_id, user_id) values ('${id}','${b}') on conflict do nothing`); return id; };
const stand = (id) => sql(`select (select count(*) from public.story_tags where story_id='${id}') || '/' || jsonb_array_length(coalesce(overlays->'markiert','[]')) || '/' || (bearbeitet_am is not null) from public.stories where id='${id}'`);
const editor = `public.story_bearbeiten`;

(async () => {
  try {
    const x = story();
    const e1 = nebenbei(`begin; ${als(a)} select ${editor}('${x}', '{"texte":[]}'::jsonb, null); select pg_sleep(1.2); commit;`); await warte(500);
    const t1 = await nebenbei(`begin; ${als(b)} select 'T=' || public.story_austragen('${x}'); commit;`), r1 = await e1;
    pruefe('Editor zuerst: beide ohne Fehler, Markierung weg', r1.ok && t1.ok && stand(x).startsWith('0/0/'), JSON.stringify([r1, t1, stand(x)]));

    const y = story();
    const t2 = nebenbei(`begin; ${als(b)} select 'T=' || public.story_austragen('${y}'); select pg_sleep(1.2); commit;`); await warte(500);
    const e2 = await nebenbei(`begin; ${als(a)} select ${editor}('${y}', '{"markiert":[{"userId":"${b}"}]}'::jsonb, null); commit;`), r2 = await t2;
    pruefe('Austragen zuerst: beide ohne Fehler, der Editor setzt sie nicht wieder', r2.ok && e2.ok && /T=true/.test(r2.aus) && stand(y).startsWith('0/0/'), JSON.stringify([r2, e2, stand(y)]));

    // Ohne Pause, oft: Eine falsche Sperrfolge zeigt sich als „deadlock detected“.
    const viele = await Promise.all(Array.from({ length: 12 }, () => story()).flatMap((id) => [
      nebenbei(`begin; ${als(a)} select ${editor}('${id}', '{"texte":[]}'::jsonb, null); commit;`), nebenbei(`begin; ${als(b)} select public.story_austragen('${id}'); commit;`)]));
    pruefe('Zwölfmal zugleich: keine Verklemmung', viele.every((v) => v.ok), viele.filter((v) => !v.ok).map((v) => v.fehler).join(' '));
  } finally { if (weg.length) sql(`delete from public.stories where id in (${weg.map((i) => `'${i}'`).join()})`); }
  console.log(`\n${gut} von ${alle} Prüfungen bestanden`); process.exit(gut === alle ? 0 : 1);
})().catch((e) => { console.error(e.message ?? e); process.exit(1); });
