#!/usr/bin/env node
/*
 * Brevo-Tagesverbrauch (Fahrplan Mail/Captcha C16, Welle 3, 10.12.2026).
 *
 * Supabase verschickt Registrierungs- und Passwortmails über Brevo (Free:
 * 300 Mails/Tag, ohne Zahlungsmittel). Wird das Tageslimit erreicht, kommen
 * Bestätigungsmails nicht mehr an — es kostet nichts, sperrt aber still die
 * Registrierung. Zusätzlich gefährden Bounces und Spam-Meldungen das Konto.
 *
 * Aufruf:  BREVO_API_KEY=xkeysib-… node tools/brevo-verbrauch.mjs [--tage 7]
 * Exit 0 = ruhig, 1 = Warnung (Schwelle überschritten), 2 = Abruf gescheitert.
 *
 * Schwellen: 200 Mails/Tag (zwei Drittel des Limits), Bounce-Quote > 5 %,
 * jede Spam-Meldung, jeder geblockte Versand. Der Schlüssel kommt nur aus der
 * Umgebung (Vault: Zugangsdaten/Brevo.md), nie aus dem Repo.
 */
const SCHLUESSEL = (process.env.BREVO_API_KEY || '').trim();
const TAGES_LIMIT = 300;
const WARN_AB = Number(process.env.BREVO_WARN_AB || 200);
const tageArg = process.argv.indexOf('--tage');
const TAGE = tageArg > 0 ? Math.max(1, Number(process.argv[tageArg + 1]) || 7) : 7;

async function holen(pfad) {
  const antwort = await fetch(`https://api.brevo.com/v3${pfad}`, {
    headers: { 'api-key': SCHLUESSEL, accept: 'application/json' },
    signal: AbortSignal.timeout(20000),
  });
  if (!antwort.ok) throw new Error(`${pfad}: HTTP ${antwort.status}`);
  return antwort.json();
}

async function main() {
  if (!SCHLUESSEL) {
    console.error('BREVO_API_KEY fehlt (Vault: Zugangsdaten/Brevo.md).');
    return 2;
  }
  const [konto, bericht] = await Promise.all([
    holen('/account'),
    holen(`/smtp/statistics/reports?days=${TAGE}`),
  ]);
  const tarif = (konto.plan || []).map((p) => `${p.type} ${p.credits ?? ''} ${p.creditsType ?? ''}`.trim()).join(', ');
  console.log(`Brevo-Tarif: ${tarif || 'unbekannt'} · SMTP ${konto.relay?.enabled ? 'aktiv' : 'AUS'}`);

  const warnungen = [];
  if (!konto.relay?.enabled) warnungen.push('SMTP-Versand ist bei Brevo deaktiviert');
  const tage = (bericht.reports || []).slice().sort((a, b) => a.date.localeCompare(b.date));
  for (const t of tage) {
    const bounces = (t.hardBounces || 0) + (t.softBounces || 0);
    const quote = t.requests ? bounces / t.requests : 0;
    console.log(
      `${t.date}  ${String(t.requests).padStart(4)}/${TAGES_LIMIT}  zugestellt ${t.delivered}` +
        `  Bounces ${bounces}  Spam ${t.spamReports}  geblockt ${t.blocked}  Fehler ${t.error}`
    );
    if (t.requests >= WARN_AB) warnungen.push(`${t.date}: ${t.requests} Mails (Warnschwelle ${WARN_AB}, Limit ${TAGES_LIMIT})`);
    if (t.requests >= 20 && quote > 0.05) warnungen.push(`${t.date}: Bounce-Quote ${(quote * 100).toFixed(1)} %`);
    if (t.spamReports > 0) warnungen.push(`${t.date}: ${t.spamReports} Spam-Meldung(en)`);
    if (t.blocked > 0) warnungen.push(`${t.date}: ${t.blocked} geblockte Mail(s)`);
  }
  if (!tage.length) console.log('Keine Versanddaten im Zeitraum.');

  if (warnungen.length) {
    console.log('\nWARNUNG');
    for (const w of warnungen) console.log(`  - ${w}`);
    return 1;
  }
  console.log('\nruhig');
  return 0;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error('Abruf gescheitert:', e.message);
    process.exit(2);
  }
);
