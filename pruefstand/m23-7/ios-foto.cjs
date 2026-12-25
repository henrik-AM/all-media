// Blatt → „Aus Foto“, Systemfrage bejahen, Auswahl ansehen.
const m = require('./geraete.cjs'); (async () => {
  const c = m.neuerChat(); await m.chatAuf('ios', c); await m.tipp('ios', 'chat-sticker'); await m.tipp('ios', 'blatt-reiter-sticker'); await m.tipp('ios', 'sticker-neu');
  for (let i = 0; i < 4; i++) { await m.warte(1500); m.G.ios.bild('foto-' + i); const z = m.zeig('ios'); console.log(i, z.slice(-500)); const k = m.find('ios', /^(Zugriff auf alle Fotos erlauben|Vollen Zugriff erlauben|Allow Full Access|Erlauben|Allow)$/, (e) => e.typ === 'Button'); if (k) m.G.ios.druck(k); }
})();
