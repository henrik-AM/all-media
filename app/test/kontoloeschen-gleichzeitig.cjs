#!/usr/bin/env node
/**
 * Schema 201: Zwei gegenseitige Kontakte löschen ihre Konten zugleich. Zwei echte
 * Datenbanksitzungen, beide werden zurückgerollt. NUR lokale Supabase.
 */
const { execFile, execFileSync } = require('node:child_process');
const { konten } = require('./_kontenpool');
if (process.env.PRUEF_ZIEL !== 'lokal') { console.error('Nur lokal'); process.exit(2); }
const { partnerId: a, pruefId: b } = konten();
const DB = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
const args = (q) => ['exec', DB, 'psql', '-U', 'postgres', '-d', process.env.P5_DB || 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q];
const sql = (q) => execFileSync('docker', args(q)).toString().trim();
const nebenbei = (q) => new Promise((ok) => execFile('docker', args(q), (e, out, err) => ok({ ok: !e, fehler: String(err) })));
const weg = (ich) => `begin; select intern.medien_zum_loeschen_vormerken('${ich}'); select pg_sleep(1.5); delete from public.contacts where user_id = '${ich}' or contact_id = '${ich}'; rollback;`;
(async () => {
  const vorher = sql(`select count(*) from public.contacts where user_id in ('${a}','${b}') and contact_id in ('${a}','${b}')`);
  sql(`insert into public.contacts (user_id, contact_id, status) values ('${a}','${b}','friend'), ('${b}','${a}','friend') on conflict do nothing`);
  let gut = 0;
  try {
    const r = await Promise.all([nebenbei(weg(a)), nebenbei(weg(b))]);
    if (r.every((x) => x.ok)) gut = 1;
    console.log(gut ? '  OK   Beide Löschungen laufen nacheinander durch' : `  FEHL ${r.map((x) => x.fehler).join(' | ')}`);
  } finally {
    if (vorher === '0') sql(`delete from public.contacts where user_id in ('${a}','${b}') and contact_id in ('${a}','${b}')`);
  }
  console.log(`${gut} von 1 bestanden`); process.exit(gut ? 0 : 1);
})();
