#!/usr/bin/env node
/**
 * Messenger-Feedback 23.12., Kasten 1: Zurück führt dorthin, wo man herkam, und der
 * Name steht im Chatkopf senkrecht mittig. Echte Tipps im Browser, handy und desktop.
 *
 *   npm run test:expo-web-rueckweg      (NUR=…, GROESSE=handy|desktop, BILDER=<ordner>)
 *
 * Nur Lesen und Blättern: der Lauf legt in der Datenbank nichts an außer Anrufzeilen,
 * und die räumt er weg.
 */
const A = require('./expo-web-adapter.cjs');
const { id, idBeginn, text, KONTO, BASIS, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, ANNA = 'Anna Schmidt', GRUPPE = 'Projekt Team';
const da = (l) => l.isVisible().catch(() => false);
const bald = (l, ms = 8000) => warteAuf(() => da(l), ms);
const start = async (g, bereich, ansicht) => { const ctx = await A.fenster(g); const s = await ctx.newPage(); await A.anmelden(s); if (bereich) await A.bereich(s, bereich, ansicht); return [ctx, s]; };
const oeffne = async (s, bereich, ansicht) => { await s.goto(`${BASIS}/?bereich=${bereich}&ansicht=${ansicht}`); await A.angemeldet(s); };
/** Der Zurück-Pfeil. Ohne Beschriftung (alter Stand) die Stelle oben links. */
const pfeil = async (s) => {
  const l = s.getByLabel(/^Zurück/).filter({ visible: true }).last();
  if (await da(l)) await l.click(); else await s.mouse.click(27, 27);
};
/** Die größte rollbare Fläche: Stand lesen oder setzen. */
const rolle = (s, y) => s.evaluate((ziel) => {
  const f = [...document.querySelectorAll('div')].filter((e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return /auto|scroll/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 20 && r.height > 200 && r.width > 0; })
    .sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0];
  if (!f) return -1;
  if (ziel !== null) f.scrollTop = ziel;
  return Math.round(f.scrollTop);
}, y ?? null);
const rolleAuf = async (s, y) => { await s.waitForTimeout(600); await rolle(s, y); await s.waitForTimeout(200); return rolle(s); };
const beiInfo = (s) => bald(text(s, 'Kontaktinfo'));
const gleicheStelle = async (s, soll) => { await warteAuf(async () => Math.abs((await rolle(s)) - soll) <= 2, 4000); const ist = await rolle(s); return [Math.abs(ist - soll) <= 2, `soll ${soll}, ist ${ist}`]; };
const anrufeWeg = () => sql(`delete from messages where sender_id='${ICH}' and anruf_art is not null and created_at>now()-interval '10 minutes' returning id`);
const zurInfo = async (s) => { await oeffne(s, 'messenger', 'chats'); await A.chatOeffnen(s, ANNA); await text(s, ANNA).click(); if (!(await beiInfo(s))) throw new Error('Kontaktinfo geht nicht auf'); };

/** „Chat sperren“ fragt seit 24.12. nach dem Entsperrcode. Der Lauf legt einen eigenen an und nimmt ihn wieder weg. */
const CODE = 'Rueckweg-4711';
const codeDa = async () => (await sql(`insert into entsperrcodes(user_id,code_hash) values('${ICH}', extensions.crypt('${CODE}', extensions.gen_salt('bf',8))) on conflict do nothing returning user_id`)).length > 0;
const codeWeg = () => sql(`delete from entsperrcodes where user_id='${ICH}' returning user_id`);
const sperrSchalter = (s) => s.getByRole('switch', { name: 'Chat sperren' }).filter({ visible: true }).last();
const sperrFarbe = (s) => sperrSchalter(s).evaluate((e) => getComputedStyle(e.firstElementChild).backgroundColor);
const sperren = async (s) => { await sperrSchalter(s).click(); await id(s, 'chat-entsperren-code').fill(CODE); await id(s, 'chat-entsperren-pruefen').click(); };
const blattZu = (s) => warteAuf(async () => !(await da(id(s, 'chat-entsperren'))));

/** Läuft im Browser: Mitte des Namens gegen Mitte des Kopfes. */
const MASS = () => {
      const sicht = (e) => e.getBoundingClientRect().width > 0;
      const n = [...document.querySelectorAll('[data-testid="chat-kopf-name"]')].filter(sicht).at(-1), k = [...document.querySelectorAll('[data-testid="chat-kopf"]')].filter(sicht).at(-1);
      const st = [...document.querySelectorAll('[data-testid="chat-kopf-status"]')].filter(sicht).at(-1);
      const a = n.getBoundingClientRect(), b = k.getBoundingClientRect(), c = st?.getBoundingClientRect();
      return { ab: +((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2).toFixed(2), kopf: +b.height.toFixed(1), name: n.textContent, schrift: getComputedStyle(n).fontSize, status: st?.textContent ?? null, statusDrin: c ? c.bottom <= b.bottom && c.top >= a.bottom - 1 : true };
};

/** Steht genau dieser Beitrag bzw. dieses Reel im Bild (nicht nur im Baum)? */
const imBild = (s, pid, ms = 6000) => warteAuf(() => s.evaluate((k) => ['beitrag-', 'video-like-'].some((v) => [...document.querySelectorAll(`[data-testid="${v}${k}"]`)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight * 0.7 && r.bottom > 60 && r.top > -r.height / 2; })), pid), ms);

/** Bekannt seit vor Kasten 1, gemessen am 23.12.2026 am Basisstand 7bd6e0ef: ein Reel verlassen, während es noch anläuft. */
const ALT = /play\(\) request was interrupted because the media was removed/;

const GRUPPEN = {
  /** 1.1 — jede Unterseite der Kontaktinfo, Pfeil und Scrollstelle. */
  async kontaktinfo(g) {
    const [ctx, s] = await start(g);
    const [anna] = await sql(`select handle from profiles where handle='@anna'`);
    const ziele = [
      ['Videos-Profil', () => text(s, `${anna.handle} · Videos`), () => bald(id(s, 'profil-folgen')), pfeil],
      ['Community-Profil', () => text(s, `${anna.handle} · Communitys`), () => bald(id(s, 'profil-folgen')), pfeil],
      ['Audioanruf', () => text(s, 'Audioanruf'), () => bald(s.getByLabel('Auflegen')), (x) => x.getByLabel('Auflegen').click()],
      ['Videoanruf', () => text(s, 'Videoanruf'), () => bald(s.getByLabel('Auflegen')), (x) => x.getByLabel('Auflegen').click()],
      ['Story', () => s.getByLabel(`Story von ${ANNA} ansehen`).filter({ visible: true }).last(), () => bald(id(s, 'story-betrachter')), (x) => id(x, 'story-schliessen').click()],
      ['gemeinsame Gruppe', () => text(s, GRUPPE), () => bald(id(s, 'chat-eingabe')), (x) => id(x, 'chat-zurueck').click()],
    ];
    try {
      for (const [name, knopf, offen, zu] of ziele) {
        await zurInfo(s);
        const gerollt = await rolleAuf(s, { 'gemeinsame Gruppe': 4000, Story: 20 }[name] ?? 90);
        // Playwright rollt vor dem Tipp selbst, wenn der Knopf verdeckt ist: es zählt die Stelle beim Tipp.
        await s.evaluate(() => { window.__tipp = null; document.addEventListener('pointerdown', () => { const f = [...document.querySelectorAll('div')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 20 && e.clientHeight > 200 && e.getBoundingClientRect().width > 0).sort((x, y) => y.clientHeight * y.clientWidth - x.clientHeight * x.clientWidth)[0]; window.__tipp = Math.round(f.scrollTop); }, { capture: true, once: true }); });
        await knopf().click(); const soll = await s.evaluate(() => window.__tipp); if (soll !== gerollt) console.log(`       Playwright hat vor dem Tipp gerollt: ${gerollt} → ${soll}`);
        if (!(await offen())) { pruefe(`${name} öffnet sich`, false); continue; }
        await zu(s);
        const zurueck = await beiInfo(s);
        const [gleich, wo] = zurueck ? await gleicheStelle(s, soll) : [false, 'nicht in der Kontaktinfo'];
        pruefe(`Kontaktinfo → ${name} → Zurück: dieselbe Kontaktinfo, dieselbe Stelle (${soll})`, zurueck && gleich, wo);
      }
      await pfeil(s); pruefe('Danach führt Zurück in den Chat mit Anna', await bald(id(s, 'chat-eingabe')));
      await pfeil(s); pruefe('Und dann in die Chatliste', await warteAuf(async () => !(await da(id(s, 'chat-eingabe'))) && await idBeginn(s, 'chat-').count() > 3));
    } finally { await anrufeWeg(); }
    return ctx;
  },
  /** 1.2 — Gruppeninfo und Community-Chat-Info. */
  async gruppeninfo(g) {
    const [ctx, s] = await start(g);
    const infoAuf = async () => { await oeffne(s, 'messenger', 'chats'); await A.chatOeffnen(s, GRUPPE); await text(s, GRUPPE).click(); if (!(await bald(text(s, 'Gruppeninfo')))) throw new Error('Gruppeninfo geht nicht auf'); };
    try {
      await infoAuf(); const soll = await rolleAuf(s, 4000);
      const mitglied = s.getByLabel(/^Anna Schmidt/).filter({ visible: true }).last();
      await (await da(mitglied) ? mitglied : text(s, ANNA)).click(); await warteAuf(async () => !(await da(text(s, 'Gruppeninfo'))));
      await pfeil(s);
      const drin = await bald(text(s, 'Gruppeninfo')); const [gleich, wo] = drin ? await gleicheStelle(s, soll) : [false, 'nicht in der Gruppeninfo'];
      pruefe(`Gruppeninfo → Mitglied → Zurück: dieselbe Stelle (${soll})`, drin && gleich, wo);
      for (const art of ['Audioanruf', 'Videoanruf']) {
        await infoAuf(); await s.getByLabel(art, { exact: true }).filter({ visible: true }).last().click(); await bald(s.getByLabel('Auflegen')); await s.getByLabel('Auflegen').click();
        pruefe(`Gruppeninfo → ${art} → Zurück in die Gruppeninfo`, await bald(text(s, 'Gruppeninfo')));
      }
      await pfeil(s); pruefe('Danach führt Zurück in die Gruppe', await bald(id(s, 'chat-eingabe')));
    } finally { await anrufeWeg(); }
    return ctx;
  },
  async communityinfo(g) {
    const [ctx, s] = await start(g);
    try {
      const auf = async () => {
        await oeffne(s, 'communities', 'chats'); const z = idBeginn(s, 'chat-').first(); await z.waitFor(); const name = (await z.innerText()).split('\n').find((t) => t.trim().length > 2);
        await z.click(); await id(s, 'chat-eingabe').waitFor(); await text(s, name).click(); if (!(await bald(text(s, 'Chat-Info')))) throw new Error('Chat-Info geht nicht auf: ' + name); return name;
      };
      for (const [was, knopf, offen, zu] of [
        ['Videos-Profil', () => s.getByText(/ · Videos$/).filter({ visible: true }).last(), () => bald(id(s, 'profil-folgen')), pfeil],
        ['Community-Profil', () => s.getByText(/ · Communitys$/).filter({ visible: true }).last(), () => bald(id(s, 'profil-folgen')), pfeil],
        ['Audioanruf', () => text(s, 'Audioanruf'), () => bald(s.getByLabel('Auflegen')), (x) => x.getByLabel('Auflegen').click()],
      ]) {
        await auf(); const soll = await rolleAuf(s, 60); await knopf().click(); if (!(await offen())) { pruefe(`${was} öffnet sich`, false); continue; } await zu(s);
        const drin = await bald(text(s, 'Chat-Info')); const [gleich, wo] = drin ? await gleicheStelle(s, soll) : [false, 'nicht in der Chat-Info'];
        pruefe(`Community-Chat-Info → ${was} → Zurück: dieselbe Stelle (${soll})`, drin && gleich, wo);
      }
      await text(s, 'Nachricht').click(); pruefe('„Nachricht“ führt in den Chat', await bald(id(s, 'chat-eingabe')));
      await pfeil(s); pruefe('Von dort geht Zurück in die Liste, nicht in die Info', await warteAuf(async () => !(await da(id(s, 'chat-eingabe'))) && !(await da(text(s, 'Chat-Info')))));
    } finally { await anrufeWeg(); }
    return ctx;
  },
  /** 1.3 — Chat → Info → Profil → Beitrag: nur Pfeil, nur Browser, gemischt. */
  async kette(g) {
    const [ctx, s] = await start(g);
    const hin = async () => {
      await zurInfo(s); const soll = await rolleAuf(s, 90);
      await s.getByText(/ · Videos$/).filter({ visible: true }).last().click(); await id(s, 'profil-folgen').waitFor();
      const k = idBeginn(s, 'profil-kachel-').first(); await k.waitFor(); const kachel = (await k.getAttribute('data-testid')).slice(14); await k.scrollIntoViewIfNeeded(); await k.click();
      await warteAuf(async () => !(await da(id(s, 'profil-folgen')))); return [soll, kachel];
    };
    const wege = { 'nur Pfeil': [pfeil, pfeil, pfeil, pfeil], 'nur Browser-Zurück': [1, 1, 1, 1].map(() => (x) => x.goBack()), gemischt: [pfeil, (x) => x.goBack(), pfeil, (x) => x.goBack()], 'gemischt andersherum': [(x) => x.goBack(), pfeil, (x) => x.goBack(), pfeil] };
    for (const [name, w] of Object.entries(wege)) {
      const [soll, kachel] = await hin();
      const amBeitrag = await da(id(s, 'feed-zurueck')) ? await imBild(s, kachel) : await da(s.getByLabel('Wiedergabeposition'));
      await A.bilder(`kette-${name.replace(/ /g, '-')}-${g}`);
      await w[0](s); const profil = await bald(id(s, 'profil-folgen'));
      await w[1](s); const info = await beiInfo(s); const [gleich, wo] = info ? await gleicheStelle(s, soll) : [false, '-'];
      await w[2](s); const chat = await bald(id(s, 'chat-eingabe'));
      await w[3](s); const liste = await warteAuf(async () => !(await da(id(s, 'chat-eingabe'))) && await idBeginn(s, 'chat-').count() > 3);
      pruefe(`${name}: Beitrag → Profil → Info → Chat → Liste`, !!amBeitrag && profil && info && gleich && chat && liste, JSON.stringify({ kachel, amBeitrag: !!amBeitrag, profil, info, wo, chat, liste }));
    }
    // Vorwärts nach zweimal Pfeil: der Verlauf ist derselbe, keine doppelten Einträge.
    await hin(); await pfeil(s); await bald(id(s, 'profil-folgen')); await pfeil(s); await beiInfo(s); await s.waitForTimeout(300);
    await s.goForward(); pruefe('Browser-Vorwärts führt wieder ins Profil', await bald(id(s, 'profil-folgen')));
    // Zwei schnelle Pfeile hintereinander.
    await hin(); await s.evaluate(() => { const p = () => [...document.querySelectorAll('[aria-label="Zurück"]')].filter((e) => e.getBoundingClientRect().width).at(-1); p()?.click(); return new Promise((r) => setTimeout(() => { p()?.click(); r(); }, 60)); });
    pruefe('Zwei schnelle Pfeile landen in der Info', await beiInfo(s)); await s.goBack(); pruefe('Browser-Zurück danach im Chat', await bald(id(s, 'chat-eingabe')));
    return ctx;
  },
  /** 1.3 — außerhalb des Messengers. */
  async bereiche(g) {
    const [ctx, s] = await start(g);
    // Videos: Suche → Profil → Follower → Profil → zurück.
    await oeffne(s, 'videos', 'search'); await id(s, 'suche-feld').fill('Anna'); await text(s, ANNA, false).click(); await id(s, 'profil-folgen').waitFor();
    await text(s, 'Follower').click(); await s.getByLabel('Zurück zum Profil').waitFor(); await pfeil(s); pruefe('Videos: Profil → Follower → Zurück', await bald(id(s, 'profil-folgen')));
    const k = idBeginn(s, 'profil-kachel-').first(); if (await bald(k)) { await k.scrollIntoViewIfNeeded(); await k.click(); await s.waitForTimeout(800); await pfeil(s); }
    pruefe('Videos: Profil → Beitrag → Zurück', await bald(id(s, 'profil-folgen')));
    await pfeil(s); pruefe('Videos: danach wieder in der Suche', await bald(id(s, 'suche-feld')));
    // Querformat → Hashtag → zurück.
    await oeffne(s, 'videos', 'landscape'); await idBeginn(s, 'clip-').first().click(); await s.getByText(/^#\w+$/).filter({ visible: true }).first().click();
    await warteAuf(async () => !(await da(s.getByLabel('Wiedergabeposition')))); await pfeil(s); pruefe('Videos: Clip → Hashtag → Zurück zum Clip', await bald(s.getByLabel('Wiedergabeposition')));
    await pfeil(s); pruefe('Videos: danach die Querformat-Übersicht', await warteAuf(async () => await idBeginn(s, 'clip-').count() > 1));
    // Eigenes Profil → Kachel → zurück.
    await oeffne(s, 'videos', 'profile'); const eigen = s.getByLabel(/^Beitrag 1 öffnen/).filter({ visible: true }).first();
    if (await bald(eigen)) { await eigen.click(); await warteAuf(async () => !(await da(id(s, 'profil-handle')))); await pfeil(s); pruefe('Videos: eigenes Profil → Beitrag → Zurück', await bald(id(s, 'profil-handle'))); }
    // Communitys: Community → Mitglieder → Profil → zurück.
    await oeffne(s, 'communities', 'home'); await text(s, 'Design Systeme').click(); await id(s, 'community-mitglieder').click(); const m = s.locator('[aria-label$=" öffnen"]:not([aria-disabled="true"])').filter({ visible: true }).filter({ hasText: '@' }).first(); await m.waitFor(); await m.click(); await id(s, 'profil-folgen').waitFor(); await pfeil(s);
    pruefe('Communitys: Mitgliederliste → Profil → Zurück in die Mitgliederliste', await bald(s.getByLabel('Zurück zur Community'))); await pfeil(s); pruefe('Communitys: danach die Community', await bald(id(s, 'community-mitglieder')));
    const ut = idBeginn(s, 'unterthema-').filter({ hasText: '#' }).first(); await ut.click(); await id(s, 'chat-eingabe').waitFor(); await pfeil(s); pruefe('Communitys: Unterthema → Zurück zur Community', await bald(id(s, 'community-mitglieder')));
    // Einstellungen: Mein Verlauf → Beitrag → zurück.
    const b = (await sql(`select p.id from posts p join profiles r on r.id=p.user_id where r.handle='@anna' and p.kind='post' limit 1`))[0].id;
    // Der Verlauf braucht einen Beitrag, egal mit welchem Prüfkonto.
    const neu = await sql(`insert into post_likes(user_id, post_id) values ('${ICH}','${b}') on conflict do nothing returning post_id`); const likeWeg = () => neu.length ? sql(`delete from post_likes where user_id='${ICH}' and post_id='${b}' returning post_id`) : null;
    try {
    await oeffne(s, 'messenger', 'chats'); await A.bereich(s, 'settings'); const zeile = s.getByRole('button', { name: /^Mein Verlauf/ }).first(); await zeile.scrollIntoViewIfNeeded(); const soll = await rolle(s); await zeile.click(); await s.waitForTimeout(1200);
    for (const [was, wort] of [['Beitrag', 'Oben angekommen'], ['Reel', 'Sonnenaufgang|Home-Office'], ['Querformat', 'Sonntagsküche']]) {
      const eintrag = s.getByText(new RegExp(wort)).filter({ visible: true }).first();
      if (!(await bald(eintrag))) { pruefe(`Einstellungen: „Mein Verlauf“ zeigt ${was}`, false); break; }
      await eintrag.click(); const weg = await warteAuf(async () => !(await da(id(s, 'einstellungen-oberthema')))); await s.waitForTimeout(500);
      if (was === 'Beitrag') await A.bilder(`verlauf-beitrag-${g}`);
      await pfeil(s); const [gleich, wo] = await gleicheStelle(s, soll);
      pruefe(`Einstellungen: Mein Verlauf → ${was} → Zurück in die offene Liste, dahinter dieselbe Stelle`, !!weg && await bald(s.getByText(new RegExp(wort)).filter({ visible: true }).first()) && await da(id(s, 'einstellungen-oberthema')) && gleich, wo);
      if (was === 'Beitrag') await A.bilder(`verlauf-zurueck-${g}`);
    }
    } finally { await likeWeg(); }
    return ctx;
  },
  /** Schnittstelle @-Namen: Chat und Kommentar öffnen das Profil, Zurück führt an dieselbe Stelle. */
  async atname(g) {
    const [ctx, s] = await start(g); const wort = 'Rückweg ' + Date.now().toString(36);
    const link = () => s.getByRole('link', { name: '@bob' }).or(s.getByText('@bob', { exact: true })).filter({ visible: true }).last();
    const b = (await sql(`select p.id from posts p join profiles r on r.id=p.user_id where r.handle='@anna' and p.kind='post' limit 1`))[0].id;
    try {
      await A.chatOeffnen(s, ANNA); await id(s, 'chat-eingabe').fill(`${wort} @bob`); await id(s, 'chat-senden').click();
      await link().click(); pruefe('Chat: @-Name öffnet das Profil', await bald(id(s, 'profil-folgen')));
      await pfeil(s); pruefe('Chat: Zurück führt in denselben Chat', await bald(id(s, 'chat-eingabe')) && await bald(text(s, wort, false)));
      await link().click(); await bald(id(s, 'profil-folgen')); await s.goBack(); pruefe('Chat: Browser-Zurück ebenso', await bald(id(s, 'chat-eingabe')) && await bald(text(s, wort, false)));
      await s.goto(`${BASIS}/?beitrag=${b}`); await id(s, 'beitrag-kommentar-' + b).click(); await id(s, 'kommentar-eingabe').fill(`${wort} @bob`); await id(s, 'kommentar-senden').click(); await text(s, wort, false).waitFor(); await s.waitForTimeout(600);
      await link().click(); pruefe('Kommentar: @-Name öffnet das Profil', await bald(id(s, 'profil-folgen')));
      await pfeil(s); pruefe('Kommentar: Zurück führt zum selben Beitrag, das Kommentarblatt ist wieder offen', await imBild(s, b) && await bald(id(s, 'kommentar-eingabe')) && await bald(text(s, wort, false)));
    } finally {
      await sql(`delete from messages where sender_id='${ICH}' and text like '${wort}%' returning id`); await sql(`delete from comments where user_id='${ICH}' and text like '${wort}%' returning id`);
    }
    return ctx;
  },
  /** 1.3 — dieselbe Ansicht zweimal in der Kette: jeder Schritt einzeln, gleich mit welchem Zurück. */
  async doppelt(g) {
    const [ctx, s] = await start(g);
    const wo = async () => {
      if (await da(id(s, 'story-betrachter'))) return 'story'; if (await da(s.getByLabel('Wiedergabeposition'))) return 'clip';
      if (await da(id(s, 'profil-folgen'))) return 'profil'; if (await da(text(s, 'Kontaktinfo'))) return 'info';
      if (await da(id(s, 'feed-zurueck'))) return 'beitrag'; if (await da(id(s, 'chat-eingabe'))) return 'chat'; return 'liste';
    };
    const bei = (soll) => warteAuf(async () => (await wo()) === soll, 5000);
    const app = async (x) => ((await wo()) === 'story' ? id(x, 'story-schliessen').click() : pfeil(x)), browser = (x) => x.goBack();
    const posten = await sql(`select p.id, p.kind from posts p join profiles r on r.id=p.user_id where r.handle='@anna'`); const nach = (k) => posten.find((p) => p.kind === k).id;
    const kachel = async (k) => { const l = id(s, 'profil-kachel-' + nach(k)); await l.scrollIntoViewIfNeeded(); await l.click(); };
    const autor = () => s.getByText(ANNA, { exact: true }).filter({ visible: true }).first().click();
    const profilAuf = async () => { await zurInfo(s); await s.getByText(/ · Videos$/).filter({ visible: true }).last().click(); await bei('profil'); };
    const faelle = {
      'Profil → Clip → dasselbe Profil': [async () => { await profilAuf(); await kachel('clip'); await bei('clip'); await autor(); await bei('profil'); }, ['clip', 'profil', 'info', 'chat', 'liste']],
      'Profil → Beitrag → Profil → derselbe Beitrag': [async () => { await profilAuf(); await kachel('post'); await bei('beitrag'); await autor(); await bei('profil'); await kachel('post'); await bei('beitrag'); }, ['profil', 'beitrag', 'profil', 'info', 'chat', 'liste']],
      'Story → nächste Story → Profil': [async () => { await oeffne(s, 'messenger', 'chats'); await s.getByLabel(`Story von ${ANNA} ansehen`).filter({ visible: true }).last().click(); await bei('story'); await id(s, 'story-weiter').click(); await s.waitForTimeout(250); await s.getByLabel('Autorenprofil öffnen').click(); await bei('profil'); }, ['story', 'liste']],
    };
    for (const [name, [hin, weg]] of Object.entries(faelle)) for (const [wie, schritt] of [['Pfeil', () => app], ['Browser', () => browser], ['gemischt', (i) => (i % 2 ? app : browser)], ['andersherum', (i) => (i % 2 ? browser : app)]]) {
      await hin(); await s.waitForTimeout(300); const ist = [];
      for (const [i, soll] of weg.entries()) { await schritt(i)(s); await bei(soll); await s.waitForTimeout(150); ist.push(await wo()); if (ist.at(-1) !== soll) break; }
      pruefe(`${name}, ${wie}: ${weg.join(' → ')}`, ist.join() === weg.join(), ist.join(' → '));
    }
    return ctx;
  },
  /** Zahnrad im Profil ist ein neuer Besuch: keine alte Liste, keine alte Stelle. */
  async einstellungsbesuch(g) {
    const [ctx, s] = await start(g); await A.bereich(s, 'settings'); await s.waitForTimeout(500);
    const zeile = s.getByRole('button', { name: /^Mein Verlauf/ }).first(); await zeile.scrollIntoViewIfNeeded(); await zeile.click();
    const e = s.getByText(/Oben angekommen|Sonnenaufgang|Sonntagsküche|Expo SDK/).filter({ visible: true }).first(); await e.waitFor(); await e.click(); await warteAuf(async () => !(await da(id(s, 'einstellungen-oberthema')))); await s.waitForTimeout(400);
    // Ohne Neuladen: oben auf „Profil“, dann über das Zahnrad.
    await s.getByLabel('Profil', { exact: true }).or(s.getByRole('tab', { name: 'Profil' })).filter({ visible: true }).first().click(); await bald(id(s, 'profil-handle'));
    await id(s, 'profil-einstellungen').click();
    pruefe('Zahnrad öffnet die Einstellungen', await bald(id(s, 'einstellungen-oberthema'))); await s.waitForTimeout(900);
    pruefe('„Mein Verlauf“ geht dabei nicht wieder auf', !(await da(s.locator('[role="dialog"]').filter({ visible: true }).first())));
    return ctx;
  },
  /** 1.3 — Feed gescrollt → Profil → zurück: derselbe Beitrag, dasselbe Reel. */
  async feedstelle(g) {
    const [ctx, s] = await start(g);
    const imFenster = (v) => s.evaluate((anfang) => { const t = [...document.querySelectorAll(`[data-testid^="${anfang}"]`)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.top < innerHeight; }); return t[0]?.dataset.testid ?? null; }, v);
    for (const [feed, sub, anfang, weit] of [['Home-Feed', 'home', 'beitrag-like-', () => 900], ['Reels', 'portrait', 'video-like-', () => 'zwei']]) {
      for (const [wie, zurueck] of [['Pfeil', pfeil], ['Browser-Zurück', (x) => x.goBack()]]) {
        await oeffne(s, 'videos', sub); await idBeginn(s, anfang).first().waitFor(); await s.waitForTimeout(1200);
        // Alle fremden Autoren: welcher Beitrag wo steht, hängt vom Ranking ab.
        const namen = (await sql(`select distinct r.name from profiles r join posts p on p.user_id=r.id where r.id<>'${ICH}'`)).map((r) => r.name);
        const hoehe = await s.evaluate(() => { const f = [...document.querySelectorAll('div')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientHeight > 300 && e.getBoundingClientRect().width > 0).sort((x, y) => y.clientHeight * y.clientWidth - x.clientHeight * x.clientWidth)[0]; return f.clientHeight; });
        // Beitrag 2 oder 3 so rollen, dass sein Name oben im Bild steht.
        const y = weit() === 'zwei' ? 2 * hoehe : await (async () => { await rolle(s, 900); await s.waitForTimeout(300); return s.evaluate((v) => { const f = [...document.querySelectorAll('div')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientHeight > 300 && e.getBoundingClientRect().width > 0).sort((p, q) => q.clientHeight * q.clientWidth - p.clientHeight * p.clientWidth)[0]; const k = [...document.querySelectorAll('[data-testid^="beitrag-"]')].filter((e) => new RegExp('^beitrag-[0-9a-f]{8}-').test(e.dataset.testid) && e.getBoundingClientRect().width > 0 && v.namen.some((n) => e.innerText.includes(n))).map((e) => e.getBoundingClientRect().top - f.getBoundingClientRect().top + f.scrollTop).filter((t) => t > 300)[0]; return Math.round(k - 60); }, { namen }); })();
        const soll = await rolleAuf(s, y); await s.waitForTimeout(900); const vorher = await imFenster(anfang);
        
        let auf = false; for (const n of namen) { const l = s.getByText(n, { exact: true }).filter({ visible: true }); for (let i = 0; i < await l.count() && !auf; i++) { const k = await l.nth(i).boundingBox(); if (k && k.y > 120 && k.y < 780) { await l.nth(i).click(); auf = await bald(id(s, 'profil-folgen'), 4000); } } if (auf) break; }
        await zurueck(s); const [gleich, wo] = await gleicheStelle(s, soll); const nachher = await imFenster(anfang);
        pruefe(`${feed} → Profil → ${wie}: dieselbe Stelle (${soll}), derselbe Beitrag`, auf && soll > 0 && gleich && !!vorher && vorher === nachher, JSON.stringify({ auf, wo, vorher, nachher }));
      }
    }
    return ctx;
  },
  /** Die Kachel öffnet den Beitrag, der auf ihr steht — nicht den obersten im Feed. */
  async ziel(g) {
    const [ctx, s] = await start(g);
    const alle = await sql(`select p.id, p.kind from posts p join profiles r on r.id=p.user_id where r.handle='@anna' and p.kind in ('post','reel') order by p.kind, p.created_at limit 6`);
    for (const p of alle) { await s.goto(`${BASIS}/?beitrag=${p.id}`); pruefe(`${p.kind} ${p.id.slice(-4)} steht im Bild`, await imBild(s, p.id)); }
    await A.bilder(`ziel-${g}`);
    return ctx;
  },
  /** Gehört nicht zum Rückweg: wirft das Verlassen eines Reels auch ohne ihn? */
  async reelverlassen(g) {
    const [ctx, s] = await start(g);
    for (let i = 1; i <= 4; i++) {
      await oeffne(s, 'videos', 'profile'); const k = s.getByLabel(new RegExp(`^Beitrag ${i} öffnen`)).filter({ visible: true }).first(); if (!(await bald(k, 4000))) break;
      await k.click(); await warteAuf(async () => !(await da(id(s, 'profil-handle')))); await s.waitForTimeout(150); await s.goBack(); await bald(id(s, 'profil-handle')); console.log(`       ${i}: ${ctx.protokoll.fehler.length} Fehler`);
    }
    return ctx;
  },
  /** Befunde der Gegenprüfung (Runde 1): Kette, Bereichswechsel, Verlassen, Sperre, Link, kürzerer Inhalt. */
  async gegenpruefung(g) {
    const [ctx, s] = await start(g); const wort = 'RW ' + Date.now().toString(36);
    const anna = (await sql(`select id from profiles where handle='@anna'`))[0].id;
    const chat = async (name, gruppe, bereich = 'messenger') => {
      const c = (await sql(`insert into chats(name,is_group,created_by,bereich,anfrage_zustand,messenger_anfrage) values ('${name}',${gruppe},'${ICH}','${bereich}','angenommen','${gruppe ? 'keine' : 'angenommen'}') returning id`))[0].id;
      await sql(`insert into chat_members(chat_id,user_id) values ('${c}','${ICH}'),('${c}','${anna}') returning chat_id`); await sql(`insert into messages(chat_id,sender_id,text) values ('${c}','${anna}','${wort}') returning id`); return c;
    };
    const infoAuf = async (name) => { await oeffne(s, 'messenger', 'chats'); await A.chatOeffnen(s, name); await text(s, name).click(); if (!(await bald(text(s, 'Gruppeninfo')))) throw new Error('Gruppeninfo geht nicht auf'); };
    const mitglied = async () => { const m = s.getByLabel(/^Anna Schmidt/).filter({ visible: true }).last(); await (await da(m) ? m : text(s, ANNA)).click(); };
    const liste = () => warteAuf(async () => !(await da(id(s, 'chat-eingabe'))) && !(await da(text(s, 'Gruppeninfo'))) && await idBeginn(s, 'chat-').count() > 3);
    const imChat = (name) => warteAuf(async () => await da(id(s, 'chat-eingabe')) && (await id(s, 'chat-kopf-name').filter({ visible: true }).last().innerText()) === name);
    const angelegt = [];
    try {
      // 1: Gruppe → Info → Mitglied → dieselbe Gruppe: jeder Schritt einzeln.
      for (const [wie, zu] of [['Pfeil', pfeil], ['Browser', (x) => x.goBack()]]) {
        await infoAuf(GRUPPE); await mitglied(); await beiInfo(s); await text(s, GRUPPE).click(); await bald(id(s, 'chat-eingabe'));
        const ist = []; await zu(s); ist.push(await beiInfo(s)); await zu(s); ist.push(await bald(text(s, 'Gruppeninfo'))); await zu(s); ist.push(await imChat(GRUPPE)); await zu(s); ist.push(await liste());
        pruefe(`Gruppe → Info → Mitglied → dieselbe Gruppe, ${wie}: einzeln zurück`, ist.every(Boolean), ist.join());
      }
      // 4: Sperre schalten → Mitglied → zurück.
      await infoAuf(GRUPPE); const stand = () => sperrFarbe(s);
      const gid = (await sql(`select c.id from chats c join chat_members m on m.chat_id=c.id where c.name='${GRUPPE}' and m.user_id='${ICH}'`))[0].id;
      const altDb = (await sql(`select is_locked from chat_members where chat_id='${gid}' and user_id='${ICH}'`))[0].is_locked; await s.waitForTimeout(500); const alt = await stand(); const eigen = await codeDa(); try { await sperren(s); await blattZu(s); } finally { if (eigen) await codeWeg(); } await s.waitForTimeout(700); const neu = await stand(); await mitglied(); await beiInfo(s); await pfeil(s); await bald(text(s, 'Gruppeninfo'));
      pruefe('Gruppeninfo: „Chat sperren“ bleibt nach Mitglied → Zurück', alt !== neu && await warteAuf(async () => (await stand()) === neu, 3000), `${alt} → ${neu} → ${await stand()}`);
      await sql(`update chat_members set is_locked=${altDb} where chat_id='${gid}' and user_id='${ICH}' returning chat_id`);
      // 3: Gruppe verlassen → Browser-Zurück und Vorwärts zeigen sie nicht mehr.
      const weg = wort + ' weg'; angelegt.push(await chat(weg, true)); await infoAuf(weg); await text(s, 'Gruppe verlassen').click(); await s.waitForTimeout(400); await text(s, 'Gruppe verlassen').click();
      pruefe('Gruppe verlassen führt in die Chatliste', await liste());
      const nie = []; for (const [n, f] of [['vor', 'goForward'], ['vor', 'goForward'], ['zurück', 'goBack'], ['zurück', 'goBack']]) { await s[f]().catch(() => {}); await s.waitForTimeout(500); if (await da(text(s, 'Gruppeninfo')) || await da(text(s, weg))) nie.push(n); }
      pruefe('Browser-Vorwärts und -Zurück öffnen die verlassene Gruppe nicht', !nie.length, nie.join());
      // 2: Community-Chat-Info → Messenger-Chat: Zurück in die Info, der Kopf führt in die Kontaktinfo.
      const cc = await chat(ANNA, false, 'community'); angelegt.push(cc);
      await oeffne(s, 'communities', 'chats'); await id(s, 'chat-' + cc).click(); await bald(id(s, 'chat-eingabe')); await text(s, ANNA).click(); await bald(text(s, 'Chat-Info')); await text(s, 'Zum Messenger-Chat').click();
      const drin = await bald(id(s, 'chat-eingabe')); await text(s, ANNA).click(); const kontakt = await beiInfo(s); await pfeil(s); await bald(id(s, 'chat-eingabe')); await pfeil(s);
      pruefe('Community-Chat-Info → Messenger-Chat → Kontaktinfo → zurück → zurück in die Chat-Info', drin && kontakt && await bald(text(s, 'Chat-Info')), JSON.stringify({ drin, kontakt }));
      // 9: Der Inhalt ist kürzer geworden: ans Ende statt nach oben.
      const fenster = s.viewportSize(); await zurInfo(s); const tief = await rolleAuf(s, 9000); await text(s, GRUPPE).click(); await bald(id(s, 'chat-eingabe'));
      await s.setViewportSize({ width: fenster.width, height: fenster.height + 250 }); await id(s, 'chat-zurueck').click(); await beiInfo(s); await s.waitForTimeout(2200);
      const [y, max] = await s.evaluate(() => { const f = [...document.querySelectorAll('div')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 20 && e.clientHeight > 200 && e.getBoundingClientRect().width > 0).sort((p, q) => q.clientHeight * q.clientWidth - p.clientHeight * p.clientWidth)[0]; return [Math.round(f.scrollTop), f.scrollHeight - f.clientHeight]; });
      pruefe(`Kontaktinfo inzwischen kürzer (${tief} → ${max}): am Ende statt oben`, max < tief - 50 && Math.abs(y - max) <= 2, `steht bei ${y}`); await s.setViewportSize(fenster);
    } finally { if (angelegt.length) await sql(`delete from chats where id in (${angelegt.map((c) => `'${c}'`).join()}) returning id`); }
    // 5: Mitgliederliste ist ein eigener Schritt im Browser.
    await oeffne(s, 'communities', 'home'); await text(s, 'Design Systeme').click(); await id(s, 'community-mitglieder').click(); const m = s.locator('[aria-label$=" öffnen"]:not([aria-disabled="true"])').filter({ visible: true }).filter({ hasText: '@' }).first(); await m.waitFor(); await m.click(); await id(s, 'profil-folgen').waitFor();
    await s.goBack(); const inListe = await bald(s.getByLabel('Zurück zur Community')); await s.goBack(); const inCommunity = await bald(id(s, 'community-mitglieder')) && !(await da(s.getByLabel('Zurück zur Community'))); await s.goBack();
    pruefe('Community → Mitglieder → Profil: Browser-Zurück einzeln', inListe && inCommunity && await warteAuf(async () => !(await da(id(s, 'community-mitglieder')))), `${inListe},${inCommunity}`);
    // 6: Mein Verlauf → Beitrag, zurück, vor, zurück.
    const b = (await sql(`select p.id from posts p join profiles r on r.id=p.user_id where r.handle='@anna' and p.kind='post' limit 1`))[0].id;
    const neuL = await sql(`insert into post_likes(user_id, post_id) values ('${ICH}','${b}') on conflict do nothing returning post_id`);
    try {
      await oeffne(s, 'messenger', 'chats'); await A.bereich(s, 'settings'); const zeile = s.getByRole('button', { name: /^Mein Verlauf/ }).first(); await zeile.scrollIntoViewIfNeeded(); await zeile.click();
      const e = () => s.locator('[role="dialog"]').getByText(/Oben angekommen/).filter({ visible: true }).first(); await e().waitFor(); await e().click(); await warteAuf(async () => !(await da(id(s, 'einstellungen-oberthema')))); await s.waitForTimeout(400);
      await s.goBack(); const eins = await bald(e()); await s.goForward(); const vor = await warteAuf(async () => !(await da(id(s, 'einstellungen-oberthema')))); await s.waitForTimeout(400); await s.goBack();
      pruefe('Mein Verlauf → Beitrag → zurück → vor → zurück: Liste wieder offen', eins && vor && await bald(e()), `${eins},${vor}`);
    } finally { if (neuL.length) await sql(`delete from post_likes where user_id='${ICH}' and post_id='${b}' returning post_id`); }
    // 7: Die Leiste geht vorwärts, auch zurück in den Bereich von eben.
    await oeffne(s, 'messenger', 'chats'); await A.bereich(s, 'videos'); await s.waitForTimeout(400); await A.bereich(s, 'messenger'); await s.waitForTimeout(400); await s.goBack(); await s.waitForTimeout(500); const in1 = await s.evaluate(() => location.search); await s.goBack(); await s.waitForTimeout(500);
    pruefe('Messenger → Videos → Messenger: Browser-Zurück führt zu Videos, dann Messenger', /bereich=videos/.test(in1) && /bereich=messenger/.test(await s.evaluate(() => location.search)), in1);
    // 8: Geteilter Link → Pfeil → Neuladen.
    for (const [wie, zu] of [['Pfeil', pfeil], ['Browser', (x) => x.goBack()]]) {
      await s.goto(`${BASIS}/?beitrag=${b}`); await bald(id(s, 'feed-zurueck')); await zu(s); const zu1 = await warteAuf(async () => !(await da(id(s, 'feed-zurueck')))); await s.waitForTimeout(400); const url = s.url(); await s.reload(); await A.angemeldet(s); await s.waitForTimeout(2000);
      pruefe(`Beitragslink → ${wie} → Neuladen öffnet ihn nicht noch einmal`, zu1 && !/beitrag=/.test(url) && !(await da(id(s, 'feed-zurueck'))), url);
    }
    return ctx;
  },
  /** Befunde der Gegenprüfung (Runde 2): Einstellungsabschnitt, Profilsuche, weitergewischtes Reel, Gruppe aus der Kontaktinfo verlassen, schnelle Sperre. */
  async gegenpruefung2(g) {
    const [ctx, s] = await start(g); const wort = 'RW ' + Date.now().toString(36); const browser = (x) => x.goBack();
    const kopf = (t) => bald(s.getByRole('heading', { name: t, exact: true }), 4000);
    // 1: Übersicht → Abschnitt → zurück an dieselbe Stelle, dann Messenger; auch vorwärts.
    for (const [wie, zu] of [['Pfeil', pfeil], ['Browser', browser]]) {
      await oeffne(s, 'messenger', 'chats'); await A.bereich(s, 'settings'); await s.waitForTimeout(500); const a = s.getByLabel('Communitys, alle anzeigen'); await a.scrollIntoViewIfNeeded(); await s.waitForTimeout(300); const soll = await rolle(s);
      await a.click(); const auf = await bald(s.getByLabel('Zurück zu allen Einstellungen')); await s.waitForTimeout(300); await zu(s); const zu1 = await bald(s.getByLabel('Communitys, alle anzeigen')); const [gleich, wo] = await gleicheStelle(s, soll);
      await s.goForward(); const vor = await bald(s.getByLabel('Zurück zu allen Einstellungen')); await s.goBack(); await bald(s.getByLabel('Communitys, alle anzeigen')); await s.waitForTimeout(300); await s.goBack();
      pruefe(`Einstellungen → Abschnitt → ${wie}: Übersicht an derselben Stelle (${soll}), vor und zurück, dann Messenger`, auf && zu1 && gleich && soll > 0 && vor && await warteAuf(async () => await idBeginn(s, 'chat-').count() > 3), JSON.stringify({ auf, zu1, wo, vor }));
    }
    // 2: Glocken-Liste → „Weitere Profile finden“ → zurück; die Suche behält im Verlauf ihren Rückweg.
    const glocken = () => s.locator('[role="dialog"]').getByText('Weitere Profile finden').filter({ visible: true }).first();
    for (const [wie, zu] of [['Pfeil', pfeil], ['Browser', browser]]) {
      await oeffne(s, 'messenger', 'chats'); await A.bereich(s, 'settings'); const z = s.getByRole('button', { name: /^Mit Glocke markierte Profile/ }).first(); await z.scrollIntoViewIfNeeded(); await z.click(); await glocken().click(); const suche = await bald(id(s, 'suche-feld')); await s.waitForTimeout(300);
      await zu(s); const liste = await bald(glocken()); await s.waitForTimeout(300); await s.goForward(); const vor = await bald(id(s, 'suche-feld')); const mitPfeil = await bald(s.getByLabel(/^Zurück/).last(), 3000); await s.goBack(); const wieder = await bald(glocken()); await s.waitForTimeout(300); await s.goBack(); const zu2 = await warteAuf(async () => !(await da(glocken())) && await da(id(s, 'einstellungen-oberthema'))); await s.waitForTimeout(300); await s.goBack();
      pruefe(`Glocken-Liste → Profile finden → ${wie}: Liste, vor und zurück, Einstellungen, dann Messenger`, suche && liste && vor && mitPfeil && wieder && zu2 && await warteAuf(async () => await idBeginn(s, 'chat-').count() > 3), JSON.stringify({ suche, liste, vor, mitPfeil, wieder }));
    }
    // 3: Reel gezielt öffnen, weiterwischen, Profil öffnen, zurück: das weitergewischte Reel.
    const r = (await sql(`select p.id from posts p join profiles r on r.id=p.user_id where r.handle='@anna' and p.kind='reel' limit 1`))[0].id;
    const namen = (await sql(`select distinct r.name from profiles r join posts p on p.user_id=r.id where r.id<>'${ICH}' and p.kind='reel'`)).map((x) => x.name);
    for (const [wie, zu] of [['Pfeil', pfeil], ['Browser', browser]]) {
      await s.goto(`${BASIS}/?beitrag=${r}`); await imBild(s, r); await s.waitForTimeout(900);
      const h = await s.evaluate(() => [...document.querySelectorAll('div')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientHeight > 300 && e.getBoundingClientRect().width > 0).sort((x, y) => y.clientHeight * y.clientWidth - x.clientHeight * x.clientWidth)[0].clientHeight);
      const soll = await rolleAuf(s, h); await s.waitForTimeout(900); let auf = false;
      for (const n of namen) { const l = s.getByText(n, { exact: true }).filter({ visible: true }); for (let i = 0; i < await l.count() && !auf; i++) { const k = await l.nth(i).boundingBox(); if (k && k.y > 120 && k.y < 780) { await l.nth(i).click(); auf = await bald(id(s, 'profil-folgen'), 4000); } } if (auf) break; }
      await zu(s); const [gleich, wo] = await gleicheStelle(s, soll); pruefe(`Reel → weitergewischt → Profil → ${wie}: dasselbe Reel wie vorher`, auf && soll > 0 && gleich, `${auf}, ${wo}`);
    }
    // 4: Kontaktinfo → Gruppe → Info → verlassen: zurück in die Kontaktinfo, danach Chat und Liste.
    const anna = (await sql(`select id from profiles where handle='@anna'`))[0].id; const c = (await sql(`insert into chats(name,is_group,created_by) values ('${wort}',true,'${ICH}') returning id`))[0].id;
    try {
      await sql(`insert into chat_members(chat_id,user_id) values ('${c}','${ICH}'),('${c}','${anna}') returning chat_id`); await sql(`insert into messages(chat_id,sender_id,text) values ('${c}','${anna}','${wort}') returning id`);
      await zurInfo(s); await text(s, wort).click(); await bald(id(s, 'chat-eingabe')); await text(s, wort).first().click().catch(() => {}); if (!(await bald(text(s, 'Gruppeninfo'), 3000))) await id(s, 'chat-kopf-name').filter({ visible: true }).last().click(); await bald(text(s, 'Gruppeninfo'));
      await text(s, 'Gruppe verlassen').click(); await s.waitForTimeout(400); await text(s, 'Gruppe verlassen').click(); const info = await beiInfo(s); const fort = await warteAuf(async () => !(await da(text(s, wort)))); await s.waitForTimeout(400);
      await s.goBack(); const chat = await bald(id(s, 'chat-eingabe')) && (await id(s, 'chat-kopf-name').filter({ visible: true }).last().innerText()) === ANNA;
      pruefe('Kontaktinfo → Gruppe → verlassen: Kontaktinfo ohne die Gruppe, Browser-Zurück im Chat mit Anna', info && fort && chat, JSON.stringify({ info, fort, chat }));
    } finally { await sql(`delete from chats where id='${c}' returning id`); }
    // 5: Sperre sofort umlegen, während der Stand noch lädt.
    const gid = (await sql(`select c.id from chats c join chat_members m on m.chat_id=c.id where c.name='${GRUPPE}' and m.user_id='${ICH}'`))[0].id; const alt = (await sql(`select is_locked from chat_members where chat_id='${gid}' and user_id='${ICH}'`))[0].is_locked;
    await s.route('**/rest/v1/chat_members?select=is_locked*', async (x) => { const a = await x.fetch(); await new Promise((w) => setTimeout(w, 1500)); await x.fulfill({ response: a }); });
    await oeffne(s, 'messenger', 'chats'); await A.chatOeffnen(s, GRUPPE); await text(s, GRUPPE).click(); await bald(text(s, 'Gruppeninfo')); const farbe = () => sperrFarbe(s);
    const f1 = await farbe(); const eigen = await codeDa(); try { await sperren(s); await blattZu(s); } finally { if (eigen) await codeWeg(); } await s.waitForTimeout(600); const f2 = await farbe(); await s.waitForTimeout(2000); const f3 = await farbe();
    pruefe('Sofort umgelegte Sperre bleibt, wenn der alte Stand verspätet lädt', f1 !== f2 && f2 === f3, `${f1} → ${f2} → ${f3}`); await sql(`update chat_members set is_locked=${alt} where chat_id='${gid}' and user_id='${ICH}' returning chat_id`);
    return ctx;
  },
  /** Befunde der Gegenprüfung (Runde 3): offene Liste im Abschnitt, Reel → Reiter, langsam gespeicherte Sperre. */
  async gegenpruefung3(g) {
    const [ctx, s] = await start(g); const blatt = () => s.locator('[role="dialog"]').filter({ visible: true }).first();
    const imAbschnitt = () => bald(s.getByLabel('Zurück zu allen Einstellungen')); const uebersicht = () => bald(s.getByLabel('Videos, alle anzeigen'));
    // 1: Einstellungen → Videos → Liste → Browser-Zurück schließt die Liste, dann den Abschnitt; Vorwärts öffnet beides wieder.
    await oeffne(s, 'messenger', 'chats'); await A.bereich(s, 'settings'); await s.waitForTimeout(400); await s.getByLabel('Videos, alle anzeigen').click(); await imAbschnitt(); await s.waitForTimeout(400);
    const z = () => s.getByRole('button', { name: /^Mit Glocke markierte Profile/ }).first(); await z().click(); const auf = await bald(blatt()); await s.waitForTimeout(300);
    await s.goBack(); const zu = await warteAuf(async () => !(await da(blatt()))) && await imAbschnitt(); await s.goForward(); const vor = await bald(blatt()); await s.waitForTimeout(300); await s.goBack(); await warteAuf(async () => !(await da(blatt()))); await s.waitForTimeout(300); await s.goBack(); const alle = await uebersicht() && !(await da(blatt()));
    await s.waitForTimeout(300); await s.goBack(); pruefe('Abschnitt → Liste → Browser: Liste zu, vor, zurück, Übersicht, Messenger', auf && zu && vor && alle && await warteAuf(async () => await idBeginn(s, 'chat-').count() > 3), JSON.stringify({ auf, zu, vor, alle }));
    // Von Hand geschlossen: danach ist Zurück wieder der Abschnitt davor, keine leere Runde.
    await A.bereich(s, 'settings'); await uebersicht(); await s.waitForTimeout(300); await s.getByLabel('Videos, alle anzeigen').click(); await imAbschnitt(); await s.waitForTimeout(300); await z().click(); await bald(blatt()); await s.waitForTimeout(300); await s.keyboard.press('Escape'); const zuH = await warteAuf(async () => !(await da(blatt()))); await s.waitForTimeout(400); await s.goBack();
    pruefe('Liste von Hand geschlossen: Browser-Zurück führt zur Übersicht', zuH && await uebersicht());
    // 2: Reel gezielt, weitergewischt, Reiter „Suche“, zurück: das weitergewischte Reel.
    const r = (await sql(`select p.id from posts p join profiles r on r.id=p.user_id where r.handle='@anna' and p.kind='reel' limit 1`))[0].id;
    await s.goto(`${BASIS}/?beitrag=${r}`); await imBild(s, r); await s.waitForTimeout(900); const h = await s.evaluate(() => [...document.querySelectorAll('div')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientHeight > 300 && e.getBoundingClientRect().width > 0).sort((x, y) => y.clientHeight * y.clientWidth - x.clientHeight * x.clientWidth)[0].clientHeight);
    const soll = await rolleAuf(s, h); await s.waitForTimeout(900); await id(s, 'ansicht-search').click(); const suche = await bald(id(s, 'suche-feld')); await s.waitForTimeout(300); await s.goBack(); const [gleich, wo] = await gleicheStelle(s, soll); pruefe('Reel → weitergewischt → Suche → Browser: dasselbe Reel wie vorher', suche && soll > 0 && gleich, wo);
    // 3: Sperre langsam speichern, Mitglied öffnen, zurück: der neue Stand; ein Fehler beim Speichern dreht ihn zurück.
    const gid = (await sql(`select c.id from chats c join chat_members m on m.chat_id=c.id where c.name='${GRUPPE}' and m.user_id='${ICH}'`))[0].id; const db = async () => (await sql(`select is_locked from chat_members where chat_id='${gid}' and user_id='${ICH}'`))[0].is_locked; const alt = await db();
    const farbe = () => sperrFarbe(s); const eigen = await codeDa(); const mitglied = async () => { const m = s.getByLabel(/^Anna Schmidt/).filter({ visible: true }).last(); await (await da(m) ? m : text(s, ANNA)).click(); await beiInfo(s); };
    try {
      let fehler = false; await s.route('**/rest/v1/chat_members*', async (x) => { if (x.request().method() !== 'PATCH' || !/is_locked/.test(x.request().postData() || '')) return x.fallback(); await new Promise((w) => setTimeout(w, 2500)); return fehler ? x.fulfill({ status: 500, json: { message: 'Prüffehler' }, headers: { 'access-control-allow-origin': '*' } }) : x.continue(); });
      for (const art of ['gespeichert', 'abgelehnt']) {
        fehler = art === 'abgelehnt'; await oeffne(s, 'messenger', 'chats'); await A.chatOeffnen(s, GRUPPE); await text(s, GRUPPE).click(); await bald(text(s, 'Gruppeninfo')); await s.waitForTimeout(700);
        const f1 = await farbe(), d1 = await db(); await sperren(s);
        // Schlägt das Speichern fehl, bleibt das Code-Blatt mit einer Meldung offen; erst nach dem Schließen geht es weiter.
        if (fehler) { pruefe('Sperre abgelehnt: Das Blatt sagt es', await warteAuf(async () => await da(id(s, 'geheim-fehler')) && /\S/.test(await id(s, 'geheim-fehler').innerText()), 8000)); await s.keyboard.press('Escape'); }
        if (!(await blattZu(s))) throw new Error('Das Code-Blatt geht nicht zu'); await mitglied(); await pfeil(s); await bald(text(s, 'Gruppeninfo')); await s.waitForTimeout(600); const f2 = await farbe(); await s.waitForTimeout(3200); const f3 = await farbe(), d2 = await db();
        pruefe(`Sperre langsam ${art}: Zurück zeigt sofort und am Ende den richtigen Stand`, f3 === f2 && (fehler ? f2 === f1 && d1 === d2 : f2 !== f1 && d1 !== d2), JSON.stringify({ f1, f2, f3, d1, d2 }));
        await sql(`update chat_members set is_locked=${alt} where chat_id='${gid}' and user_id='${ICH}' returning chat_id`); // sonst steht beim nächsten Öffnen das Sperrtor
      }
    } finally { await sql(`update chat_members set is_locked=${alt} where chat_id='${gid}' and user_id='${ICH}' returning chat_id`); if (eigen) await codeWeg(); }
    ctx.protokoll.fehler = ctx.protokoll.fehler.filter((f) => !/Prüffehler|500/.test(f));
    return ctx;
  },
  /** 1.4 — gemessen: Mitte des Namens gegen Mitte des Kopfes. */
  async chatkopf(g) {
    const [ctx, s] = await start(g, 'messenger', 'chats');
    const mass = () => s.evaluate(MASS);
    const messe = async (was, statusSoll) => { await s.waitForTimeout(900); const m = await mass(); pruefe(`${was}: Name mittig (Abweichung ${m.ab} px, Kopf ${m.kopf} px, Status ${JSON.stringify(m.status)})`, Math.abs(m.ab) <= 1 && m.statusDrin && (statusSoll === undefined || !!m.status === statusSoll), JSON.stringify(m)); await A.bilder(`kopf-${was.replace(/[^\wäöüß]+/gi, '-')}-${g}`); };
    const auf = async (n) => { await oeffne(s, 'messenger', 'chats'); await A.chatOeffnen(s, n); };
    await auf(ANNA); await messe('Person');
    await auf(GRUPPE); await messe('Gruppe', true);
    // Langer Name und Status nur in dieser Ansicht, nicht in der Datenbank.
    await s.evaluate(() => { const n = [...document.querySelectorAll('[data-testid="chat-kopf-name"]')].at(-1); n.textContent = 'Eine Gruppe mit einem wirklich sehr langen Namen, der nicht hineinpasst'; }); await messe('Gruppe langer Name', true);
    await oeffne(s, 'communities', 'home'); await text(s, 'Design Systeme').click(); await idBeginn(s, 'unterthema-').filter({ hasText: '#' }).first().click(); await id(s, 'chat-eingabe').waitFor(); await messe('Unterthema', false);
    // Status und Schriftgröße nur in der Antwort des Servers, nicht in der Datenbank.
    const { SCHRIFT_KEY, STUFEN } = require('../../gemeinsam/darstellung');
    for (const [was, status, gross] of [['Person mit Status', true, false], ['Person mit Status, größte Schrift', true, true], ['Person ohne Status, größte Schrift', false, true]]) {
      const c2 = await A.fenster(g);
      await c2.route('**/rpc/praesenz_mit_status*', (r) => r.fulfill({ json: [{ zuletzt: status ? new Date().toISOString() : null, status: null }], headers: { 'access-control-allow-origin': '*' } }));
      if (gross) await c2.route('**/rest/v1/user_settings*', async (r) => {
        if (r.request().method() !== 'GET') return r.fallback();
        const a = await r.fetch(); const zeilen = await a.json(); if (!Array.isArray(zeilen)) return r.fulfill({ response: a });
        return r.fulfill({ response: a, json: [...zeilen.filter((z) => z.schluessel !== SCHRIFT_KEY), { schluessel: SCHRIFT_KEY, wert: STUFEN.at(-1) }] });
      });
      const t = await c2.newPage(); await A.anmelden(t); await A.chatOeffnen(t, ANNA); await t.waitForTimeout(900);
      const m = await t.evaluate(MASS); pruefe(`${was}: Name mittig (Abweichung ${m.ab} px, Kopf ${m.kopf} px, Schrift ${m.schrift}, Status ${JSON.stringify(m.status)})`, Math.abs(m.ab) <= 1 && m.statusDrin && !!m.status === status && (parseFloat(m.schrift) > 16) === gross, JSON.stringify(m));
      await A.bilder(`kopf-${was.replace(/[^\wäöüß]+/gi, '-')}-${g}`); await c2.close();
    }
    return ctx;
  },
};
for (const [name, lauf] of Object.entries(GRUPPEN)) GRUPPEN[name] = async (g) => { const ctx = await lauf(g); ctx.protokoll.fehler = ctx.protokoll.fehler.filter((f) => !ALT.test(f)); return ctx; };
if (require.main === module) A.laufen(GRUPPEN);
