#!/usr/bin/env node
/**
 * OF Gemeinsam 6 (Schema 202): Ein gesperrtes Konto stellt keine Beitritts- und keine
 * Freundschaftsanfrage und liest, dass es an der eigenen Sperre liegt.
 * Legt eigene Zeilen an (Kennung je Lauf) und räumt sie wieder weg.
 *
 *   npm run test:expo-web-ofg6
 */
const A = require('./expo-web-adapter.cjs');
const { KONTO, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const C = require('node:crypto').randomUUID(), GRUND = `OFG6 ${C}`, NAME = 'OFG6 Privat';
const SATZ = 'Dein Konto ist gesperrt. Anfragen kannst du erst wieder senden, wenn die Sperre vorbei ist.';
const paar = `'${ICH}' in (von, an) and '${DU}' in (von, an)`;
const anfragen = async () => (await sql(`select count(*)::int n from community_beitrittsanfragen where community_id='${C}'`))[0].n;
const freunde = async () => (await sql(`select count(*)::int n from freundschaften where ${paar}`))[0].n;
const knopf = (s, label) => s.getByLabel(label, { exact: true }).filter({ visible: true }).last();

A.laufen({
  async sperre(g) {
    const [vorher] = await sql(`select name, privat from profiles where id='${DU}'`);
    // Vor dem Aufräumbereich: Das finally löscht nur, was dieser Lauf selbst anlegt.
    const [frei] = await sql(`select (select count(*) from freundschaften where ${paar})::int f, (select count(*) from blocks where user_id='${DU}' and blocked_user_id='${ICH}')::int b, (select count(*) from profile_bans where user_id='${ICH}')::int s`);
    if (frei.f || frei.b || frei.s) throw new Error(`Bestand nicht frei: ${JSON.stringify(frei)}`);
    try {
      await sql(`delete from communities where id='${C}' returning id`);
      await sql(`update profiles set privat=true where id='${DU}' returning id`);
      await sql(`insert into communities(id,name,topic,visibility,created_by) values('${C}','${NAME}','Prüfung','private','${DU}') returning id`);
      await sql(`insert into profile_bans(user_id,bereich,grund) values('${ICH}','alles','${GRUND}') returning id`);
      const ctx = await A.fenster(g), s = await ctx.newPage();
      const satzDa = () => s.getByText(SATZ).filter({ visible: true }).last().isVisible().catch(() => false);
      await A.anmelden(s); await A.bereich(s, 'communities', 'search');
      const feld = s.getByPlaceholder('Suche hier nach Communitys/Kontakten...').filter({ visible: true });

      await feld.fill(NAME); await knopf(s, `Anfrage senden: ${NAME}`).click();
      pruefe('Beitrittsanfrage: Meldung nennt die eigene Sperre', await warteAuf(satzDa));
      await A.bilder(`ofg6-beitritt-${g}`);
      pruefe('Knopf steht wieder auf „Anfrage senden"', await warteAuf(() => knopf(s, `Anfrage senden: ${NAME}`).isVisible()));
      pruefe('Keine Beitrittsanfrage in der Datenbank', (await anfragen()) === 0);
      await warteAuf(async () => !(await satzDa()));

      await feld.fill(KONTO.partner.handle.replace('@', '')); await knopf(s, `Freundschaftsanfrage senden: ${vorher.name}`).click();
      pruefe('Freundschaftsanfrage: Meldung nennt die eigene Sperre', await warteAuf(satzDa));
      await A.bilder(`ofg6-freund-${g}`);
      pruefe('Knopf bleibt „Freundschaftsanfrage senden"', await warteAuf(() => knopf(s, `Freundschaftsanfrage senden: ${vorher.name}`).isVisible()));
      pruefe('Keine Freundschaft in der Datenbank', (await freunde()) === 0);

      await sql(`update profile_bans set aufgehoben=true where user_id='${ICH}' and grund='${GRUND}' returning id`);
      await knopf(s, `Freundschaftsanfrage senden: ${vorher.name}`).click();
      pruefe('Sperre aufgehoben: Freundschaftsanfrage geht', await warteAuf(async () => (await freunde()) === 1));
      await knopf(s, `Angefragt: ${vorher.name}`).click();
      pruefe('… und lässt sich zurückziehen', await warteAuf(async () => (await freunde()) === 0));
      await feld.fill(NAME); await knopf(s, `Anfrage senden: ${NAME}`).click();
      pruefe('Sperre aufgehoben: Beitrittsanfrage geht', await warteAuf(async () => (await anfragen()) === 1));

      // Blockiert, nicht gesperrt: Der alte Satz bleibt.
      await sql(`insert into blocks(user_id,blocked_user_id,bereich) values('${DU}','${ICH}','communitys') on conflict do nothing returning user_id`);
      await feld.fill(''); await feld.fill(KONTO.partner.handle.replace('@', ''));
      await knopf(s, `Freundschaftsanfrage senden: ${vorher.name}`).click();
      pruefe('Nicht gesperrt, aber blockiert: Satz über die Person', await warteAuf(() => s.getByText('Diese Person nimmt gerade keine Anfrage von dir an').filter({ visible: true }).last().isVisible().catch(() => false)));
      return ctx;
    } finally {
      await sql(`delete from blocks where user_id='${DU}' and blocked_user_id='${ICH}' and bereich='communitys' returning user_id`);
      await sql(`delete from profile_bans where user_id='${ICH}' and grund='${GRUND}' returning id`);
      await sql(`delete from communities where id='${C}' returning id`);
      await sql(`delete from freundschaften where ${paar} returning von`);
      await sql(`update profiles set privat=${vorher.privat} where id='${DU}' returning id`);
    }
  },
});
