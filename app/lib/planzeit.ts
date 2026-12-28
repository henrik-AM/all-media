/**
 * Zeitpunkte geplanter Nachrichten. Gespeichert wird immer der Augenblick,
 * gezeigt die Ortszeit dieses Geräts. Die übersprungene Stunde der
 * Sommerzeit macht `Date` selbst zur nächsten gültigen Uhrzeit; in der
 * doppelten Stunde im Herbst steht dabei, welche gemeint ist.
 */
const ChatKarten = require('../../gemeinsam/chatkarten') as typeof import('../../gemeinsam/chatkarten');

const JAHR = 365 * 86400000;

/** Der Satz, warum dieser Zeitpunkt nicht geht, oder null. */
export function planzeitFehler(d: Date, jetzt = new Date()): string | null {
  if (!Number.isFinite(d.getTime())) return 'Bitte wähle Datum und Uhrzeit.';
  if (d.getTime() <= jetzt.getTime()) return 'Bitte wähle einen Zeitpunkt in der Zukunft.';
  if (d.getTime() > jetzt.getTime() + JAHR) return 'Höchstens ein Jahr im Voraus.';
  return null;
}

/** Beginn der Winterzeit: beide Zeitpunkte mit dieser Uhrzeit, die Sommerzeit zuerst. Sonst null. Meist eine Stunde, auf der Lord-Howe-Insel 30 Minuten. */
export function doppelteUhrzeit(d: Date): [Date, Date] | null {
  for (const richtung of [1, -1]) {
    const ms = (new Date(d.getTime() + richtung * 3 * 3600000).getTimezoneOffset() - d.getTimezoneOffset()) * 60000;
    if (ms * richtung <= 0) continue;
    const andere = new Date(d.getTime() + ms);
    if (ChatKarten.uhr(andere) === ChatKarten.uhr(d)) return ms > 0 ? [d, andere] : [andere, d];
  }
  return null;
}

/** „ (Sommerzeit)“, wenn es diese Uhrzeit an dem Tag zweimal gibt. */
function welche(d: Date): string {
  const beide = doppelteUhrzeit(d);
  return !beide ? '' : beide[0].getTime() === d.getTime() ? ' (Sommerzeit)' : ' (Winterzeit)';
}

/** „Heute, 18:30 Uhr“, „Morgen, …“, sonst „Fr., 24.12.2027, …“. */
export function planzeitText(d: Date, jetzt = new Date()): string {
  const tag = (n: number) => new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() + n).toDateString();
  const name = d.toDateString() === tag(0) ? 'Heute' : d.toDateString() === tag(1) ? 'Morgen' : ChatKarten.tag(d);
  return `${name}, ${ChatKarten.uhr(d)} Uhr${welche(d)}`;
}
