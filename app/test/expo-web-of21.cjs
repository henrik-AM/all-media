#!/usr/bin/env node
/**
 * Paket OF Allein 21 im Browser, lokale Supabase: Speichern, solange das Konto noch lädt;
 * eigenes Profil hinter den ersten 500; Drehwalze mit Mausrad und Finger.
 *
 *   npm run test:expo-web-of21    (NUR=start|gescheitert|profil500|walze, GROESSE=handy|desktop)
 */
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const da = (l) => l.isVisible().catch(() => false);
const bild = async (s, n) => { await s.waitForTimeout(500); await A.bilder(n); };
const LAEDT = /laden noch|lädt noch/;
const eigen = async (spalten) => (await sql(`select ${spalten} from profiles where id='${ICH}'`))[0];
/** Die große Profilabfrage beim Start; einzelne Profile (`id=eq.`/`id=in.`) laufen weiter. */
const profilListe = (u) => u.href.startsWith(SUPABASE) && u.pathname === '/rest/v1/profiles' && u.searchParams.get('limit') === '500';
const einstellungen = async (s) => { await s.goto(`${BASIS}/?bereich=settings`); await id(s, 'einstellungen-konto').waitFor({ timeout: 20000 }); };
const nummerAendern = async (s, n) => { await id(s, 'einstellung-konto-Telefonnummer ändern').click(); await id(s, 'formular-nummer').fill(n); await id(s, 'formular-absenden').click(); };
const neueNummer = () => '+4915550182' + String(Math.floor(Math.random() * 900) + 100);

const GRUPPEN = {
  async start(g) {
    const vor = await eigen('phone, bio, link, name');
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    let los, gehalten = 0; const halt = new Promise((r) => { los = r; });
    await ctx.route(profilListe, async (r) => { gehalten++; await halt; await r.continue().catch(() => {}); });
    try {
      await einstellungen(s);
      pruefe('Das Konto lädt wirklich noch', !!(await bis(() => gehalten > 0)));
      const neu = neueNummer(); await nummerAendern(s, neu);
      pruefe('Telefonnummer wird gespeichert, obwohl das Konto noch lädt', !!(await bis(async () => (await eigen('phone')).phone === neu)), (await eigen('phone')).phone);
      pruefe('Kein „Dafür musst du angemeldet sein“', !(await da(text(s, 'Dafür musst du angemeldet sein', false))));
      await bild(s, `of21-start-${g}`);
      await id(s, 'einstellung-konto-Profil bearbeiten').click(); await id(s, 'profilseite-bio').click();
      pruefe('Biografie öffnet vor dem Laden nicht leer, sondern sagt warum', !!(await bis(() => da(text(s, LAEDT)))) && !(await da(id(s, 'profilseite-eingabe'))));
      await bild(s, `of21-start-profil-${g}`);
      los();
      pruefe('Nach dem Laden steht der gespeicherte Name da', !!(await bis(async () => (await id(s, 'profilseite-name').innerText()).includes(vor.name))));
      await s.waitForTimeout(500); await id(s, 'profilseite-bio').click();
      pruefe('… und die Biografie ist vorbelegt', (await id(s, 'profilseite-eingabe').inputValue()) === (vor.bio ?? ''));
      const nach = await eigen('bio, link, name');
      pruefe('Name, Biografie und Link unverändert', nach.bio === vor.bio && nach.link === vor.link && nach.name === vor.name);
    } finally { los(); await sql(`update profiles set phone='${vor.phone}' where id='${ICH}' returning id`); }
    // Kontowechsel: bis der Bestand des zweiten Kontos da ist, steht nichts vom ersten da.
    await A.bereich(s, 'messenger', 'chats').catch(() => {});
    await s.goto(BASIS); await A.angemeldet(s); await ctx.unroute(profilListe);
    await A.bereich(s, 'settings'); await id(s, 'einstellungen-konto').click(); await id(s, 'konto-hinzufuegen').click();
    let los2; const halt2 = new Promise((r) => { los2 = r; });
    await ctx.route(profilListe, async (r) => { await halt2; await r.continue().catch(() => {}); });
    await id(s, 'konto-email').fill(KONTO.partner.email); await id(s, 'konto-passwort').fill(KONTO.partner.passwort); await id(s, 'konto-absenden').click();
    await bis(async () => (await A.aktivesKonto(s)) === DU, 20000); await s.waitForTimeout(1500);
    await s.evaluate(() => 0); await A.bereich(s, 'videos', 'profile').catch(() => {});
    const handle = KONTO.pruef.handle.replace('@', '');
    pruefe('Zweites Konto lädt: nichts vom ersten Konto zu sehen', !(await s.locator('body').innerText()).includes('@' + handle));
    await bild(s, `of21-wechsel-${g}`); los2();
    pruefe('Danach steht das zweite Konto da', !!(await bis(async () => (await id(s, 'profil-handle').innerText().catch(() => '')).includes(KONTO.partner.handle.replace('@', '')), 20000)));
    return ctx;
  },
  async gescheitert(g) {
    const vor = await eigen('phone, bio');
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    await ctx.route(profilListe, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Prüffehler"}' }));
    try {
      await einstellungen(s); await s.waitForTimeout(2500);
      const neu = neueNummer(); await nummerAendern(s, neu);
      pruefe('Bestand gescheitert: Telefonnummer geht trotzdem', !!(await bis(async () => (await eigen('phone')).phone === neu)));
      await id(s, 'einstellung-konto-Profil bearbeiten').click(); await id(s, 'profilseite-bio').click();
      pruefe('Biografie sagt, dass die Daten fehlen', !!(await bis(() => da(text(s, /konnten nicht geladen werden/)))) && !(await da(id(s, 'profilseite-eingabe'))));
      await bild(s, `of21-gescheitert-${g}`);
      pruefe('Biografie unverändert', (await eigen('bio')).bio === vor.bio);
    } finally { await sql(`update profiles set phone='${vor.phone}' where id='${ICH}' returning id`); }
    return ctx;
  },
  async profil500(g) {
    const vor = await eigen('name, handle, bio');
    const zahl = (await sql(`select beitraege from profile_zahlen where id='${ICH}'`))[0].beitraege;
    const neuBio = 'OF21 ' + Date.now();
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    let ohne = 0;
    // Wie bei mehr als 500 Profilen: Jede Liste ohne eigene Kennung lässt die eigene Zeile weg.
    await ctx.route((u) => u.href.startsWith(SUPABASE) && /^\/rest\/v1\/(profiles|profile_zahlen)$/.test(u.pathname) && !u.searchParams.has('id'), async (r) => {
      const a = await r.fetch(), z = await a.json().catch(() => null);
      if (Array.isArray(z)) { const rest = z.filter((x) => x.id !== ICH); if (rest.length < z.length) ohne++; return r.fulfill({ response: a, json: rest }); }
      return r.fulfill({ response: a });
    });
    try {
      await s.goto(`${BASIS}/?bereich=videos&ansicht=profile`); await id(s, 'profil-name').waitFor({ timeout: 20000 });
      pruefe('Eigene Zeile fehlt in den Listen', !!(await bis(() => ohne >= 2)), String(ohne));
      pruefe('Eigener Name steht trotzdem da', !!(await bis(async () => (await id(s, 'profil-name').innerText()).includes(vor.name))), await id(s, 'profil-name').innerText());
      pruefe('Beitragszahl stimmt', (await s.locator('body').innerText()).includes(String(zahl)));
      await text(s, 'Profil bearbeiten').click();
      pruefe('„Profil bearbeiten“ öffnet mit gespeicherter Biografie', !!(await bis(async () => (await da(id(s, 'formular-bio'))) && (await id(s, 'formular-bio').inputValue()) === (vor.bio ?? ''))));
      await bild(s, `of21-500-${g}`);
      await id(s, 'formular-bio').fill(neuBio); await id(s, 'formular-absenden').click();
      pruefe('Biografie wird gespeichert', !!(await bis(async () => (await eigen('bio')).bio === neuBio)));
      await einstellungen(s); await id(s, 'einstellung-konto-Profil bearbeiten').click();
      pruefe('Auch „Profil bearbeiten“ in den Einstellungen ist gefüllt', !!(await bis(async () => (await id(s, 'profilseite-bio').innerText()).includes(neuBio))));
    } finally { await sql(`update profiles set bio=${vor.bio === null ? 'null' : `'${vor.bio.replace(/'/g, "''")}'`} where id='${ICH}' returning id`); }
    return ctx;
  },
  async walze(g) {
    const regeln = async () => (await sql(`select regeln->'gesamt' g from bildschirmzeit_regeln where user_id='${ICH}'`))[0]?.g;
    await sql(`delete from bildschirmzeit_regeln where user_id='${ICH}' returning user_id`);
    await sql(`insert into bildschirmzeit_regeln(user_id,regeln) values('${ICH}','{"gesamt":{"werktag":60,"wochenende":60}}') returning user_id`);
    const ctx = await A.fenster(g), s = await ctx.newPage(); await A.anmelden(s);
    try {
      await einstellungen(s); await s.getByRole('button', { name: /^Limits/ }).first().click();
      await id(s, 'bz-feld-gw').click();
      const walze = (t) => id(s, `bz-walze-gw-${t}`), speichern = id(s, 'bz-speichern-gw');
      const an = async () => (await speichern.getAttribute('aria-disabled')) !== 'true';
      await walze('std').waitFor(); await s.waitForTimeout(600);
      pruefe('Unverändert: „Speichern“ gesperrt', !(await an()));
      const rad = async (t, y) => { const k = await walze(t).boundingBox(); await s.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await s.mouse.wheel(0, y); };
      const mitte = (t) => walze(t).evaluate((e) => { const r = [...e.querySelectorAll('div')].find((x) => x.scrollHeight > x.clientHeight + 20 && getComputedStyle(x).overflowY !== 'visible'); return r.scrollTop / 40; });
      await rad('std', 90);
      pruefe('Nach dem Mausrad ist „Speichern“ frei', !!(await bis(an, 3000)));
      await s.waitForTimeout(700);
      const m = await mitte('std'); pruefe('Walze steht auf einer ganzen Zeile', m === 3, String(m));
      await bild(s, `of21-walze-${g}`);
      // Beide Walzen kurz nacheinander: keine Wahl geht verloren.
      await rad('std', -40); await rad('min', 200); await s.waitForTimeout(1200);
      await speichern.click();
      const std = await bis(async () => { const r = await regeln(); return r?.werktag !== 60 && r; });
      pruefe('Beide Walzen: gespeichert ist 2 Std. 5 Min.', std?.werktag === 125, JSON.stringify(std));
      // Untergrenze: 0 Std. 0 Min. gibt es nicht, die Walze zeigt den gültigen Wert.
      await id(s, 'bz-feld-gwe').click(); await s.waitForTimeout(500);
      const we = (t) => id(s, `bz-walze-gwe-${t}`); const k = await we('std').boundingBox();
      await s.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await s.mouse.wheel(0, -400); await s.waitForTimeout(1500);
      await id(s, 'bz-speichern-gwe').click();
      const klein = await bis(async () => { const r = await regeln(); return r?.wochenende !== 60 && r; });
      const gezeigt = await we('min').getAttribute('aria-valuetext').catch(() => null);
      pruefe('Untergrenze: gespeichert ist, was die Walze zeigt', klein?.wochenende > 0, `${JSON.stringify(klein)} ${gezeigt}`);
      if (g === 'handy') {
        await einstellungen(s); await s.getByRole('button', { name: /^Limits/ }).first().click(); await id(s, 'bz-feld-gw').click(); await s.waitForTimeout(600);
        const q = await walze('std').boundingBox(), cdp = await ctx.newCDPSession(s);
        const x = Math.round(q.x + q.width / 2), y = Math.round(q.y + q.height / 2);
        const zeig = (type, yy) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: yy }] });
        await zeig('touchStart', y); for (let i = 1; i <= 12; i++) { await zeig('touchMove', y - i * 6); await s.waitForTimeout(20); }
        const vorher = await an(); await s.waitForTimeout(500);
        pruefe('Finger liegt noch auf: Walze springt nicht weg', !vorher && !(await an()));
        await zeig('touchEnd', y);
        pruefe('Nach dem Loslassen ist „Speichern“ frei', !!(await bis(an, 3000)));
      }
    } finally { await sql(`delete from bildschirmzeit_regeln where user_id='${ICH}' returning user_id`); }
    return ctx;
  },
};

A.laufen(GRUPPEN);
