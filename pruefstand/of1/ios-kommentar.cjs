// Simulator: Löschen am fremden und eigenen Kommentar unter eigenem Beitrag (lokale Supabase).
// Start: App angemeldet, Videos → eigenes Profil offen. Kommentare liegen unter allen eigenen
// Beiträgen, damit es gleich ist, welcher als „Beitrag 1“ aufgeht.
const { execFileSync } = require('node:child_process');
const u = require('./ios-ui.cjs');
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-d', 'postgres', '-qAt'], { input: s, encoding: 'utf8' }).trim();
const { konten } = require('../../app/test/_kontenpool');
const ICH = konten().pruefId, DU = konten().partnerId;
const zahl = (t) => Number(sql(`select count(*) from comments where text='${t}'`));
const ok = (n, w) => { console.log((w ? 'OK   ' : 'FEHL ') + n); if (!w) process.exitCode = 1; };
const raeumen = () => sql("delete from comments where text in ('OF1 fremder','OF1 eigener')");
(async () => {
  try {
    raeumen();
    sql(`insert into comments(post_id,user_id,text) select id,'${DU}','OF1 fremder' from posts where user_id='${ICH}'; insert into comments(post_id,user_id,text) select id,'${ICH}','OF1 eigener' from posts where user_id='${ICH}'`);
    const alle = zahl('OF1 fremder');
    if (!u.elemente().some((e) => e.text === 'Kommentieren')) await u.tipp('Beitrag 1 öffnen');
    await u.tipp('Kommentieren'); await u.warte(1500); u.bild('k1-blatt');
    const amText = async (t) => { const z = await u.finde(t, (e) => e.text.includes(t)); await u.tipp('Löschen', (e) => /öschen$/.test(e.text) && e.typ !== 'StaticText' && Math.abs(e.f.y - z.f.y) < 60 && e.f.y >= z.f.y); };
    for (const t of ['OF1 fremder', 'OF1 eigener']) {
      await amText(t); await u.finde('Abbrechen', (e) => e.text === 'Abbrechen' && e.typ === 'Button'); u.bild('k2-frage');
      await u.tipp('Abbrechen', (e) => e.text === 'Abbrechen' && e.typ === 'Button'); ok(`${t}: Abbrechen lässt ihn stehen`, zahl(t) === alle);
      await amText(t); await u.tipp('Löschen', (e) => e.text === 'Löschen' && e.typ === 'Button'); await u.warte(1500);
      ok(`${t}: weg aus der Datenbank`, zahl(t) === alle - 1);
      ok(`${t}: weg aus dem Blatt`, !u.elemente().some((e) => e.text.includes(t)));
    }
    u.bild('k3-danach');
  } finally { raeumen(); }
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 1500)); process.exitCode = 1; u.bild('k-abbruch'); });
