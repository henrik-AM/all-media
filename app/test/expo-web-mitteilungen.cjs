#!/usr/bin/env node
/**
 * Mitteilungen auf der Website aus der App (G15-4, Zeilen 4.2 und 4.4).
 * Nachfolger der Browserläufe vom 17.12.2026, die noch web/public prüften.
 * Zwei Konten, lokale Supabase. Start:
 *   ALL_MEDIA_EXPO_WEB=1 scripts/lokale-supabase/pruefen-lokal.sh -- node test/expo-web-mitteilungen.cjs
 */
const A = require('./expo-web-adapter.cjs');
const { aufbauen, gruppeName, comName, pruefHandle, M, db } = require('./_mitteilungen_bestand.cjs');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, PARTNER = KONTO.partner.id;
let partnerName; // Anzeigename aus der Datenbank: lokal heißt das Konto anders als live
const sichtbar = (l) => l.isVisible().catch(() => false);
const wert = async (k) => (await sql(`select wert from user_settings where user_id='${ICH}' and schluessel='${k}'`))[0]?.wert;
const gespeichert = (k, w) => warteAuf(async () => (await wert(k)) === w);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Fenster mit Zählern für Hinweiston und Vibration; angemeldet als Prüfkonto. */
async function start(g) {
  const ctx = await A.fenster(g);
  await ctx.addInitScript(() => {
    window.pruefTon = 0; window.pruefVib = 0;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) { if (/nachricht[^/]*\.wav/.test(this.src || this.currentSrc)) window.pruefTon++; return play.apply(this, a); };
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: () => { window.pruefVib++; return true; } });
  });
  const s = await ctx.newPage();
  // Abgelehnte Schreibzugriffe zeigen, sonst bleibt ein Rot ohne Ursache.
  s.on('response', (r) => { if (r.request().method() !== 'GET' && r.status() >= 400) console.log(`       ${r.status()} ${r.request().method()} ${r.url().split('?')[0]}`); });
  s.on('requestfailed', (r) => { if (r.method() !== 'GET') console.log(`       abgebrochen ${r.method()} ${r.url().split('?')[0]} ${r.failure()?.errorText}`); });
  await A.anmelden(s); return [ctx, s];
}
const signale = (s) => s.evaluate(() => [window.pruefTon, window.pruefVib]);
const zeile = (s, bereich, label) => id(s, `einstellung-${bereich}-${label}`);
async function wahl(s, bereich, label, w) {
  await zeile(s, bereich, label).click();
  await s.getByRole('radio', { name: w, exact: true }).filter({ visible: true }).last().click();
  await warteAuf(async () => ((await zeile(s, bereich, label).getAttribute('aria-label')) || '').endsWith(', ' + w));
}
const zu = async (s) => { if (await sichtbar(id(s, 'blatt-zurueck'))) await id(s, 'blatt-zurueck').click(); };
const schreiben = (B, chat, t) => db(B.c.from('messages').insert({ chat_id: chat, sender_id: B.me, text: t }));
async function glocke(s, bereich) { await s.goto(`${BASIS}/?bereich=${bereich}&ansicht=profile`); await A.angemeldet(s); await id(s, 'profil-glocke').click(); }
/** In einer Stummliste suchen, stummschalten, in der Liste wiederfinden. */
async function stumm(s, name) {
  await s.getByRole('button', { name: 'Hinzufügen', exact: true }).filter({ visible: true }).last().click();
  await id(s, 'suche-feld').fill(name);
  await s.getByRole('button', { name: name + ' stummschalten', exact: true }).filter({ visible: true }).first().click();
}
async function entstummen(s, name) {
  const liste = s.getByRole('button', { name: 'Stummliste anzeigen', exact: true }).filter({ visible: true });
  if (await liste.count()) await liste.last().click();
  const k = s.getByRole('button', { name: name + ' entstummen', exact: true }).filter({ visible: true }).first();
  await k.waitFor(); await k.click();
}

const mitBestand = (f) => async (g) => { const b = await aufbauen(); partnerName = (await sql(`select name from profiles where id='${PARTNER}'`))[0].name; try { return await f(g, b); } finally { await b.ende(); } };

const GRUPPEN = {
  signale: mitBestand(async (g, { B, testChat, communityChatAnlegen }) => {
    const [ctx, s] = await start(g); await A.bereich(s, 'settings');
    await wahl(s, 'messenger', 'Vorschau anzeigen', 'Aus'); await wahl(s, 'messenger', 'Nachrichten-Töne', 'Aus'); await wahl(s, 'messenger', 'Vibration', 'Aus');
    pruefe('Vorschau, Ton und Vibration je Bereich gespeichert', await gespeichert('vorschau:messenger', 'Aus') && await gespeichert('toene:messenger', 'Aus') && await gespeichert('vibration:messenger', 'Aus'));
    await A.bereich(s, 'messenger', 'chats'); let vor = await signale(s);
    await schreiben(B, testChat, 'G15 stumm'); const reihe = () => id(s, 'chat-' + testChat);
    pruefe('Vorschau aus: Chatliste zeigt „Neue Nachricht", nicht den Text', await warteAuf(async () => /Neue Nachricht/.test(await reihe().innerText()), 40000) && !/G15 stumm/.test(await reihe().innerText()));
    await pause(1500); pruefe('Ton und Vibration aus: kein Signal', String(await signale(s)) === String(vor), String(await signale(s)));
    await A.bereich(s, 'settings'); await wahl(s, 'messenger', 'Vorschau anzeigen', 'An'); await wahl(s, 'messenger', 'Nachrichten-Töne', 'An'); await wahl(s, 'messenger', 'Vibration', 'An');
    await A.bereich(s, 'messenger', 'chats'); vor = await signale(s); await schreiben(B, testChat, 'G15 laut');
    pruefe('An: Text steht in der Chatliste', await warteAuf(async () => /G15 laut/.test(await reihe().innerText()), 40000));
    pruefe('An: genau ein Ton und eine Vibration', await warteAuf(async () => { const n = await signale(s); return n[0] === vor[0] + 1 && n[1] === vor[1] + 1; }), String(await signale(s)));
    const chat = await communityChatAnlegen(); await pause(1500); vor = await signale(s);
    await schreiben(B, chat, `Hallo ${pruefHandle} G15 Erwähnung`);
    pruefe('Erwähnung liegt genau einmal in der Glocke', (await sql(`select count(*)::int n from notifications where user_id='${ICH}' and actor_id='${PARTNER}' and art='mention' and target_id='${chat}'`))[0].n === 1);
    await warteAuf(async () => (await signale(s))[0] > vor[0], 40000); await pause(20000);
    pruefe('Chat und Glocke zusammen geben einen Hinweis, nicht zwei', String(await signale(s)) === String([vor[0] + 1, vor[1] + 1]), `${vor} → ${await signale(s)}`);
    await s.reload(); await A.angemeldet(s); await A.bereich(s, 'settings');
    pruefe('Auswahl übersteht das Neuladen', /, An$/.test(await zeile(s, 'messenger', 'Vorschau anzeigen').getAttribute('aria-label')));
    return ctx;
  }),
  stummlisten: mitBestand(async (g, { B, gruppe, com, sprechen }) => {
    const [ctx, s] = await start(g); await A.bereich(s, 'settings');
    await zeile(s, 'messenger', 'Mitteilungen stummschalten').click(); await stumm(s, gruppeName);
    pruefe('Gruppe im Messenger stumm gespeichert', await gespeichert(M.stummSchluessel('messenger', 'g', gruppe), 'an')); await zu(s);
    const vor = await signale(s); await schreiben(B, gruppe, 'G15 stumme Gruppe'); await pause(6000);
    pruefe('Stumme Gruppe gibt kein Signal', String(await signale(s)) === String(vor));
    await zeile(s, 'messenger', 'Mitteilungen stummschalten').click(); await entstummen(s, gruppeName);
    pruefe('Gruppe entstummt', await gespeichert(M.stummSchluessel('messenger', 'g', gruppe), 'aus')); await zu(s);
    await zeile(s, 'videos', 'Mitteilungen stummschalten').click(); await stumm(s, partnerName);
    pruefe('Profil in Videos stumm gespeichert', await gespeichert(M.stummSchluessel('videos', 'p', PARTNER), 'an')); await entstummen(s, partnerName);
    pruefe('Profil in Videos entstummt', await gespeichert(M.stummSchluessel('videos', 'p', PARTNER), 'aus')); await zu(s);
    await zeile(s, 'communitys', 'Mitteilungen stummschalten').click(); await stumm(s, comName); await gespeichert(M.stummSchluessel('communities', 'c', com), 'an');
    pruefe('Im Bereich stumme Community: kein Push-to-Talk', (await sprechen(1)).length === 0);
    await entstummen(s, comName); await gespeichert(M.stummSchluessel('communities', 'c', com), 'aus'); await zu(s);
    pruefe('Entstummt: Push-to-Talk kommt genau einmal', (await sprechen(2)).length === 1);
    await zeile(s, 'communitys', 'Stummgeschaltete Communitys').click(); await stumm(s, comName); await pause(1200);
    pruefe('Community-Stummliste unterdrückt Push-to-Talk', (await sprechen(3)).length === 0); await entstummen(s, comName); await pause(1200); await zu(s);
    await zeile(s, 'communitys', 'Stummgeschaltete Profile').click(); await stumm(s, partnerName); await pause(1200);
    pruefe('Global stummes Profil unterdrückt Push-to-Talk', (await sprechen(4)).length === 0); await entstummen(s, partnerName); await pause(1200); await zu(s);
    pruefe('Nach allen Listen kommt Push-to-Talk wieder', (await sprechen(5)).length === 1);
    return ctx;
  }),
  ausnahmen: mitBestand(async (g, { sprechen }) => {
    const [ctx, s] = await start(g); await A.bereich(s, 'settings');
    const stand = async () => (await sql(`select stufe from visibility_settings where user_id='${ICH}' and bereich='ptt'`))[0]?.stufe;
    await zeile(s, 'communitys', 'Push-to-Talk-Benachrichtigungen').click(); await id(s, 'stufe-alle_bis_auf').click();
    pruefe('„Alle bis auf …" gespeichert', await warteAuf(async () => (await stand()) === 'alle_bis_auf'));
    await id(s, 'suche-feld').fill(partnerName); await text(s, partnerName).click();
    pruefe('Ausnahme gespeichert', await warteAuf(async () => (await sql(`select count(*)::int n from visibility_exceptions where user_id='${ICH}' and bereich='ptt'`))[0].n === 1));
    pruefe('Ausgenommene Person: keine Zustellung', (await sprechen(1)).length === 0);
    await id(s, 'stufe-alle').click(); await warteAuf(async () => (await stand()) === 'alle');
    pruefe('„Alle": Zustellung genau einmal', (await sprechen(2)).length === 1); await zu(s);
    await wahl(s, 'communitys', 'Vorschau anzeigen', 'Aus'); await gespeichert('vorschau:communities', 'Aus'); await glocke(s, 'communities');
    pruefe('Glocke ohne Vorschau: „Neue Mitteilung"', await warteAuf(() => sichtbar(text(s, 'Neue Mitteilung'))));
    await s.close(); pruefe('Bei geschlossenem Tab zugestellt', (await sprechen(3)).length === 1);
    const t = await ctx.newPage(); await t.goto(`${BASIS}/?bereich=communities&ansicht=profile`); await A.angemeldet(t); await id(t, 'profil-glocke').click();
    pruefe('Nach dem Öffnen stehen beide in der Glocke', await warteAuf(async () => (await t.getByText('Neue Mitteilung', { exact: true }).filter({ visible: true }).count()) >= 2));
    return ctx;
  }),
  ziele: mitBestand(async (g, { A: ich, B }) => {
    const [ctx, s] = await start(g); const beitraege = [];
    const vorher = await sql(`select status from follows where follower_id='${PARTNER}' and followee_id='${ICH}'`).catch(() => []);
    const neu = async (kind, d) => { const p = await db(ich.c.from('posts').insert({ user_id: ICH, kind, description: d }).select('id').single()); beitraege.push(p.id); return p.id; };
    const like = async (p) => { await db(B.c.from('post_likes').insert({ post_id: p, user_id: PARTNER })); };
    const oben = () => s.getByText(new RegExp('^' + partnerName + ' ')).filter({ visible: true }).first();
    try {
      await sql(`delete from follows where follower_id='${PARTNER}' and followee_id='${ICH}' returning follower_id`); await sql(`delete from notifications where user_id='${ICH}' and actor_id='${PARTNER}' returning id`);
      await db(B.c.from('follows').insert({ follower_id: PARTNER, followee_id: ICH }));
      const n = await sql(`select id,read_at from notifications where user_id='${ICH}' and actor_id='${PARTNER}'`); pruefe('Folgen: genau eine ungelesene Zeile', n.length === 1 && !n[0].read_at, String(n.length));
      await glocke(s, 'videos'); await oben().waitFor(); await new Promise((r) => setTimeout(r, 600)); await A.bilder('glocke-' + g); await oben().click();
      pruefe('Folgen öffnet das Profil des Partners', await warteAuf(async () => (await s.locator('#root').innerText()).includes(KONTO.partner.handle)));
      pruefe('Und ist danach gelesen', await warteAuf(async () => !!(await sql(`select read_at from notifications where id='${n[0].id}'`))[0]?.read_at));
      const clip = await neu('clip', 'G15 Clipziel'); await like(clip); await glocke(s, 'videos'); await oben().click();
      pruefe('Like auf Querformat öffnet den Player', await warteAuf(async () => (await s.getByLabel('Wiedergabeposition').count()) > 0 || await sichtbar(text(s, 'G15 Clipziel', false))));
      const weg = await neu('reel', 'G15 weg'); await like(weg); await glocke(s, 'videos'); await oben().waitFor(); await db(ich.c.from('posts').delete().eq('id', weg)); await oben().click();
      pruefe('Gelöschtes Ziel: Hinweis statt leerer Seite', await warteAuf(() => sichtbar(text(s, 'Dieser Beitrag ist nicht verfügbar', false))));
      const post = await neu('post', 'G15 Kommentarziel'); const k = await db(ich.c.from('comments').insert({ user_id: ICH, post_id: post, text: 'G15 gezielter Kommentar' }).select('id').single());
      await db(B.c.from('comment_likes').insert({ comment_id: k.id, user_id: PARTNER })); await glocke(s, 'videos'); await oben().click();
      pruefe('Kommentar-Like öffnet Beitrag und Kommentar', await warteAuf(() => sichtbar(text(s, 'G15 gezielter Kommentar', false))));
    } finally {
      if (beitraege.length) await sql(`delete from posts where user_id='${ICH}' and id in (${beitraege.map((x) => `'${x}'`).join(',')}) returning id`);
      await sql(`delete from follows where follower_id='${PARTNER}' and followee_id='${ICH}' returning follower_id`);
      if (vorher.length) await sql(`insert into follows(follower_id,followee_id,status) values('${PARTNER}','${ICH}','${vorher[0].status}') returning follower_id`);
    }
    return ctx;
  }),
};
A.laufen(GRUPPEN);
