// Nachweisen, dass der letzte Push wirklich auf Render live ist.
//
//   npm run deploy:pruefen
//
// Vergleicht den letzten Commit auf origin/main, der die Website betrifft,
// mit /api/version auf Domain und Render-Adresse; beide müssen denselben
// Commit melden. Wartet, bis er live ist
// (oder ein späterer). Vorher prüft
// es die Push-Falle: nicht committete Dateien und ungepushte Commits gehen
// nie live, egal wie lange man wartet.
//
// Zeitgrenze: AM_DEPLOY_MINUTEN (Standard 30). Ein Build auf der freien
// Stufe dauerte gemessen bis zu ~25 Minuten. Wechselt live nur `gestartet`
// und der Commit bleibt gleich, ist das ein Spin-up, kein Build.
//
// Render baut nur, wenn ein Push etwas unter BAUPFADE ändert (Build-Filter
// des Dienstes, seit 03.10.2026 per API gesetzt). Seit Paket E gehört app/ dazu.
// Ein Push nur mit SQL baut absichtlich nicht — bis zum 03.10. wartete dieses Skript dann
// 30 Minuten auf origin/main und meldete einen Ausfall, den es nicht gab.
//
// Danach leert es / und /favicon.ico bei Cloudflare (seit 23.12.2026). Sonst zeigt
// die Startseite bis zu 24 Stunden auf ein Bundle, das Render nicht mehr hat.
// Zugang: CLOUDFLARE_API_TOKEN und CLOUDFLARE_ZONE_ID, sonst die Vault-Notiz
// Cloudflare.md (AM_CLOUDFLARE_NOTIZ). Ausgang 3 = live, aber Cache nicht geleert.

const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ADRESSE = process.env.AM_WEBSITE || require('../../gemeinsam/erstellen').WEBSITE;
// Die alte Render-Adresse bleibt erreichbar und muss denselben Stand liefern.
const ADRESSEN = [...new Set([ADRESSE.replace(/\/$/, ''),
  require('../../gemeinsam/erstellen').WEBSITE, 'https://all-media-website.onrender.com'])];
const MINUTEN = Number(process.env.AM_DEPLOY_MINUTEN || 30);
const TAKT = 20000;
const BAUPFADE = ['web', 'gemeinsam', 'app', 'supabase/functions/_shared', 'scripts/build-website-expo.sh'];
const WURZEL = path.join(__dirname, '..', '..');

function git(befehl) {
  return execSync(`git ${befehl}`, { cwd: WURZEL, encoding: 'utf8' }).trim();
}

async function liveStand(adresse) {
  try {
    const antwort = await fetch(`${adresse}/api/version`, { signal: AbortSignal.timeout(60000) });
    if (antwort.status !== 200) return { fehler: `HTTP ${antwort.status}` };
    return await antwort.json();
  } catch (e) {
    return { fehler: e.message };
  }
}

function cloudflareZugang() {
  let notiz = '';
  try {
    notiz = fs.readFileSync(process.env.AM_CLOUDFLARE_NOTIZ || path.join(os.homedir(),
      'Library/CloudStorage/OneDrive-Persönlich/Business/AI/Henrik/2.Gehirn.md/04 Ressourcen/Zugangsdaten/Cloudflare.md'), 'utf8');
  } catch { /* ohne Vault zählen nur die Umgebungsvariablen */ }
  const wert = (name) => process.env[name]
    || (notiz.split('\n').find((z) => z.includes(name)) || '').split(name)[1]?.match(/[A-Za-z0-9_-]{20,}/)?.[0];
  return { token: wert('CLOUDFLARE_API_TOKEN'), zone: wert('CLOUDFLARE_ZONE_ID') };
}

/** Startseite leeren und nachsehen, ob ihr Bundle wirklich lädt. Gibt den Fehler zurück oder ''. */
async function cacheLeeren() {
  const basis = ADRESSEN[0];
  const { token, zone } = cloudflareZugang();
  if (!token || !zone) return 'Cloudflare-Zugang fehlt';
  try {
    const geleert = Date.now();
    const antwort = await fetch(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`, {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: [`${basis}/`, `${basis}/favicon.ico`] }),
    });
    const inhalt = await antwort.json();
    if (!inhalt.success) return `HTTP ${antwort.status} ${inhalt.errors?.[0]?.message || ''}`;
    await new Promise((r) => setTimeout(r, 5000));
    // Das Leeren meldet auch dann Erfolg, wenn es nicht greift (Cache-Regel ohne Methode PURGE):
    // eine wirklich geleerte Startseite ist jünger als das Leeren.
    const alter = Number((await fetch(`${basis}/`, { signal: AbortSignal.timeout(60000) })).headers.get('age') || 0);
    if (alter > (Date.now() - geleert) / 1000 + 5) return `Startseite ist trotz Leeren ${alter} s alt`;
    // Und sie muss dasselbe Bundle nennen wie die Render-Adresse.
    const bundle = async (a) => (await (await fetch(`${a}/`, { signal: AbortSignal.timeout(60000) })).text()).match(/\/_expo\/static\/js\/web\/index-[^"]+\.js/)?.[0];
    const [cloudflare, render] = await Promise.all([bundle(basis), bundle('https://all-media-website.onrender.com')]);
    if (!cloudflare || cloudflare !== render) return `Startseite nennt ${cloudflare}, Render ${render}`;
    const datei = await fetch(basis + cloudflare, { method: 'HEAD', signal: AbortSignal.timeout(60000) });
    return datei.ok ? '' : `Bundle ${cloudflare}: HTTP ${datei.status}`;
  } catch (e) {
    return e.message;
  }
}

(async () => {
  git('fetch -q origin');
  const offen = git('status --porcelain').split('\n').filter(Boolean).length;
  const ungepusht = git('log --oneline origin/main..HEAD').split('\n').filter(Boolean).length;
  const kopf = git('rev-parse --short origin/main');
  const ziel = git(`log -1 --format=%h origin/main -- ${BAUPFADE.join(' ')}`);
  // Live darf auch ein späterer Commit sein, etwa nach einem Deploy von Hand.
  const erreicht = (live) => {
    if (typeof live !== 'string' || !/^[a-f0-9]{7,40}$/.test(live)) return false;
    try { git(`merge-base --is-ancestor ${ziel} ${live}`); return true; } catch { return false; }
  };

  console.log(`Nicht committet: ${offen}   Ungepusht: ${ungepusht}   origin/main: ${kopf}`);
  if (ziel !== kopf) {
    console.log(`Seit ${ziel} nichts unter ${BAUPFADE.join('/, ')}/ geändert — Render baut dafür nicht, Ziel ist ${ziel}.`);
  }
  if (offen || ungepusht) {
    console.log('Achtung: Diese Änderungen gehen nicht live, bis sie committet und gepusht sind.');
  }

  const beginn = Date.now();
  let zuletzt = '';
  while (Date.now() - beginn < MINUTEN * 60000) {
    const staende = await Promise.all(ADRESSEN.map(liveStand));
    const sekunden = Math.round((Date.now() - beginn) / 1000);
    const zeile = staende.map((live, i) => `${ADRESSEN[i]}: ` + (live.fehler
      ? `nicht erreichbar (${live.fehler})` : `live ${live.commit}, gestartet ${live.gestartet}`)).join(' | ');
    if (zeile !== zuletzt || sekunden % 120 < TAKT / 1000) console.log(`[${sekunden} s] ${zeile}`);
    zuletzt = zeile;
    const commit = staende[0].commit;
    if (staende.every((live) => !live.fehler && live.commit === commit) && erreicht(commit)) {
      console.log(`Live auf allen ${ADRESSEN.length} Adressen: ${commit}, enthält ${ziel} (nach ${sekunden} s).`);
      const fehler = await cacheLeeren();
      if (fehler) {
        console.error(`ACHTUNG: Cloudflare-Cache nicht geleert (${fehler}). Bis zu 24 Stunden kann die alte Startseite kommen. Befehl wiederholen.`);
        process.exit(3);
      }
      console.log('Cloudflare-Cache geleert, Startseite nennt das aktuelle Bundle.');
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, TAKT));
  }
  // Erst in der Deploy-Liste nachsehen, ob es überhaupt einen Versuch gab.
  console.error(`Nach ${MINUTEN} Minuten noch nicht live. In der Deploy-Liste des Dienstes all-media-website nachsehen:`);
  console.error('  kein Eintrag für den Commit → Build-Filter des Dienstes prüfen, Deploy manuell anstoßen');
  console.error('  Eintrag mit Fehler           → Build-Log lesen');
  console.error('Render-API-Schlüssel: Vault, 04 Ressourcen/Zugangsdaten/Render.md.md');
  process.exit(1);
})();
