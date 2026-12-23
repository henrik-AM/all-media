/**
 * Dateien gelöschter Konten entfernen (Schema 177, Fund A10).
 *
 * konto_loeschen() löscht das Konto und merkt in derselben Transaktion alle
 * Dateien in `medien_loeschauftraege` vor. Hier werden die Bytes entfernt —
 * mit der Dienstrolle, denn das Konto gibt es dann nicht mehr:
 *
 *   - sofort, wenn App oder Website nach dem Löschen anklopfen
 *     (POST /api/medien/aufraeumen),
 *   - beim Start des Servers und stündlich, falls das ausblieb oder ein
 *     Speicher gerade nicht antwortete.
 *
 * Je Datei erst das Supabase-Original (Schema 116 hebt es beim Umzug auf),
 * dann Bunny. Erledigt meldet der Server nur, was an beiden Orten weg ist; der
 * Rest bleibt vorgemerkt. Gemeldete Dateien gibt die Datenbank erst nach der
 * Entscheidung heraus.
 */
const Bunny = require('./bunny');

const JE_RUNDE = 50;
const RUNDEN_HOECHSTENS = 40;
// Der Anstoß kommt ohne Anmeldung: Dauerklopfen darf keine Endlosschleife ergeben.
const DURCHGAENGE_HOECHSTENS = 3;
// Mindestens so viel Abstand zwischen zwei Läufen; was dazwischen klopft, teilt sich den nächsten.
const ABSTAND_MS = 5000;
const ZEIT_MS = 30 * 1000;
const STUNDE_MS = 60 * 60 * 1000;
const LOKAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;

function dienstclient() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const { createClient } = require('@supabase/supabase-js');
  const { supabaseUrl } = require('./supabase');
  return createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    // Eine hängende Anfrage hielte sonst alle weiteren Läufe auf.
    global: { fetch: (adresse, optionen) => fetch(adresse, { ...optionen, signal: AbortSignal.timeout(ZEIT_MS) }) },
  });
}

/*
 * Prüfläufe verbinden die lokale Supabase mit den echten Bunny-Schlüsseln
 * (pruefen-lokal.sh). Pfade aus einer Wegwerfdatenbank dürfen dort nie etwas
 * löschen — außer der Speicher ist selbst der lokale Nachbau.
 */
function bunnyErlaubt(umgebung = process.env) {
  const { supabaseUrl } = require('./supabase');
  if (!LOKAL.test(String(supabaseUrl || ''))) return true;
  return LOKAL.test(String(umgebung.BUNNY_STORAGE_HOST || ''));
}

/** Eine Runde. Gibt { geholt, erledigt } zurück; wirft, wenn die Datenbank nicht antwortet. */
async function runde(dienst, bunny = Bunny, erlaubt = bunnyErlaubt()) {
  const { data, error } = await dienst.rpc('medien_loeschauftraege_holen', { p_anzahl: JE_RUNDE });
  if (error) throw error;
  const auftraege = data || [];
  if (!auftraege.length) return { geholt: 0, erledigt: 0 };

  // Fehlende Dateien meldet die Storage-API nicht als Fehler. Ob das Original
  // wirklich weg ist, prüft medien_loeschauftraege_erledigt() in der Datenbank.
  // Nur Dateien des gelöschten Kontos: Unter demselben Pfad kann eine fremde liegen.
  const originale = auftraege.filter((a) => a.speicher).map((a) => a.pfad);
  if (originale.length) {
    const { error: speicher } = await dienst.storage.from('media').remove(originale);
    if (speicher) throw speicher;
  }

  const weg = [];
  for (const auftrag of auftraege) {
    if (!auftrag.bunny) { weg.push(auftrag); continue; }
    if (!erlaubt) continue;
    const r = await bunny.loeschen(auftrag.pfad);
    if (r.ok || r.fehlt) weg.push(auftrag);
  }
  if (!weg.length) return { geholt: auftraege.length, erledigt: 0 };
  const { data: erledigt, error: melden } = await dienst.rpc('medien_loeschauftraege_erledigt', {
    p_pfade: weg.map((a) => a.pfad),
    p_fassungen: weg.map((a) => a.fassung),
  });
  if (melden) throw melden;
  return { geholt: auftraege.length, erledigt: Number(erledigt) || 0 };
}

let laeuft = null;
let nochmal = false;
let zuletzt = 0;

/** Alles Fällige abarbeiten. Gleichzeitige Aufrufe teilen sich einen Lauf. */
function aufraeumen() {
  if (laeuft) { nochmal = true; return laeuft; }
  laeuft = (async () => {
    let geholt = 0;
    let erledigt = 0;
    try {
      // Der Aufschub gehört vor das erste return: Ohne ihn setzte finally `laeuft` zurück, bevor es gesetzt ist.
      await new Promise((ok) => setTimeout(ok, Math.max(0, zuletzt + ABSTAND_MS - Date.now())));
      const dienst = dienstclient();
      if (!dienst) return { geholt, erledigt };
      for (let durchgang = 0; durchgang < DURCHGAENGE_HOECHSTENS && (!durchgang || nochmal); durchgang += 1) {
        nochmal = false;
        for (let i = 0; i < RUNDEN_HOECHSTENS; i += 1) {
          const r = await runde(dienst);
          geholt += r.geholt;
          erledigt += r.erledigt;
          if (r.geholt < JE_RUNDE) break;
        }
      }
      // Nur Zahlen: Pfade enthalten die Kennung des gelöschten Kontos.
      if (geholt) console.log(`Löschaufträge: ${erledigt}/${geholt} Dateien entfernt`);
    } catch (e) {
      // PGRST202: Schema 177 ist noch nicht eingespielt.
      if (e?.code !== 'PGRST202') console.error('Löschaufträge fehlgeschlagen:', e?.code || e?.name || 'UNBEKANNT');
    } finally {
      zuletzt = Date.now();
      laeuft = null;
    }
    return { geholt, erledigt };
  })();
  return laeuft;
}

function arbeiterStarten() {
  const lauf = async () => {
    // Uploads, die beim Löschen gerade liefen (medien_verwaiste_vormerken).
    const { error } = (await dienstclient()?.rpc('medien_verwaiste_vormerken')) || {};
    if (error && error.code !== 'PGRST202') console.error('Verwaiste Dateien vormerken fehlgeschlagen:', error.code);
    await aufraeumen();
  };
  const start = () => void lauf().catch((e) => console.error('Löschaufträge fehlgeschlagen:', e?.name || 'UNBEKANNT'));
  const timer = setInterval(start, STUNDE_MS);
  timer.unref();
  start();
  return timer;
}

module.exports = { aufraeumen, arbeiterStarten, runde, bunnyErlaubt };
