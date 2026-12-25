/**
 * GIF-Suche über KLIPY (Messenger-Feedback Dezember 2026, Kasten 7).
 *
 * KLIPY verlangt, dass Suche und Bilder direkt vom Gerät kommen; ein
 * Zwischenserver ist laut Bedingungen verboten. Der Server gibt deshalb nur
 * den Schlüssel heraus, und zwar erst, wenn die Datenbank ja sagt
 * (gif_suche_erlaubt, Schema 190: ab 16 laut hinterlegtem Geburtsdatum).
 *
 * Der Schlüssel steht nur in Umgebungsvariablen, nie im Bündel, nie im Log.
 * Fehlen sie oder steht KLIPY_AN nicht auf 1, ist die Suche aus: So bleibt
 * sie live, bis KLIPY den Echtbetrieb freigegeben hat.
 */
const schluessel = (geraet) => String(process.env[geraet === 'web' ? 'KLIPY_SCHLUESSEL_WEB' : 'KLIPY_SCHLUESSEL_APP'] || '').trim();

const an = () => process.env.KLIPY_AN === '1' && Boolean(schluessel('web') && schluessel('app'));

/** { an: false, grund: 'aus' | 'alter' } oder { an: true, schluessel } */
async function zugang(db, nutzerId, geraet) {
  if (!db || !nutzerId) {
    const e = new Error('Bitte anmelden');
    e.status = 401;
    throw e;
  }
  if (!an()) return { ok: true, an: false, grund: 'aus' };
  const { data, error } = await db.rpc('gif_suche_erlaubt');
  if (error) throw new Error('Die GIF-Suche ist gerade nicht erreichbar.');
  if (data !== true) return { ok: true, an: false, grund: 'alter' };
  return { ok: true, an: true, schluessel: schluessel(geraet) };
}

module.exports = { an, zugang };
