/* Kasten 2 auf der alten Website (web/public), lokale Supabase, eigene Testkonten. Aufruf:
   scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/m23-2/alte-website.cjs */
const { randomUUID } = require('node:crypto'); const fs = require('node:fs'); const T = '../../app/test/';
const { chromium } = require('../../app/node_modules/playwright-core'); const { konten } = require(T + '_kontenpool'); const { anmelden } = require(T + '_konto'); const { frage } = require(T + '_aufraeumen');
const { pruefId: ICH, partnerId: DU } = konten(); const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_SERVICE_ROLE_KEY, BASIS = process.env.BASIS;
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + z}`); };
const bis = async (f, ms = 12000) => { const e = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await new Promise((r) => setTimeout(r, 150)); } };
const zahl = async (q) => Number((await frage(q))[0].n);
const story = async (t, sek = 80000, vor = 60) => { const id = randomUUID(), pfad = `stories/${DU}-k2-${id}.png`;
  await fetch(`${URL_}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'image/png' }, body: fs.readFileSync(__dirname + '/' + T + '_testbild.png') });
  await frage(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,created_at,expires_at) values('${id}','${DU}','${URL_}/storage/v1/object/public/media/${pfad}','image','Kasten 2 ${t}',true,true,now()-interval '${vor} seconds',now()+interval '${sek} seconds') returning id`); return id; };
const weg = () => frage(`delete from stories where user_id='${DU}' and caption like 'Kasten 2%' returning id`);
(async () => {
  const b = await chromium.launch(); let andere = [];
  try {
    await weg(); await frage(`delete from mutes where user_id='${ICH}' and muted_user_id='${DU}' returning user_id`);
    andere = await frage(`select id, expires_at from stories where user_id='${DU}' and expires_at > now()`);
    if (andere.length) await frage(`update stories set expires_at=now()-interval '1 second' where id in (${andere.map((x) => `'${x.id}'`)}) returning id`);
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); const p = await c.newPage(); p.setDefaultTimeout(8000); const fehler = []; p.on('pageerror', (e) => fehler.push(e.message));
    await p.goto(BASIS); const a = await anmelden(p); if (!a.ok) throw new Error(a.fehler); // anmelden() setzt den Bestand zurück, deshalb erst danach.
    await frage(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend'),('${DU}','${ICH}','friend') on conflict (user_id,contact_id) do update set status='friend' returning user_id`);
    const kurz = await story('kurz', 25, 200), lang = await story('lang');
    await p.goto(BASIS + '/?bereich=messenger&ansicht=chats'); await p.waitForTimeout(800);
    if (!(await p.$('.storyrail'))) { await p.click('[data-area="messenger"]'); }
    const k = (id) => p.locator(`.storyrail [data-story="${id}"]`).first();
    pruefe('2.1 Kachel da', !!(await bis(() => k(kurz).isVisible())), await p.evaluate(() => JSON.stringify({ a: state.area, s: (state.stories || []).map((x) => x.name + x.id.slice(0, 4)), n: document.querySelectorAll('.storyrail').length }))); await p.screenshot({ path: __dirname + '/alt-start.png' }); await k(kurz).click(); await p.fill('#storyReply', 'Entwurf'); 
    pruefe('2.1 Läuft beim Ansehen ab: nächste rückt nach, Feld leer', !!(await bis(async () => (await p.textContent('.viewer__caption').catch(() => '')) === 'Kasten 2 lang', 50000)) && (await p.inputValue('#storyReply')) === '');
    await p.fill('#storyReply', 'Text'); await p.focus('#storyReply'); await p.locator('#storyNext').tap();
    pruefe('2.4 Tipp aufs Bild schließt nur die Tastatur', !(await p.evaluate(() => document.activeElement.id === 'storyReply')) && (await p.inputValue('#storyReply')) === 'Text');
    await p.fill('#storyReply', ''); await p.focus('#storyReply');
    const hin = () => zahl(`select count(*)::int n from messages where reply_to_story='${lang}' and hinweis='story_like'`);
    await p.click('#storyLike'); pruefe('2.5 Like: ein Hinweis, keine Herz-Nachricht', !!(await bis(async () => (await hin()) === 1)) && (await zahl(`select count(*)::int n from messages where reply_to_story='${lang}'`)) === 1);
    await bis(() => p.$('#storyLike.is-liked:not([disabled])')); await p.click('#storyLike'); pruefe('2.6 Zurückgenommen', !!(await bis(async () => (await hin()) === 0)));
    await bis(() => p.$('#storyLike:not(.is-liked):not([disabled])')); await p.click('#storyLike'); pruefe('2.6 Erneut: einer', !!(await bis(async () => (await hin()) === 1)));
    await p.click('#storyMore'); await p.waitForSelector('[data-storyopt="stumm"]'); pruefe('2.8 Kein Link', !(await p.$('[data-storyopt="link"]')));
    await p.click('[data-storyopt="stumm"]'); await bis(() => p.evaluate((id) => (state.stummgeschaltet || []).includes(id), DU)); await p.click('#storyMore'); pruefe('2.10 „Stummschaltung aufheben“', !!(await bis(async () => /Stummschaltung aufheben/.test(await p.textContent('[data-storyopt="stumm"]').catch(() => '')))));
    await p.click('[data-storyopt="melden"]'); await p.locator('[data-mkat]').first().click(); pruefe('2.11 Satz über Senden', (await p.textContent('.melden__bestaetigung')).startsWith('Mit dem Senden bestätigst du')); await p.screenshot({ path: __dirname + '/alt-melden.png' });
    await p.goto(BASIS + '/?bereich=messenger&ansicht=chats'); await p.waitForTimeout(1000); if (!(await p.$('.storyrail'))) await p.click('[data-area="messenger"]');
    await bis(() => k(lang).isVisible()); pruefe('2.10 Ausgegraut am Ende', await p.evaluate(() => document.querySelector('.storyrail').lastElementChild.classList.contains('is-stumm'))); await k(lang).scrollIntoViewIfNeeded(); await p.screenshot({ path: __dirname + '/alt-stumm.png' });
    await k(lang).click(); pruefe('2.10 Antippen spielt sie ab (Leiste nach Umschalten bedienbar)', !!(await bis(() => p.$('.viewer')))); await p.click('#storyClose');
    const cid = (await frage(`select chat_id from messages where reply_to_story='${lang}' and hinweis='story_like'`))[0].chat_id; await p.evaluate((x) => openChat(x), cid);
    pruefe('2.5 Karte beim Absender', !!(await bis(async () => /Dir gefällt die Story von/.test(await p.textContent('[data-testid="story-like-karte"]').catch(() => ''))))); await p.waitForTimeout(500); await p.screenshot({ path: __dirname + '/alt-karte.png' });
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 } }); const q = await c2.newPage(); await q.goto(BASIS); const { TESTKONTO_PASS } = require(T + '_testpasswoerter');
    const r = await q.evaluate(async ([m, w]) => { await window.Anmeldung.bereit?.catch(() => null); const cl = await window.Anmeldung.aufbauen(); return (await cl.auth.signInWithPassword({ email: m, password: w })).error?.message; }, [konten().partner, TESTKONTO_PASS]);
    if (r) console.log('       Zweitkonto:', r); await q.goto(BASIS); await q.waitForTimeout(1500);
    const s = await q.evaluate(async (id) => (await (await fetch(`/api/stories/${id}/ansichten`)).json()), lang); pruefe('2.12 Ansichten mit Herz', s.ok && s.seher.length === 1 && s.seher[0].gefaellt === true && !!s.seher[0].initials, JSON.stringify(s).slice(0, 200));
    await p.goto(BASIS + '/?bereich=messenger&ansicht=chats'); await p.waitForTimeout(1200); const sid = await p.evaluate((d) => { const x = state.stories.find((y) => y.userId === d); openStory(x.id); return x.id; }, DU); await p.fill('#storyReply', 'Doppelt');
    await p.evaluate(() => { const f = document.querySelector('#storyForm'); for (let i = 0; i < 2; i++) f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); }); await p.waitForTimeout(4000);
    pruefe('2.4 Doppelt abgeschickt: eine Nachricht', (await frage(`select count(*)::int n from messages where reply_to_story='${sid}' and hinweis is null`))[0].n === 1);
    // Runde 3: Weiterblättern beim Senden, Like-Stand aus der Karte, Sichern als Blob.
    await p.goto(BASIS + '/?bereich=messenger&ansicht=chats'); await p.waitForTimeout(1200);
    await p.route('**/api/stories/*/reply', async (r) => { await p.waitForTimeout(3000); return r.continue(); });
    await p.evaluate((x) => openStory(x), sid); await p.fill('#storyReply', 'Unterwegs'); await p.evaluate(() => document.querySelector('#storyForm').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })));
    await p.evaluate(([x, d]) => { const y = state.stories.find((k) => !k.own && k.id !== x); openStory(y.id); }, [sid, DU]); await p.fill('#storyReply', 'Neuer Entwurf'); await p.waitForTimeout(6000);
    pruefe('2.4 Weitergeblättert beim Senden: Entwurf bleibt', (await p.inputValue('#storyReply').catch(() => null)) === 'Neuer Entwurf' && (await frage(`select count(*)::int n from messages where reply_to_story='${sid}' and hinweis is null`))[0].n === 2); await p.unroute('**/api/stories/*/reply');
    await frage(`insert into story_likes(story_id,user_id) values('${sid}','${ICH}') on conflict do nothing returning story_id`);
    await p.route('**/geliked', async (r) => { await p.waitForTimeout(1500); return r.continue(); });
    await p.evaluate((x) => { const s = state.stories.find((k) => k.id === x); for (const f of ['stories', 'storiesVideos', 'storiesVideosAlle']) state[f] = (state[f] || []).filter((k) => k.id !== x); openStory(x, { ersatz: { id: s.id, userId: s.userId, mediaUri: s.mediaUri, mediaType: s.mediaType } }); }, sid);
    const zuerst = await p.$('#storyLike[disabled]:not(.is-liked)'); pruefe('2.6 Aus der Karte: erst gesperrt, dann Herz an', !!zuerst && !!(await bis(() => p.$('#storyLike.is-liked:not([disabled])'))));
    await p.click('#storyMore'); const lad = p.waitForEvent('download', { timeout: 15000 }).catch(() => null); await p.click('[data-storyopt="sichern"]'); const dl = await lad;
    pruefe('2.9 Sichern lädt als Blob', !!dl && dl.url().startsWith('blob:') && /^all-media-story\./.test(dl.suggestedFilename()), dl ? dl.url().slice(0, 20) : 'kein Download');
    pruefe('Keine JS-Fehler', !fehler.length, fehler.join(' | '));
  } catch (e) { pruefe('läuft durch', false, String(e.message).slice(0, 300)); }
  finally {
    await frage(`delete from chats c where not c.is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${DU}') returning id`).catch(() => {});
    await weg(); for (const x of andere) await frage(`update stories set expires_at='${x.expires_at}' where id='${x.id}' returning id`); await frage(`delete from mutes where user_id='${ICH}' and muted_user_id='${DU}' returning user_id`);
    await b.close(); console.log(`\n${gut} von ${alle} Prüfungen bestanden`); process.exit(gut === alle ? 0 : 1);
  }
})();
