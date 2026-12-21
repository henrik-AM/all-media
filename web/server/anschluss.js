/**
 * Wer fragt an? Schlüssel für die Bremse je Anschluss (Paket E, 21.12.2026).
 *
 * Auf Render stehen zwischen Browser und Server mehrere Stationen. Gemessen:
 *   x-forwarded-for: <Browser>, 172.68.x.x (Cloudflare), 10.x.x.x (Render)
 * `trust proxy = 1` ergab daraus die interne 10er-Adresse — alle Besucher
 * hinter derselben teilten sich 300 Anfragen je Minute. Die Zahl der Stationen
 * ändert sich mit einem eigenen Cloudflare-Proxy erneut, Abzählen taugt also
 * nicht, und der Anfang von x-forwarded-for ist vom Browser frei wählbar.
 *
 * cf-connecting-ip setzt Cloudflare selbst; schickt ein Browser den Kopf mit,
 * antwortet Cloudflare mit Fehler 1000 (gemessen). Nur auf Render vertrauen:
 * dort führt jeder Weg über Cloudflare, lokal könnte ihn jeder setzen.
 */
const net = require('node:net');

function anschlussAdresse(req, umgebung = process.env) {
  const cf = umgebung.RENDER ? req.headers['cf-connecting-ip'] : undefined;
  return typeof cf === 'string' && net.isIP(cf.trim()) ? cf.trim() : req.ip;
}

module.exports = { anschlussAdresse };
