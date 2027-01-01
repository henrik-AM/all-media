#!/usr/bin/env node
/**
 * Kleines Offenes Feedback Kasten 2 im Browser, lokale Supabase.
 *
 *   npm run test:expo-web-klein2    (GROESSE=handy|desktop)
 */
const A = require('./expo-web-adapter.cjs');
const { id, text, BASIS, pruefe, warteAuf: bis } = A;
const da = (l) => l.isVisible().catch(() => false);
const ZIEL = `${BASIS}/?bereich=messenger&ansicht=chats`;

const GRUPPEN = {
  // 2.1: Die Orte lädt nur ladeAlles; hängen oder scheitern sie, fehlt der ganze Bestand.
  chatliste: async (g) => {
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    // Jeden Leertext mitschreiben, auch wenn er nur ein Bild lang steht.
    await s.addInitScript(() => {
      window.__leer = [];
      new MutationObserver(() => {
        const t = document.body?.innerText ?? '';
        for (const w of ['Keine Treffer', 'Noch keine Chats']) if (t.includes(w) && !window.__leer.includes(w)) window.__leer.push(w);
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    let wie = 'warten', los; const frei = new Promise((r) => { los = r; });
    await ctx.route(/\/rest\/v1\/places\?/, async (r) => { if (wie === 'warten') await frei; return wie === 'kaputt' ? r.abort() : r.continue(); });
    const laedt = id(s, 'chatliste-laedt'), nochmal = id(s, 'chatliste-nochmal'), chat = A.idBeginn(s, 'chat-').first();
    const suche = s.getByPlaceholder('Suche hier nach deinen Chats ...').filter({ visible: true }).last();

    await s.goto(ZIEL);
    pruefe('Beim Laden steht ein Ladehinweis', !!(await bis(() => da(laedt), 15000)) && !(await da(text(s, 'Keine Treffer')))); await A.bilder(`klein2-laedt-${g}`);
    wie = 'gut'; los();
    pruefe('Danach stehen die Chats da', !!(await bis(() => da(chat), 20000)) && !(await da(laedt)));
    const leer = await s.evaluate(() => window.__leer);
    pruefe('Dazwischen blitzt kein Leertext auf', !leer.length, leer.join(', '));

    await suche.fill('zzqqxx');
    pruefe('Suche ohne Fund: „Keine Treffer“ mit Suchwort', !!(await bis(() => da(text(s, 'Für „zzqqxx“ wurde nichts gefunden.'))))); await A.bilder(`klein2-suche-${g}`);

    wie = 'kaputt'; await s.goto(ZIEL);
    pruefe('Nach Ladefehler „Erneut versuchen“', !!(await bis(() => da(nochmal), 20000)) && !(await da(text(s, 'Keine Treffer')))); await A.bilder(`klein2-fehler-${g}`);
    wie = 'gut'; if (await da(nochmal)) await nochmal.click();
    pruefe('Erneut versuchen holt die Chats', !!(await bis(() => da(chat), 20000)) && !(await da(nochmal)));

    // Konto ohne Chats: nur die Antwort ist leer, am Testbestand ändert sich nichts.
    await ctx.route(/\/rest\/v1\/chat_members\?/, (r) => r.request().method() === 'GET' ? r.fulfill({ json: [], headers: { 'Access-Control-Allow-Origin': '*' } }) : r.continue());
    await s.goto(ZIEL);
    pruefe('Ganz ohne Chats: „Noch keine Chats“', !!(await bis(() => da(text(s, 'Noch keine Chats')), 20000)) && !(await da(text(s, 'Keine Treffer')))); await A.bilder(`klein2-leer-${g}`);
    for (const [f, t] of [['contacts', 'Noch keine Kontakte'], ['groups', 'Noch keine Gruppen']]) {
      await id(s, 'chatfilter-' + f).click(); pruefe(`Filter: „${t}“`, !!(await bis(() => da(text(s, t)))));
    }
    return ctx;
  },
};
A.laufen(GRUPPEN);
