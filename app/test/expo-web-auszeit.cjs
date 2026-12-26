#!/usr/bin/env node
/**
 * OF Allein 19: Auszeit mit gleichem Beginn und Ende auf der neuen Website.
 * Bis dahin schaltete das Speichern die Auszeit still aus und meldete Erfolg.
 *
 *   npm run test:expo-web-auszeit        (GROESSE=handy|desktop zum Eingrenzen)
 */
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id;
const auszeit = async () => (await sql(`select regeln->'auszeit' a from bildschirmzeit_regeln where user_id='${ICH}'`))[0]?.a;
const inhalt = (l) => l.innerText().catch(() => '');

A.laufen({
  async auszeit(g) {
    const [alt] = await sql(`select regeln from bildschirmzeit_regeln where user_id='${ICH}'`);
    // Fenster fern von jetzt, damit keine Sperrseite dazwischenkommt, und nie über Mitternacht (die Walze hat dort ein Ende).
    const h = Number(new Intl.DateTimeFormat('de-DE', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Berlin' }).formatToParts(new Date()).find((t) => t.type === 'hour').value);
    const b = h >= 3 && h < 16 ? 20 : 9;
    const zwei = (n) => String(n).padStart(2, '0');
    const von = `${zwei(b)}:00`, bis = `${zwei(b + 1)}:00`;
    try {
      const regeln = JSON.stringify({ auszeit: { an: true, von, bis } });
      await sql(`insert into bildschirmzeit_regeln(user_id,regeln) values('${ICH}','${regeln}') on conflict(user_id) do update set regeln=excluded.regeln returning user_id`);
      const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s); await A.bereich(s, 'settings');
      await text(s, 'Auszeit').click(); await id(s, 'bz-feld-av').click();
      const stunde = async (n) => { await s.getByTestId('bz-walze-av-std').filter({ visible: true }).last().getByText(zwei(n), { exact: true }).click(); await s.waitForTimeout(700); };
      await stunde(b + 1); await id(s, 'bz-speichern-av').click();
      pruefe('Beginn = Ende: Absage mit Grund', !!(await warteAuf(async () => /Beginn und Ende der Auszeit sind gleich/.test(await inhalt(id(s, 'bz-meldung'))))), await inhalt(id(s, 'bz-erfolg')));
      await s.waitForTimeout(1500);
      let a = await auszeit(); pruefe('Auszeit bleibt an und unverändert', a?.an === true && a.von === von && a.bis === bis, JSON.stringify(a));
      await A.bilder(`auszeit-gleich-${g}`);
      await stunde(b - 1); await id(s, 'bz-speichern-av').click();
      pruefe('Danach gültiger Beginn gespeichert', !!(await warteAuf(async () => { a = await auszeit(); return a?.an === true && a.von === `${zwei(b - 1)}:00`; })), JSON.stringify(a));
      return ctx;
    } finally {
      if (alt) await sql(`update bildschirmzeit_regeln set regeln='${JSON.stringify(alt.regeln).replace(/'/g, "''")}' where user_id='${ICH}' returning user_id`);
      else await sql(`delete from bildschirmzeit_regeln where user_id='${ICH}' returning user_id`);
    }
  },
});
