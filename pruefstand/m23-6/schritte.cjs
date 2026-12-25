const m = require('./geraete.cjs');
const lies = (k) => (...a) => m[k](...a);
const [pruefe, bis, find, da, zeig, tipp, schreib, neuerChat, chatAuf, plus, warte, sql] = ['pruefe', 'bis', 'find', 'da', 'zeig', 'tipp', 'schreib', 'neuerChat', 'chatAuf', 'plus', 'warte', 'sql'].map(lies);
const bild = (g, n) => m.G[g].bild(n);
let c;
const auf = async () => { c = neuerChat(); await Promise.all([chatAuf('ios', c), chatAuf('android', c)]); };
module.exports = {
  async stand() { for (const g of ['ios', 'android']) { console.log(g, zeig(g).slice(0, 500)); bild(g, 'stand'); } },
  async abstimmung() {
    await auf(); await plus('ios', 'abstimmung'); bild('ios', 'abstimmung-formular'); await tipp('ios', 'abstimmung-frage'); await warte(1200); bild('ios', 'tastatur');
    await schreib('ios', 'abstimmung-frage', 'pizza'); await schreib('ios', 'abstimmung-antwort-0', 'ja'); await schreib('ios', 'abstimmung-antwort-1', 'nein');
    pruefe('6.1 iPhone: nächstes Feld kommt von selbst, Senden über der Tastatur', !!find('ios', 'abstimmung-antwort-2') && !!find('ios', 'karte-senden'), zeig('ios')); bild('ios', 'abstimmung-tastatur');
    await tipp('ios', 'karte-senden');
    pruefe('6.1 Android zeigt die Karte', !!(await da('android', 'antwort-1', 60)), zeig('android'));
    await tipp('android', 'antwort-1');
    pruefe('6.2 iPhone sieht die Stimme', !!(await da('ios', /nein, 1 Stimme/i, 60)), zeig('ios'));
    await tipp('ios', 'antwort-0'); await tipp('android', 'antwort-0');
    pruefe('6.2 Android ändert, beide sehen 2 Stimmen', !!(await da('ios', /ja, 2 Stimmen/i, 60)) && !!(await da('android', /ja, 2 Stimmen/i, 40)), zeig('android'));
    bild('ios', 'abstimmung'); bild('android', 'abstimmung');
    await tipp('android', 'karte-wer'); await warte(600); bild('android', 'wer'); pruefe('Android: Namen', !!find('android', /^Du$/), zeig('android')); await tipp('android', 'blatt-zurueck');
    await tipp('ios', 'antwort-1', undefined, 0.8); pruefe('iPhone: langes Drücken öffnet das Menü, ohne „Bearbeiten“', !!(await da('ios', /Zurücknehmen$/)) && !find('ios', /Bearbeiten$/), zeig('ios')); bild('ios', 'menue');
  },
  async ereignis() {
    await auf(); await plus('android', 'ereignis'); await schreib('android', 'ereignis-name', 'Grillen'); bild('android', 'ereignis-tastatur');
    pruefe('6.3 Android: Senden bleibt über der Tastatur erreichbar', !!find('android', 'karte-senden', (e) => e.y < 2300), zeig('android'));
    await tipp('android', 'beginn-tag'); await tipp('android', 'monat-weiter'); await warte(500); bild('android', 'monat'); await tipp('android', 'tag-15');
    await tipp('android', 'beginn-uhr'); await warte(500); bild('android', 'walze'); await tipp('android', 'beginn-uhr'); await tipp('android', 'karte-senden');
    pruefe('6.3 iPhone zeigt das Ereignis', !!(await da('ios', 'zusage-0', 60)) && !!find('ios', /15\.01\.2027/), zeig('ios'));
    await tipp('ios', 'zusage-0'); pruefe('6.4 Android sieht die Zusage', !!(await da('android', /Dabei, 1/, 60)), zeig('android'));
    pruefe('6.4 iPhone kann nicht ändern', !find('ios', 'ereignis-aendern')); bild('ios', 'ereignis'); bild('android', 'ereignis');
    await tipp('ios', 'ereignis-kalender'); await warte(2500); bild('ios', 'kalender'); // Das Teilen-Blatt ist ein fremder Prozess und nur im Bild zu sehen (ios/kalender.png).
m.G.ios.druck({ x: 200, y: 460 }); await warte(1200);
    await tipp('android', 'ereignis-kalender'); await warte(3000); bild('android', 'kalender'); pruefe('6.4 Android: Teilen-Blatt', !find('android', 'ereignis-kalender'), zeig('android')); require('./android-ui.cjs').sh('input', 'keyevent', '4'); await warte(1200);
    await tipp('android', 'ereignis-aendern'); await tipp('android', 'beginn-tag'); await tipp('android', 'tag-20'); await tipp('android', 'karte-senden');
    pruefe('6.4 iPhone sieht die Änderung', !!(await da('ios', /20\.01\.2027/, 60)), zeig('ios'));
    await tipp('android', 'ereignis-absagen'); await warte(500); bild('android', 'absagen'); await tipp('android', /^Ereignis absagen$/);
    pruefe('6.4 iPhone sieht die Absage', !!(await da('ios', /Abgesagt/, 60)), zeig('ios')); bild('ios', 'abgesagt');
  },
  async anfrage() {
    require('./ios-ui.cjs').xcrun('location', 'set', '51.5,7.4'); require('./ios-ui.cjs').xcrun('privacy', 'grant', 'location', 'host.exp.Exponent');
    for (const r of ['FINE', 'COARSE']) require('./android-ui.cjs').sh('pm', 'grant', 'host.exp.exponent', `android.permission.ACCESS_${r}_LOCATION`);
    require('./android-ui.cjs').adb('emu', 'geo', 'fix', '7.4', '51.5');
    await auf(); await plus('android', 'standortAnfragen');
    pruefe('6.6 Karte auf dem iPhone', !!(await da('ios', 'anfrage-annehmen', 60)), zeig('ios')); bild('ios', 'anfrage'); bild('android', 'anfrage');
    await tipp('android', 'anfrage-zuruecknehmen'); pruefe('6.8 Zurückgenommen, iPhone sieht es', !!(await da('ios', /Zurückgenommen/, 60)) && !find('ios', 'anfrage-annehmen'), zeig('ios'));
    await warte(1200); await plus('android', 'standortAnfragen'); await tipp('ios', 'anfrage-annehmen'); await warte(500); bild('ios', 'dauer'); await tipp('ios', /15 Minuten/); await warte(1500);
    const ja = find('ios', /^(Beim Verwenden der App erlauben|Allow While Using App|Einmal erlauben|Allow Once|Erlauben|Allow)$/); if (ja) m.G.ios.druck(ja);
    pruefe('6.7 Android: angenommen mit Dauer', !!(await da('android', /Angenommen, 15 Minuten/, 80)), zeig('android') + ' // ' + zeig('ios'));
    pruefe('6.7 iPhone teilt', !!(await da('ios', /Du teilst deinen Live-Standort/, 40)), zeig('ios')); pruefe('6.7 Android sieht den Ort', !!(await da('android', /51\.\d+, 7\.\d+/, 80)), zeig('android')); bild('ios', 'angenommen'); bild('android', 'angenommen');
    await tipp('ios', /Teilen beenden$/, (e) => e.h < 80); await plus('ios', 'standortAnfragen'); await tipp('android', 'anfrage-annehmen'); await warte(500); bild('android', 'dauer'); await tipp('android', /^1 Stunde$/);
    pruefe('6.7 Umgekehrt: Android nimmt an', !!(await da('ios', /Angenommen, 1 Stunde/, 80)), zeig('ios') + ' // ' + zeig('android'));
    pruefe('6.7 Android teilt', !!(await da('android', /Du teilst deinen Live-Standort/, 40)), zeig('android')); bild('android', 'teilt');
  },
  async runde2() { // Laufende Freigabe, Anfrage scheitert; Absage gegen offenes Formular
    require('./ios-ui.cjs').xcrun('location', 'set', '51.5,7.4'); require('./android-ui.cjs').adb('emu', 'geo', 'fix', '7.4', '51.5');
    await auf();
    for (const [frager, teiler] of [['android', 'ios'], ['ios', 'android']]) {
      await plus(frager, 'standortAnfragen'); await tipp(teiler, 'anfrage-annehmen'); await warte(500); await tipp(teiler, /1 Stunde/); pruefe(`${teiler}: teilt`, !!(await da(teiler, /Du teilst deinen Live-Standort/, 60)), zeig(teiler));
      await warte(1200); await plus(frager, 'standortAnfragen'); await tipp(teiler, 'anfrage-annehmen'); await warte(500); await tipp(frager, 'anfrage-zuruecknehmen'); await warte(1500); await tipp(teiler, /15 Minuten/); await warte(6000);
      const n = () => sql(`select count(*) from intern.live_standorte where chat_id='${c}' and aktiv_bis > now()`); pruefe(`${teiler}: gescheitertes Annehmen lässt die Freigabe laufen`, !!find(teiler, /Du teilst deinen Live-Standort/) && n() === '1', n() + zeig(teiler)); bild(teiler, 'weiter');
      await plus(frager, 'standortAnfragen'); await tipp(teiler, 'anfrage-annehmen'); await warte(500); await tipp(teiler, /15 Minuten/); await da(frager, /Angenommen, 15 Minuten/, 60); await warte(3000); pruefe(`${teiler}: neue Freigabe löst die alte ab`, !!find(teiler, /Du teilst deinen Live-Standort/) && n() === '1', n()); bild(teiler, 'abgeloest');
      await tipp(teiler, /Teilen beenden$/); pruefe(`${teiler}: beendet`, await bis(() => n() === '0' && !find(teiler, /Teilen beenden|Wird beendet/)), n());
    }
  },
  async runde1() { // Befunde der Gegenprüfung: Uhrzeit mit Punkt, Annehmen, Ändern
    await auf(); await schreib('android', 'chat-eingabe', 'Kino 24.12. 18.30 Uhr'); await tipp('android', 'chat-senden'); const blase = await da('ios', /Kino 24/, 60); await warte(500);
    m.G.ios.druck({ x: blase.x, y: blase.oben + 18 }); await tipp('ios', 'stelle-ereignis'); await warte(800); bild('ios', 'punktzeit'); pruefe('iPhone: 24.12. 18.30 Uhr', /24\.12\.2027|24\.12\.2026/.test(zeig('ios')) && /18:30/.test(zeig('ios')), zeig('ios'));
    require('./android-ui.cjs').sh('input', 'keyevent', '4'); await warte(800); await tipp('android', /^24\.12\. 18\.30 Uhr$/); await tipp('android', 'stelle-ereignis'); await warte(800); bild('android', 'punktzeit'); pruefe('Android: 24.12. 18.30 Uhr', /24\.12\./.test(zeig('android')) && /18:30/.test(zeig('android')), zeig('android'));
  },
  async stellen() {
    await auf(); await schreib('android', 'chat-eingabe', 'Kino 24.07.2027 um 18:30 Uhr 0151 23456789'); await tipp('android', 'chat-senden');
    const blase = await da('ios', /Kino 24/, 60); pruefe('6.9 Nachricht da', !!blase, zeig('ios')); await warte(500); bild('ios', 'stellen'); bild('android', 'stellen');
    // iPhone: die beiden Stellen liegen in einem Textfeld; oben der Termin, in Zeile 2 der Rest der Nummer.
    const links = blase.x - 145, zeile1 = blase.oben + 18, zeile2 = blase.oben + 38; const tel = { x: links + 45, y: zeile2 }, ter = { x: blase.x, y: zeile1 };
    m.G.ios.druck(tel); pruefe('6.9 iPhone: Anrufen, Kontakt, Kopieren', !!(await da('ios', 'stelle-anrufen')) && !!find('ios', 'stelle-kontakt') && !!find('ios', 'stelle-kopieren'), zeig('ios')); await warte(500); bild('ios', 'stelle');
    await tipp('ios', 'stelle-kontakt'); pruefe('6.9 iPhone: Kontakt vorausgefüllt', !!(await da('ios', /0151 ?23456789/, 25, (e) => /TextField/.test(e.typ))), zeig('ios')); await warte(500); bild('ios', 'kontakt');
    await chatAuf('ios', c); m.G.ios.druck(ter); await tipp('ios', 'stelle-ereignis'); pruefe('6.10 iPhone: Ereignis vorausgefüllt', !!(await da('ios', /24\.07\.2027/, 25, (e) => /beginn-tag/.test(e.id))), zeig('ios')); await warte(500); bild('ios', 'vorausgefuellt');
    require('./android-ui.cjs').sh('input', 'keyevent', '4'); await warte(800);
    await tipp('android', /^0151 23456789$/); pruefe('6.9 Android: Anrufen, Kontakt, Kopieren', !!(await da('android', 'stelle-anrufen')) && !!find('android', 'stelle-kontakt') && !!find('android', 'stelle-kopieren')); await warte(500); bild('android', 'stelle');
    await tipp('android', 'stelle-kontakt'); await warte(900); bild('android', 'kontakt'); pruefe('6.9 Android: Kontakt vorausgefüllt', !!(await da('android', /0151 ?23456789/, 25, (e) => /EditText/.test(e.typ))), zeig('android'));
    await chatAuf('android', c); await tipp('android', /^0151 23456789$/); await tipp('android', 'stelle-anrufen'); await warte(2500); bild('android', 'waehlen'); pruefe('6.9 Android: Wähltastatur mit Nummer', /0151|151 ?2345/.test(zeig('android')) && !find('android', 'chat-anhang'), zeig('android'));
    await chatAuf('android', c); await tipp('android', /^24\.07\.2027 um 18:30 Uhr$/); await tipp('android', 'stelle-ereignis'); await warte(700); bild('android', 'vorausgefuellt'); pruefe('6.10 Android: Ereignis vorausgefüllt', /24\.07\.2027/.test(find('android', 'beginn-tag')?.t || zeig('android')), zeig('android'));
  },
};
