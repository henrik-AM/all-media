// Headless-Anmeldung (Prüfweg wie Teil 1 Probe A): Token per tokenHolen (Admin-Schlüssel nur in Node),
// Sitzung als supabase-js-Eintrag in den localStorage der Web-App gelegt. Kein Captcha im Browser.
const { mit, env, WT, BILDER } = require('./cdp');
const { tokenHolen } = require(WT + '/app/test/_anmelden');
mit(async (p) => {
  const t = await tokenHolen('all.media.prueflauf@web.de', env.AM_PRUEFKONTO_PASS);
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(3000);
  await p.evaluate(({ s, konto }) => {
    localStorage.setItem('sb-ijztosbjfybdgotpdixw-auth-token', JSON.stringify(s));
    // Kontenliste der App (AuthContext, all-media.sitzung.v2); Name/Handle lädt die App danach aus profiles.
    localStorage.setItem('all-media.sitzung.v2', JSON.stringify({ konten: [konto], aktivId: konto.id }));
  }, { s: { ...t, expires_at: Math.floor(Date.now() / 1000) + (t.expires_in || 3600) },
       konto: { id: t.user.id, email: t.user.email, profile: { id: t.user.id, name: 'Henrik Prüfname', handle: 'prueflauf' } } });
  await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(9000);
  await p.screenshot({ path: BILDER + '/00-headless-angemeldet.png' });
  console.log('Fächer:', await p.evaluate(() => Object.keys(localStorage).join(', ')));
  console.log('angemeldet:', await p.getByPlaceholder(/Suche hier nach deinen Chats/).count() > 0);
});
