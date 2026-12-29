#!/usr/bin/env node
/*
 * Verbrauch der Gratis-Kontingente messen und vor der Grenze warnen
 * (Byte-Budget, OF Allein 18, 29.12.2026). Liest nur, ändert nichts, sperrt nichts.
 *
 * Was gemessen wird:
 *  - Render: ausgehende Bytes des Kalendermonats, Grenze 5 GB. Ohne Zahlungsmittel
 *    steht die Website danach bis Monatsende still.
 *  - Bunny: Monatsmenge, Kosten, Guthaben. Bei leerem Guthaben fehlen alle Medien.
 *  - Supabase: Datenbankgröße (Grenze 500 MB), Anfragen je Dienst, ausgefallene
 *    Minutenjobs („job startup timeout“ = Datenbank überlastet) in 23 Stunden.
 *
 * Was NICHT geht: der Supabase-Egress (5 GB). Es gibt dafür keine Schnittstelle, und in
 * den Logs fehlt bei zwei Dritteln der Antworten die Größe (29.12.2026: 3.623 von 10.601
 * hatten eine). Auch der Netzwerkzähler der Datenbankmaschine taugt nicht: 3,97 MB
 * geladen, Zähler +0,66 MB. Verbindlich ist die Usage-Seite im Supabase-Dashboard.
 * Als Frühwarnung dient die Zahl der Anfragen gegen die Vortage (Dauerabfragen).
 *
 * Aufruf:  RENDER_API_KEY=… BUNNY_API_KEY=… SUPABASE_TOKEN=… \
 *            node tools/verbrauch.mjs [--verlauf <datei.jsonl>]
 * Exit 0 = ruhig, 1 = neue Warnung, 2 = ein Abruf ist gescheitert, 3 = beides.
 * Mit --verlauf wird je Lauf eine Zeile angehängt. Hat der Aufrufer die Warnung zugestellt,
 * ruft er --quittieren <Messung> --verlauf <datei> auf; erst dann schweigt dieselbe Warnung. Schlüssel kommen nur aus der Umgebung (Vault), nie aus dem Repo.
 */
import { appendFileSync, readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const MB = 1e6;
const TAG = 86400e3;
export const GRENZEN = {
  renderMB: 5000,
  datenbankMB: 500,
  bunnyGuthabenDollar: 2,
  bunnyReichweiteTage: 60,
};
// Stufen aus dem Byte-Budget-Plan vom 26.10.2026
const STUFEN = [[0.85, 'rot'], [0.7, 'orange'], [0.5, 'gelb']];
const NAMEN = {
  render: 'Render-Bandbreite', 'render-hochrechnung': 'Render-Hochrechnung', bunny: 'Bunny-Guthaben', datenbank: 'Datenbankgröße',
  last: 'Minutenjobs nicht rechtzeitig gestartet', storage: 'Storage-Anfragen bei Supabase', anfragen: 'ungewöhnlich viele Anfragen',
};
const RANG = { ruhig: 0, gelb: 1, orange: 2, rot: 3 };

export function stufe(anteil) {
  return STUFEN.find(([ab]) => anteil >= ab)?.[1] ?? 'ruhig';
}

/** Kalendermonat in UTC, so wie Render abrechnet. */
export function monat(jetzt) {
  const d = new Date(jetzt);
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  const ende = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  return { start, ende, name: d.toISOString().slice(0, 7) };
}

/** Stand + Schnitt der letzten 7 Tage × Resttage. */
export function hochrechnung(werte, jetzt) {
  const { start, ende } = monat(jetzt);
  let summe = 0;
  let woche = 0;
  for (const w of werte) {
    const t = Date.parse(w.timestamp);
    if (t >= start) summe += w.value;
    if (t >= jetzt - 7 * TAG) woche += w.value;
  }
  return { summe, monatsende: summe + (woche / 7) * ((ende - jetzt) / TAG) };
}

const summe = (anfragen) => Object.values(anfragen).reduce((a, n) => a + n, 0);

/** Ausreißer: über 30.000 Anfragen in 23 h und mehr als das Dreifache des Medians der letzten Läufe. */
export function anfragenAusreisser(anfragen, zeilen) {
  const vor = zeilen.filter((z) => z.anfragen).slice(-14).map((z) => summe(z.anfragen)).sort((a, b) => a - b);
  if (vor.length < 3) return null;
  const median = vor[Math.floor(vor.length / 2)];
  const jetzt = summe(anfragen);
  return jetzt > 30000 && jetzt > 3 * median ? { jetzt, median } : null;
}

export function bewerten(m) {
  const w = [];
  const neu = (id, st, text) => { if (st !== 'ruhig') w.push({ id, stufe: st, text }); };
  if (m.render) {
    const a = m.render.summe / GRENZEN.renderMB;
    const h = m.render.monatsende / GRENZEN.renderMB;
    neu('render', stufe(a), `Render: ${Math.round(a * 100)} % der 5 GB verbraucht`);
    if (h >= 1) neu('render-hochrechnung', 'orange', `Render: bei diesem Tempo ${Math.round(h * 100)} % bis Monatsende`);
  }
  if (m.bunny) {
    const { guthaben, kosten, tagImMonat } = m.bunny;
    const reichweite = kosten > 0 ? guthaben / (kosten / tagImMonat) : null;
    if (guthaben <= 0) neu('bunny', 'rot', 'Bunny: Guthaben leer, Medien können ausfallen');
    else if (guthaben < GRENZEN.bunnyGuthabenDollar || (reichweite != null && reichweite < GRENZEN.bunnyReichweiteTage)) {
      neu('bunny', 'orange', `Bunny: Guthaben ${guthaben.toFixed(2)} $, ${reichweite == null ? 'Reichweite unbekannt' : `reicht rechnerisch ${Math.round(reichweite)} Tage`}`);
    }
  }
  if (m.datenbankMB != null) {
    const a = m.datenbankMB / GRENZEN.datenbankMB;
    neu('datenbank', stufe(a), `Supabase: Datenbank ${Math.round(a * 100)} % von 500 MB`);
  }
  if (m.jobAusfaelle > 0) neu('last', 'orange', `Supabase: ${m.jobAusfaelle} Minutenjobs nicht rechtzeitig gestartet, Hinweis auf Überlastung`);
  if (m.anfragen?.storage > 0) neu('storage', 'gelb', `Supabase: ${m.anfragen.storage} Storage-Anfragen, Medien sollten über Bunny laufen`);
  if (m.ausreisser) neu('anfragen', 'orange', `Supabase: ${m.ausreisser.jetzt} Anfragen in 23 h, üblich ${m.ausreisser.median}`);
  return w;
}

/**
 * Nur melden, was neu ist oder schlimmer als alles, was in diesem Monat schon zugestellt wurde.
 * „last“ und „anfragen“ sind Ereignisse eines Tages: Sie melden 7 Tage nach der letzten
 * zugestellten Meldung wieder. Zugestellt ist eine Meldung erst mit einer Quittung.
 */
export function neueWarnungen(warnungen, zeilen, jetzt) {
  const quittiert = new Set(zeilen.map((z) => z.quittiert).filter(Boolean));
  const gemeldet = zeilen.filter((z) => quittiert.has(z.zeit));
  return warnungen.filter((w) => {
    const ab = w.id === 'last' || w.id === 'anfragen' ? jetzt - 7 * TAG : monat(jetzt).start;
    const vorher = gemeldet
      .filter((z) => Date.parse(z.zeit) > ab)
      .flatMap((z) => z.warnungen || [])
      .filter((v) => v.id === w.id && v.neu)
      .map((v) => RANG[v.stufe]);
    return RANG[w.stufe] > Math.max(0, ...vorher);
  });
}

export function metrikWerte(text) {
  const wert = (muster) => {
    const t = text.match(muster);
    return t ? Number(t[1]) : null;
  };
  return { datenbankMB: wert(/^pg_database_size_mb\{[^}]*\} (\S+)/m) };
}

async function holen(url, kopf, alsText) {
  const antwort = await fetch(url, { headers: { accept: '*/*', ...kopf }, signal: AbortSignal.timeout(30000) });
  if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
  return alsText ? antwort.text() : antwort.json();
}

async function renderMessen(key, jetzt) {
  const kopf = { authorization: `Bearer ${key}` };
  const basis = process.env.VERBRAUCH_RENDER_URL || 'https://api.render.com/v1';
  const dienste = await holen(`${basis}/services?limit=100`, kopf);
  const ids = dienste.map((d) => d.service.id);
  if (!ids.length) throw new Error('kein Dienst gefunden');
  // 7 Tage vor Monatsbeginn mitladen, sonst fehlt am Monatsanfang der Wochenschnitt.
  const start = new Date(Math.min(monat(jetzt).start, jetzt - 7 * TAG)).toISOString();
  const werte = [];
  for (const id of ids) {
    const reihen = await holen(`${basis}/metrics/bandwidth?resource=${id}&startTime=${start}&endTime=${new Date(jetzt).toISOString()}`, kopf);
    for (const r of reihen) {
      if (r.unit !== 'mb') throw new Error(`unerwartete Einheit ${r.unit}`);
      werte.push(...r.values);
    }
  }
  return hochrechnung(werte, jetzt);
}

async function bunnyMessen(key, jetzt) {
  const b = await holen(`${process.env.VERBRAUCH_BUNNY_URL || 'https://api.bunny.net'}/billing`, { AccessKey: key });
  for (const feld of ['Balance', 'ThisMonthCharges', 'MonthlyBandwidthUsed']) {
    if (!Number.isFinite(b[feld])) throw new Error(`${feld} fehlt in der Antwort`);
  }
  return { guthaben: b.Balance, kosten: b.ThisMonthCharges, mb: b.MonthlyBandwidthUsed / MB, tagImMonat: new Date(jetzt).getUTCDate() };
}

async function supabaseMessen(token, jetzt) {
  const ref = process.env.SUPABASE_REF || 'ijztosbjfybdgotpdixw';
  const basis = `${process.env.VERBRAUCH_SUPABASE_URL || 'https://api.supabase.com'}/v1/projects/${ref}/analytics`;
  const kopf = { authorization: `Bearer ${token}` };
  const logs = async (sql) => {
    const q = new URLSearchParams({
      sql,
      iso_timestamp_start: new Date(jetzt - 23 * 3600e3).toISOString(),
      iso_timestamp_end: new Date(jetzt).toISOString(),
    });
    const a = await holen(`${basis}/endpoints/logs?${q}`, kopf);
    // Die Schnittstelle meldet SQL-Fehler mit HTTP 200.
    if (a.error || !Array.isArray(a.result)) throw new Error(`Logs: ${JSON.stringify(a.error ?? a).slice(0, 200)}`);
    return a.result;
  };
  const werte = metrikWerte(await holen(`${basis}/metrics`, kopf, true));
  if (!Number.isFinite(werte.datenbankMB)) throw new Error('Datenbankgröße fehlt in den Metriken');
  const zeilen = await logs("select splitByChar('/', log_attributes['request.path'])[2] as dienst, count(*) as n from logs where source='edge_logs' group by dienst");
  const anfragen = Object.fromEntries(zeilen.map((z) => [z.dienst || 'ohne', Number(z.n)]));
  const [jobs] = await logs("select count(*) as n from logs where source='postgres_logs' and event_message like '%job startup timeout%'");
  return { ...werte, anfragen, jobAusfaelle: Number(jobs?.n ?? 0) };
}

function verlaufLesen(datei) {
  try {
    return readFileSync(datei, 'utf8').split('\n').flatMap((z) => {
      try { return z ? [JSON.parse(z)] : []; } catch { return []; }
    });
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

async function main() {
  const i = process.argv.indexOf('--verlauf');
  const datei = i > 0 ? process.argv[i + 1] : null;
  if (i > 0 && !datei) { console.error('--verlauf braucht einen Dateinamen'); return 2; }
  const q = process.argv.indexOf('--quittieren');
  if (q > 0) {
    const zeit = process.argv[q + 1];
    if (!datei || !verlaufLesen(datei).some((z) => z.zeit === zeit)) { console.error('Messung nicht im Verlauf'); return 2; }
    appendFileSync(datei, `${JSON.stringify({ quittiert: zeit })}\n`);
    return 0;
  }
  const jetzt = Date.now();
  const zeilen = datei ? verlaufLesen(datei) : [];
  const fehler = [];
  const versuchen = async (name, variable, fn) => {
    const key = (process.env[variable] || '').trim();
    try {
      if (!key) throw new Error(`${variable} fehlt`);
      return await fn(key, jetzt);
    } catch (e) {
      fehler.push(`${name}: ${e.message}`);
      return null;
    }
  };
  const [render, bunny, supabase] = await Promise.all([
    versuchen('Render', 'RENDER_API_KEY', renderMessen),
    versuchen('Bunny', 'BUNNY_API_KEY', bunnyMessen),
    versuchen('Supabase', 'SUPABASE_TOKEN', supabaseMessen),
  ]);
  const zeile = { zeit: new Date(jetzt).toISOString(), render, bunny, ...supabase };
  const ausreisser = supabase && anfragenAusreisser(supabase.anfragen, zeilen);
  const warnungen = bewerten({ render, bunny, ...supabase, ausreisser });
  const neu = neueWarnungen(warnungen, zeilen, jetzt);

  console.log(`Messung ${zeile.zeit}`);
  if (render) console.log(`Render    ${Math.round(render.summe)} von ${GRENZEN.renderMB} MB im Monat, Hochrechnung ${Math.round(render.monatsende)} MB`);
  if (bunny) console.log(`Bunny     ${Math.round(bunny.mb)} MB im Monat, Kosten ${bunny.kosten.toFixed(2)} $, Guthaben ${bunny.guthaben.toFixed(2)} $`);
  if (supabase) {
    console.log(`Supabase  Datenbank ${Math.round(supabase.datenbankMB)} von ${GRENZEN.datenbankMB} MB, nicht gestartete Minutenjobs ${supabase.jobAusfaelle}`);
    console.log(`          Anfragen in 23 h: ${Object.entries(supabase.anfragen).map(([d, n]) => `${d} ${n}`).join(', ') || 'keine'}`);
    console.log('          Egress (5 GB) nur im Dashboard messbar');
  }
  for (const w of warnungen) console.log(`${neu.includes(w) ? 'WARNUNG' : 'bekannt'} [${w.stufe}] ${w.text}`);
  if (neu.length) console.log(`Gründe: ${neu.map((w) => `${NAMEN[w.id]} (${w.stufe})`).join(', ')}`);
  for (const f of fehler) console.log(`FEHLER ${f}`);
  if (!warnungen.length && !fehler.length) console.log('ruhig');
  if (datei) appendFileSync(datei, `${JSON.stringify({ ...zeile, warnungen: warnungen.map((w) => ({ id: w.id, stufe: w.stufe, neu: neu.includes(w) })) })}\n`);
  return (neu.length ? 1 : 0) + (fehler.length ? 2 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main().then((c) => { process.exitCode = c; }, (e) => { console.error('Abbruch:', e.message); process.exitCode = 2; });
}
