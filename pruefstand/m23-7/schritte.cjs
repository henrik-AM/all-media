const m = require('./geraete.cjs');
const lies = (k) => (...a) => m[k](...a);
const [pruefe, bis, find, da, zeig, tipp, neuerChat, chatAuf, warte, sql] = ['pruefe', 'bis', 'find', 'da', 'zeig', 'tipp', 'neuerChat', 'chatAuf', 'warte', 'sql'].map(lies);
const bild = (g, n) => m.G[g].bild(n);
let c;
const auf = async () => { c = neuerChat(); await Promise.all([chatAuf('ios', c), chatAuf('android', c)]); };
const blatt = async (g, r) => { await tipp(g, 'chat-sticker'); await tipp(g, 'blatt-reiter-' + r); await warte(500); };
module.exports = {
  async stand() { for (const g of ['ios', 'android']) { console.log(g, zeig(g).slice(0, 900)); bild(g, 'stand'); } },
  async blaetter() {
    await auf();
    for (const g of ['ios', 'android']) {
      await tipp(g, 'chat-sticker'); pruefe(`7.1 ${g}: Emojis unter „Emojis“`, !!(await da(g, 'blatt-emoji'))); bild(g, 'emojis');
      await tipp(g, 'blatt-reiter-sticker'); pruefe(`7.1 ${g}: Reiter Sticker ohne Emojis`, !!(await da(g, 'sticker-neu')) && !find(g, 'blatt-emoji')); bild(g, 'sticker-leer');
      await tipp(g, 'sticker-neu'); await warte(3500); bild(g, 'auswahl'); console.log(g, zeig(g).slice(0, 900));
    }
  },
  async auswahl() {
    await auf(); await blatt('ios', 'sticker'); await tipp('ios', 'sticker-neu'); await warte(4000); bild('ios', 'auswahl'); console.log(zeig('ios').slice(-1500));
  },
  // Android erstellt und sendet, iPhone empfängt, speichert und schickt zurück.
  async android() {
    await auf(); await blatt('android', 'sticker'); await tipp('android', 'sticker-neu'); await tipp('android', /^Photo taken/, (e) => e.y === Math.min(...m.G.android.alle().filter((x) => /^Photo taken/.test(x.t)).map((x) => x.y)) && e.x < 300); await tipp('android', 'Done');
    pruefe('7.2 android: Zuschnitt öffnet', !!(await da('android', 'sticker-rahmen', 40)), zeig('android')); await tipp('android', 'sticker-form-kreis'); await tipp('android', 'sticker-groesser'); bild('android', 'zuschnitt');
    await tipp('android', 'sticker-speichern'); pruefe('7.2 android: in der Sammlung', !!(await da('android', /^sticker-eigen$/, 60)), zeig('android')); await warte(1500); bild('android', 'sammlung');
    await tipp('android', 'sticker-eigen'); pruefe('7.2 iPhone zeigt den Sticker', !!(await da('ios', /chat-sticker-bild|^Sticker/, 60)), zeig('ios')); await warte(2000); bild('ios', 'sticker'); bild('android', 'sticker');
    await tipp('ios', /chat-sticker-bild|^Sticker/, undefined, 0.8); await warte(600); bild('ios', 'menue'); await tipp('ios', /Sticker speichern$/);
    pruefe('7.3 iPhone hat gespeichert', !!(await bis(() => sql(`select count(*) from sticker_sammlung where user_id='${m.P}' and form='kreis'`) !== '0', 40)));
    await blatt('ios', 'sticker'); await tipp('ios', /sticker-eigen/); pruefe('7.3 weitergeschickt', !!(await bis(() => sql(`select count(*) from messages where chat_id='${c}' and media_type='sticker'`) === '2', 40)), zeig('ios')); await warte(2500); bild('android', 'zurueck');
  },
  async gif() {
    await auf(); await blatt('android', 'gif'); await warte(800); bild('android', 'gif-reiter'); await tipp('android', 'gif-galerie'); await tipp('android', /^GIF taken/); await tipp('android', 'Done');
    pruefe('7.7 iPhone zeigt das Galerie-GIF', !!(await da('ios', /chat-gif-bild|^GIF/, 80)), zeig('ios')); await warte(2000);
    for (const g of ['ios', 'android']) { bild(g, 'gif-a'); await warte(350); bild(g, 'gif-b'); await warte(450); bild(g, 'gif-c'); }
  },
  async klipy() {
    await auf(); await blatt('android', 'gif'); await warte(800); if (find('android', 'gif-zustimmen')) await tipp('android', 'gif-zustimmen'); await da('android', 'gif-treffer', 60); await warte(2500); bild('android', 'klipy-vorschlaege');
    pruefe('7.5 android: echte Vorschläge', !!find('android', 'gif-treffer'), zeig('android')); await tipp('android', 'gif-treffer', (e) => e.y > 1000 && e.y < 1500);
    pruefe('7.6 iPhone fragt erst', !!(await da('ios', /klipy-gif-zustimmen/, 60)), zeig('ios')); bild('ios', 'klipy-frage'); await tipp('ios', /klipy-gif-zustimmen/); await warte(4000);
    for (const g of ['ios', 'android']) { bild(g, 'klipy-a'); await warte(700); bild(g, 'klipy-b'); }
  },
  // Gegenrichtung. Die Fotoauswahl von iOS fehlt im Bedienbaum: Kachel 1 = Foto, 2 = GIF (Bild foto-2).
  async iphone() {
    await auf(); await blatt('ios', 'sticker'); await tipp('ios', 'sticker-neu'); await warte(3000); m.G.ios.druck({ x: 66, y: 215 });
    pruefe('7.2 iPhone: Zuschnitt öffnet', !!(await da('ios', /sticker-speichern/, 40)), zeig('ios')); await tipp('ios', /sticker-form-eckig/); bild('ios', 'zuschnitt'); await tipp('ios', /sticker-speichern/);
    pruefe('7.2 iPhone: in der Sammlung', !!(await da('ios', /sticker-eigen/, 60)), zeig('ios')); await warte(1500); bild('ios', 'sammlung'); await tipp('ios', /sticker-eigen/);
    await bis(() => sql(`select count(*) from messages where chat_id='${c}'`) === '1', 40); await warte(3000); bild('android', 'vom-iphone');
    await blatt('ios', 'gif'); await tipp('ios', 'gif-galerie'); await warte(3000); m.G.ios.druck({ x: 200, y: 215 });
    pruefe('7.7 iPhone: Galerie-GIF gesendet', !!(await bis(() => sql(`select count(*) from messages where chat_id='${c}' and media_type='gif'`) === '1', 60)), zeig('ios')); await warte(3000);
    for (const g of ['ios', 'android']) { bild(g, 'vom-a'); await warte(450); bild(g, 'vom-b'); }
  },
  async widerruf() {
    await auf(); await blatt('ios', 'gif'); await warte(2500); for (let i = 0; i < 12 && !find('ios', /gif-widerrufen|KLIPY nicht mehr verwenden/, (e) => e.y < 760); i++) { m.G.ios.wisch(1); await warte(300); }
    await tipp('ios', /gif-widerrufen|KLIPY nicht mehr verwenden/); pruefe('7.6 iPhone: Widerruf zeigt wieder den Hinweis', !!(await da('ios', /gif-zustimmen/)), zeig('ios')); bild('ios', 'widerruf');
  },
};
