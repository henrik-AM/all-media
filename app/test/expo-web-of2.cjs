#!/usr/bin/env node
/**
 * OF Allein 2 auf der neuen Website, lokale Supabase: Livesumme für Zuschauer (Schema 184),
 * Spendenkarte, Eltern-Blatt der Bildschirmzeit (Nachladen, Entwurf, Zugriffsentzug).
 * Legt eigene Zeilen an (cf184184-…) und räumt sie wieder weg.
 *
 *   npm run test:expo-web-of2
 */
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id;
const DU = KONTO.partner.id;
const ANNA = '11111111-a11e-4d1a-8000-000000000001';
const STREAM = 'cf184184-0000-4000-8000-000000000a02';
const KIND = 'cf184184-0000-4000-8000-0000000000c3';
const sichtbar = (l) => l.isVisible().catch(() => false);
const inhalt = (l) => l.innerText().catch(() => '');
const spenden = (cent) => sql(`insert into donations(post_id,empfaenger_id,sender_id,betrag_cent) values('${STREAM}','${DU}','${ANNA}',${cent}) returning id`);
const regeln = async () => (await sql(`select regeln->'gesamt' g from bildschirmzeit_regeln where user_id='${KIND}'`))[0].g;

const GRUPPEN = {
  async livesumme(g) {
    try {
      await sql(`insert into posts(id,user_id,kind,format,title,media_url,duration) select '${STREAM}','${DU}','clip','live','OF2 Livetest',media_url,'0:55' from posts where kind='clip' and media_url is not null limit 1 returning id`);
      await spenden(750);
      const ctx = await A.fenster(g); const s = await ctx.newPage();
      await A.anmelden(s, KONTO.pruef, { pfad: `/?beitrag=${STREAM}`, fertig: 'live-spendenstand' });
      const summe = id(s, 'live-spendenstand');
      pruefe('Zuschauer sieht die vorgemerkte Summe', await warteAuf(async () => (await inhalt(summe)) === '7,50 € vorgemerkt · nicht bezahlt'), await inhalt(summe));
      await spenden(200);
      pruefe('Neue Vormerkung erscheint ohne Neuladen', await warteAuf(async () => /^9,50 €/.test(await inhalt(summe)), 9000), await inhalt(summe));
      await A.bilder(`of2-livesumme-${g}`);
      return ctx;
    } finally {
      await sql(`delete from donations where post_id='${STREAM}' returning id`);
      await sql(`delete from posts where id='${STREAM}' returning id`);
    }
  },
  async spendenkarte(g) {
    const ctx = await A.fenster(g); const s = await ctx.newPage();
    await A.anmelden(s, KONTO.pruef, { pfad: `/?profil=${KONTO.partner.handle.replace('@', '')}`, fertig: 'spende-karte' });
    const [{ cent }] = await sql(`select coalesce(sum(betrag_cent),0)::int cent from donations where empfaenger_id='${DU}'`);
    const soll = (cent / 100).toLocaleString('de-DE', cent % 100 ? { minimumFractionDigits: 2 } : {}) + ' €';
    const karte = id(s, 'spende-karte');
    pruefe('Karte zeigt den gebuchten Stand, nicht die alten 120 €', await warteAuf(async () => (await inhalt(karte)).includes(soll)) && !/120/.test(await inhalt(karte)), `${soll} | ${await inhalt(karte)}`);
    await A.bilder(`of2-spendenkarte-${g}`);
    return ctx;
  },
  async eltern(g) {
    try {
      await sql(`insert into auth.users(id,email,raw_user_meta_data) values('${KIND}','of2-kind@example.invalid','{"name":"OF2 Kind","handle":"@of2kind","geburtsdatum":"1990-01-01","land":"DE"}') returning id`);
      await sql(`update konto_alter set geburtsdatum=(current_date-interval '14 years')::date,status='frei',eltern_id='${ICH}' where user_id='${KIND}' returning user_id`);
      await sql(`insert into bildschirmzeit_regeln(user_id,regeln) values('${KIND}','{"gesamt":{"werktag":60,"wochenende":60}}') returning user_id`);
      const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s); await A.bereich(s, 'settings');
      await text(s, 'Bildschirmzeit meiner Kinder').click();
      await text(s, 'OF2 Kind').click();
      const limits = text(s, 'Limits');
      await limits.waitFor();
      pruefe('Kind-Menü zeigt 1 Std.', await warteAuf(() => sichtbar(text(s, '1 Std.'))));
      await sql(`update bildschirmzeit_regeln set regeln='{"gesamt":{"werktag":30,"wochenende":30}}' where user_id='${KIND}' returning user_id`);
      pruefe('Offenes Blatt lädt das geänderte Limit nach', await warteAuf(() => sichtbar(text(s, '30 Min.')), 100000));

      // Speichern festhalten und inzwischen das nächste Feld bearbeiten.
      await limits.click();
      let los; const halt = new Promise((r) => { los = r; });
      let gehalten = 0;
      const speichern = /\/rpc\/bildschirmzeit_[a-z_]*(regeln|speichern|setzen)/;
      await s.route(speichern, async (r) => { gehalten++; await halt; await r.continue(); });
      // Wie ein Mensch: die sichtbare Zahl zwei Zeilen tiefer antippen.
      const drehen = async (feld, zahl) => {
        const walze = s.getByTestId(`bz-walze-${feld}-std`).filter({ visible: true }).last();
        await walze.getByText(String(zahl), { exact: true }).click();
      };
      await id(s, 'bz-feld-gw').click(); await drehen('gw', 2); await s.waitForTimeout(600);
      await id(s, 'bz-speichern-gw').click();
      await id(s, 'bz-feld-gwe').click(); await drehen('gwe', 1); await s.waitForTimeout(500); await drehen('gwe', 3); await s.waitForTimeout(600);
      pruefe('Speichern hängt wirklich noch', gehalten === 1 && (await regeln()).werktag === 30, `${gehalten} ${JSON.stringify(await regeln())}`);
      los();
      pruefe('Erstes Limit gespeichert', await warteAuf(async () => (await regeln()).werktag > 30));
      await id(s, 'bz-erfolg').waitFor();
      pruefe('Zweites Feld bleibt mit Entwurf offen', await sichtbar(id(s, 'bz-speichern-gwe')) && !(await sichtbar(id(s, 'bz-speichern-gw'))));
      await A.bilder(`of2-eltern-${g}`);
      const erstes = (await regeln()).werktag;
      await id(s, 'bz-speichern-gwe').click();
      pruefe('Zweites Limit wird gespeichert, das erste bleibt', await warteAuf(async () => { const r = await regeln(); return r.werktag === erstes && r.wochenende > erstes; }), JSON.stringify(await regeln()));

      await sql(`update konto_alter set eltern_id=null where user_id='${KIND}' returning user_id`);
      pruefe('Zugriff entzogen: Meldung, keine Kinddaten', await warteAuf(() => sichtbar(id(s, 'bz-meldung')), 100000)
        && /keinen Zugriff mehr/.test(await inhalt(id(s, 'bz-meldung'))) && !(await sichtbar(id(s, 'bz-feld-gw'))));
      return ctx;
    } finally {
      await sql(`delete from auth.users where id='${KIND}' returning id`);
    }
  },
};
A.laufen(GRUPPEN);
