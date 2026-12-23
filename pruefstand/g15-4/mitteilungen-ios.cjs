const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync, spawn } = require('node:child_process');
const u = require('./ios-ui.cjs');
const { loeschen } = require('./ios-tippen.cjs');
const { aufbauen, gruppeName, comName, pruefId, partnerId, pruefHandle, M, db, frage } = require('../../app/test/_mitteilungen_bestand.cjs');
let partnerName; // Anzeigename aus der Datenbank, lokal anders als live

const mitteilung = 'Mitteilungen stummschalten';
let anzahl = 0;
const ok = (text) => console.log(`OK ${++anzahl} · ${text}`);
let fixture;

async function punkt(name, filter = (e) => e.text === name && e.typ === 'Button', xrel = 0.9) {
  const { f } = await u.finde(name, filter);
  u.axe('touch', '-x', String(Math.round(f.x + f.width * xrel)), '-y', String(Math.round(f.y + f.height / 2)), '--down', '--up', '--delay', '0.12');
  await u.warte(500);
}

async function navigation(name) {
  const { f } = await u.finde(name, (e) => e.text.endsWith(', ' + name) && e.f.y > 770);
  u.axe('touch','-x',String(Math.round(f.x+f.width/2)),'-y',String(Math.round(f.y+7)),'--down','--up','--delay','0.12');
  await u.warte(500);
}

async function zuklappen() {
  await u.tipp('Zurück', (e) => e.text === 'Zurück' && e.typ === 'GenericElement');
}

async function abschnitt(name) {
  await navigation('Einstellungen');
  if (u.elemente().some((e) => e.text === 'Zurück zu allen Einstellungen')) {
    await u.tipp('Zurück zu allen Einstellungen');
  }
  for(const [x1,x2] of [[292,115],[355,55],[60,345],[58,360],[300,90]]) {
    if (u.elemente().some((e) => e.text === name && e.typ === 'Button' && e.f.y < 160)) break;
    u.scroll(x1,142,x2,142);
    await u.warte(500);
  }
  for(let versuch=0;versuch<4;versuch++){
    const { f } = await u.finde(name, (e) => e.text === name && e.typ === 'Button' && e.f.y < 160);
    u.axe('touch','-x',String(Math.round(f.x+f.width/2)),'-y','142','--down','--up','--delay','0.12');
    await u.warte(1000);
    if(u.elemente().some(e=>e.text===name+', alle anzeigen')) break;
  }
  await u.tipp(name + ', alle anzeigen');
}

async function oeffneFerneZeile(name) {
  for (let i=0;i<8;i++) {
    const passend = u.elemente().find((e)=>e.typ==='Button'&&(e.text===name||e.text.startsWith(name+', '))&&e.f.y<730);
    if(passend) return punkt(name,(e)=>e.text===passend.text&&e.typ==='Button');
    u.scroll(200,620,200,260);
    await u.warte(500);
  }
  throw Error(`${name} nicht gefunden\n${u.liste()}`);
}

async function wahl(name, wert) {
  await punkt(name, (e) => e.typ === 'Button' && e.text.startsWith(name + ', '));
  const { f } = await u.finde(wert, (e) => e.text === wert || e.text.startsWith(wert + ', ') || e.text.startsWith(wert + ' | '));
  u.axe('touch', '-x', String(Math.round(f.x + f.width / 2)), '-y', String(Math.round(f.y + 13)),
    '--down', '--up', '--delay', '0.12');
  await u.finde(name + ', ' + wert, (e) => e.text === name + ', ' + wert);
}

async function stummListe() {
  for (let i=0;i<14;i++) {
    if (u.elemente().some((e) => e.text === 'Hinzufügen' && e.typ === 'Button' && e.f.y > 225)) return;
    if (u.elemente().some((e) => e.text === 'Stummliste anzeigen' && e.typ === 'Button' && e.f.y > 225 && e.f.y < 800)) {
      await u.tipp('Stummliste anzeigen');
    } else {
      u.scroll(200,340,200,730);
    }
    await u.warte(450);
  }
  throw Error('Stummliste anzeigen fehlt\n' + u.liste());
}

/** axe type verschluckt gelegentlich Zeichen: nachlesen, bis zu drei Versuche. */
async function suchtext(text) {
  for (let v = 0; v < 3; v++) {
    u.text(text); await u.warte(500);
    const feld = u.elemente().find((e) => e.typ === 'TextField');
    if (feld && feld.text.toLowerCase().split(' | ').includes(text.toLowerCase())) break;
    if (v === 2) throw Error('Suchtext nicht angekommen: ' + feld?.text);
    await loeschen(12);
  }
  await u.tipp('Suchbegriff bestätigen', (e) => /^(suchen|search|return|öffnen)$/i.test(e.text) && e.typ === 'Button' && e.f.y > 690);
}

async function stummSuche(text) {
  await u.tipp('Hinzufügen');
  if (!text) return;
  await u.tipp('Name suchen', (e) => e.typ === 'TextField' && e.text.startsWith('Name suchen'));
  await suchtext(text);
}

async function stummTaste(name, aktion) {
  const suchname = name + ' ' + aktion;
  for (let i=0;i<8;i++) {
    if (u.elemente().some((e) => e.text === suchname && e.typ === 'Button' && e.f.y < 800)) {
      return u.tipp(suchname, (e)=>e.text===suchname&&e.typ==='Button'&&e.f.y<800);
    }
    u.scroll(200,710,200,365);
    await u.warte(400);
  }
  throw new Error(suchname + ' fehlt\n' + u.liste());
}

async function tonAufnehmen(name, aktion, sekunden = 10) {
  const file = path.join(__dirname, 'ios', `ton-${name}.caf`);
  if(fs.existsSync(file)) fs.unlinkSync(file);
  const apps = u.xcrun('spawn', 'launchctl', 'list');
  const pid = apps.match(/^(\d+)\s+\d+\s+UIKitApplication:host\.exp\.Exponent/m)?.[1];
  assert.ok(pid, 'Expo-Prozess des Prüfgeräts läuft');
  const proc = spawn(process.env.SIMULATOR_TON, [pid, String(sekunden), file]);
  let protokoll = '';
  const laeuft = new Promise((ok,fehler) => {
    proc.stdout.on('data', (data) => {
      protokoll += data.toString();
      if(protokoll.includes('Aufnahme läuft')) ok();
    });
    proc.stderr.on('data', (data) => { protokoll += data.toString(); });
    proc.once('error',fehler);
    proc.once('exit', (code) => { if (!protokoll.includes('Aufnahme läuft')) fehler(Error('SimulatorTon: ' + protokoll + ' (Code ' + code + ')')); });
  });
  const beendet = new Promise((ok,fehler) => proc.once('exit',(code)=>code===0?ok():fehler(Error(protokoll))));
  await laeuft;
  await aktion();
  await beendet;
  if (protokoll.includes('0 Audioframes')) return -Infinity;
  const r = require('node:child_process').spawnSync('ffmpeg', ['-hide_banner','-i',file,'-af','volumedetect','-f','null','-'], { encoding:'utf8' });
  assert.equal(r.status,0);
  const laut = Number(r.stderr.match(/max_volume:\s+(-?[0-9.]+) dB/)?.[1]);
  assert.ok(Number.isFinite(laut));
  return laut;
}

async function main() {
  partnerName = (await frage(`select name from profiles where id='${partnerId}'`))[0].name;
  fixture = await aufbauen();
  const { A, B, testChat, gruppe, com, sprechen, communityChatAnlegen } = fixture;
  const communityChat = process.env.E16_LISTEN_ABNAHME === '5' || process.env.E16_SPUR || process.env.E16_TON_NACHLAUF ? await communityChatAnlegen() : null;
  const einstellungen = async () => Object.fromEntries((await db(A.c.from('user_settings').select('schluessel,wert').eq('user_id', A.me))).map((z) => [z.schluessel, z.wert]));
  const gespeichert = async (schluessel, wert) => {
    let gesehen;
    for(let i=0;i<12;i++){
      gesehen = (await einstellungen())[schluessel];
      if(gesehen===wert)return;
      await u.warte(300);
    }
    assert.equal(gesehen,wert);
  };
  const schreiben = async (chatId, text) => db(B.c.from('messages').insert({chat_id:chatId,sender_id:B.me,text}));
  const lesen = async () => ({ ptt: { gesperrt: (await frage(`select * from visibility_exceptions where user_id='${pruefId}' and bereich='ptt'`)).flatMap((z) => Object.values(z)) } });

  try { u.xcrun('terminate','host.exp.Exponent'); } catch {}
  await u.starten();
  if (u.elemente().some((e)=>e.text==='Zurück'&&e.f.y>400)) await zuklappen();
  if (process.env.E16_SPUR || process.env.E16_TON_NACHLAUF) {
    await navigation('Messenger');
    const ton1 = await tonAufnehmen('spur-messenger',async () => {
      await schreiben(testChat,'E16-7 Aufnahme Messenger');
      await u.finde('Testtext', (e)=>e.text.includes('E16-7 Aufnahme Messenger'),26);
    },8);
    console.log(`Erste Aufnahme ${ton1} dBFS`);
    await navigation('Communitys');
    await u.tipp('Profil',(e)=>e.text==='Profil'&&e.f.y<180);
    const ton2 = await tonAufnehmen('spur-community',async () => {
      await schreiben(communityChat,'Hallo '+pruefHandle+' E16-7 Aufnahme Community');
      const n = await db(A.c.from('notifications').select('id').eq('user_id',A.me)
        .eq('actor_id',B.me).eq('art','mention').eq('target_id',communityChat).single());
      assert.ok(n.id);
    },21);
    console.log(`Zweite Aufnahme ${ton2} dBFS`);
    if (process.env.E16_SPUR) return;
    assert.ok(ton1 > -35 && ton2 > -35);
    ok('Echte Messenger-Nachricht des Partnerkontos erzeugt den Hinweiston.');
    const file = path.join(__dirname,'ios','ton-spur-community.caf');
    const tonfolge = require('node:child_process').spawnSync('ffmpeg', ['-hide_banner','-i',file,'-af',
      'silencedetect=noise=-40dB:d=0.25','-f','null','-'], { encoding:'utf8' });
    assert.equal(tonfolge.status,0);
    const dauer = Number(require('node:child_process').execFileSync('ffprobe', ['-v','error','-show_entries','format=duration',
      '-of','default=noprint_wrappers=1:nokey=1',file], { encoding:'utf8' }).trim());
    assert.equal([...tonfolge.stderr.matchAll(/silence_end: ([0-9.]+)/g)].filter((m)=>Number(m[1])<dauer - 0.02).length,1);
    await u.tipp('Glocke',(e)=>e.text.startsWith('Mitteilungen')&&e.f.y<350);
    await u.finde('Erwähnung',(e)=>e.text.toLowerCase().includes('in einem chat erwähnt'));
    u.bild('06-chat-erwaehnung');
    await zuklappen();
    ok('Eine Community-Chat-Erwähnung in der Glocke, genau ein aufgenommener Hinweis.');
  }
  if (!process.env.E16_LISTEN_ABNAHME || process.env.E16_LISTEN_ABNAHME === '5') {
  await abschnitt('Messenger');
  await u.tipp('Was bedeutet Vorschau anzeigen?');
  await u.finde('Vorschau-Info', (e)=>e.text.startsWith('Zeigt den Inhalt in der Chatliste'));
  u.bild('01-info-vorschau');
  await zuklappen();
  await wahl('Vorschau anzeigen','Aus');
  await gespeichert('vorschau:messenger','Aus');
  await wahl('Nachrichten-Töne','Aus');
  await wahl('Vibration','Aus');
  await gespeichert('vibration:messenger','Aus');
  await gespeichert('toene:messenger','Aus');
  ok('Vorschau-Info und drei getrennte Messenger-Optionen gespeichert.');

  await navigation('Messenger');
  const stille = await tonAufnehmen('aus', async () => {
    await schreiben(testChat,'E16-7 native Vorschau versteckt');
    await u.finde('Neue Nachricht', (e)=>e.text.includes(partnerName)&&e.text.includes('Neue Nachricht'),24);
  });
  assert.ok(stille < -45, 'Ausgeschaltet: kein Hinweiston');
  u.bild('02-messenger-vorschau-aus');
  ok('Ausgeschaltete Vorschau verbirgt Testtext; bei Eingang blieb Simulator stumm.');

  await abschnitt('Messenger');
  await wahl('Vorschau anzeigen','An');
  await wahl('Nachrichten-Töne','An');
  await wahl('Vibration','Wie global');
  await gespeichert('vibration:messenger','Wie global');
  await navigation('Messenger');
  const laut = await tonAufnehmen('an', async () => {
    await schreiben(testChat,'E16-7 native Vorschau sichtbar');
    await u.finde('Testtext', (e)=>e.text.includes('E16-7 native Vorschau sichtbar'),24);
  });
  assert.ok(laut > -35, 'Aufnahme muss tatsächlichen Ton enthalten: ' + laut + ' dBFS');
  console.log(`Pegel Simulator: aus ${stille} dBFS, an ${laut} dBFS`);
  ok('Zwei-Konten-Gegenprobe: echte Nachricht zeigt Inhalt und erzeugt aufgezeichneten App-Ton.');

  if (communityChat) {
    await abschnitt('Communitys');
    await wahl('Nachrichten-Töne','An');
    await gespeichert('toene:communities','An');
    await navigation('Communitys');
    await u.tipp('Profil',(e)=>e.text==='Profil'&&e.f.y<180);
    const lautErwaehnung = await tonAufnehmen('erwaehnung',async () => {
      await schreiben(communityChat,'Hallo ' + pruefHandle + ' E16-7 native Erwähnung');
      const mention = await db(A.c.from('notifications').select('id').eq('user_id',A.me).eq('actor_id',B.me)
        .eq('art','mention').eq('target_id',communityChat).single());
      assert.ok(mention.id);
    },19);
    console.log(`Pegel Chat-Erwähnung: ${lautErwaehnung} dBFS`);
    assert.ok(lautErwaehnung > -35);
    const file = path.join(__dirname,'ios','ton-erwaehnung.caf');
    const tonfolge = require('node:child_process').spawnSync('ffmpeg', ['-hide_banner','-i',file,'-af',
      'silencedetect=noise=-40dB:d=0.25','-f','null','-'], { encoding:'utf8' });
    assert.equal(tonfolge.status,0);
    const dauer = Number(require('node:child_process').execFileSync('ffprobe', ['-v','error','-show_entries','format=duration',
      '-of','default=noprint_wrappers=1:nokey=1',file], { encoding:'utf8' }).trim());
    const signale = [...tonfolge.stderr.matchAll(/silence_end: ([0-9.]+)/g)].filter((m)=>Number(m[1])<dauer - 0.02).length;
    assert.equal(signale,1);
    await u.tipp('Glocke',(e)=>e.text.startsWith('Mitteilungen')&&e.f.y<350);
    await u.finde('Erwähnung',(e)=>e.text.toLowerCase().includes('in einem chat erwähnt'));
    u.bild('06-chat-erwaehnung');
    await zuklappen();
    ok('Echte Community-Chat-Erwähnung bleibt in der Glocke und erzeugt genau einen aufgenommenen Ton.');
  }

  }

  if (!['2','3','4','5'].includes(process.env.E16_LISTEN_ABNAHME)) {
  await abschnitt('Messenger');
  await u.tipp(mitteilung);
  await stummSuche();
  await stummTaste(gruppeName,'stummschalten');
  await gespeichert(M.stummSchluessel('messenger','g',gruppe),'an');
  await stummListe();
  await u.finde(gruppeName+' entstummen');
  u.bild('03-messenger-gruppe-stumm');
  await u.tipp(gruppeName+' entstummen');
  await gespeichert(M.stummSchluessel('messenger','g',gruppe),'aus');
  await zuklappen();
  ok('Prüfgruppe in der nativen Messenger-Liste stumm- und entstummgeschaltet.');

  }
  if (!['3','4','5'].includes(process.env.E16_LISTEN_ABNAHME)) {
  await abschnitt('Videos');
  await wahl('Vorschau anzeigen','Aus');
  await gespeichert('vorschau:videos','Aus');
  await u.tipp(mitteilung);
  await stummSuche('test');
  await u.tipp(partnerName+' stummschalten');
  await gespeichert(M.stummSchluessel('videos','p',B.me),'an');
  await stummListe();
  await u.tipp(partnerName+' entstummen');
  await gespeichert(M.stummSchluessel('videos','p',B.me),'aus');
  await zuklappen();
  ok('Video-Vorschau separat gespeichert; native Video-Stummliste verwaltet das Prüfprofil.');

  await abschnitt('Communitys');
  await wahl('Vorschau anzeigen','Aus');
  await gespeichert('vorschau:communities','Aus');
  await u.tipp(mitteilung);
  await stummSuche('comm');
  await u.tipp(comName+' stummschalten');
  await gespeichert(M.stummSchluessel('communities','c',com),'an');
  assert.equal((await sprechen(1)).length,0);
  await stummListe();
  await u.tipp(comName+' entstummen');
  await gespeichert(M.stummSchluessel('communities','c',com),'aus');
  await zuklappen();
  ok('Community-Vorschau und Stummliste separat gespeichert. Kein PTT aus stummer Community.');

  } else {
    await abschnitt('Communitys');
    await wahl('Vorschau anzeigen','Aus');
  }

  if (process.env.E16_LISTEN_ABNAHME !== '4') {
  await oeffneFerneZeile('Stummgeschaltete Communitys');
  await stummSuche('comm');
  await u.tipp(comName+' stummschalten');
  await stummListe();
  await u.finde(comName+' entstummen');
  assert.equal((await sprechen(2)).length,0);
  await u.tipp(comName+' entstummen');
  await zuklappen();
  await oeffneFerneZeile('Stummgeschaltete Profile');
  await stummSuche('test');
  await u.tipp(partnerName+' stummschalten');
  await stummListe();
  await u.finde(partnerName+' entstummen');
  assert.equal((await sprechen(3)).length,0);
  await u.tipp(partnerName+' entstummen');
  await zuklappen();
  ok('Native Listen für stumme Communitys und Profile arbeiten gleich und unterdrücken PTT.');

  }

  await oeffneFerneZeile('Push-to-Talk-Benachrichtigungen');
  await u.finde('Empfängerinfo',(e)=>e.text.startsWith('Wähle, wessen Push-to-Talk-Mitteilungen'));
  await u.tipp('Alle bis auf …',(e)=>e.text.startsWith('Alle bis auf …'));
  await u.tipp('Person suchen', (e)=>e.typ==='TextField'&&e.text.startsWith('Person suchen'));
  await suchtext('test');
  for (let i=0;i<5;i++){
    if (u.elemente().some((e)=>e.text.includes(', '+partnerName+', ')&&e.f.y<820)) break;
    u.scroll(200,720,200,470);
    await u.warte(400);
  }
  await u.tipp(partnerName,(e)=>e.text.includes(', '+partnerName+', '));
  for(let i=0;i<10;i++){
    const stand = await lesen();
    if(stand?.ptt?.gesperrt?.includes(B.me)) break;
    await u.warte(350);
  }
  assert.equal((await sprechen(4)).length,0);
  u.bild('04-ptt-ausnahme');
  await u.tipp('Alle',(e)=> e.text==='Alle' || e.text.startsWith('Alle, Mitteilungen von allen') || e.text.startsWith('Alle | ') || e.text.startsWith('Alle. Mitteilungen'));
  await u.warte(1200);
  assert.equal((await sprechen(5)).length,1);
  ok('Native PTT-Ausnahme verhindert und Alle erlaubt die Zustellung zwischen den Prüfkonten.');

  await u.xcrun('terminate','host.exp.Exponent');
  assert.equal((await sprechen(6)).length,1);
  await u.starten();
  await u.finde('Messenger',(e)=>e.text.endsWith(', Messenger'));
  await navigation('Communitys');
  await u.tipp('Profil',(e)=>e.text==='Profil'&&e.f.y<180);
  await u.tipp('Glocke',(e)=>e.text.startsWith('Mitteilungen')&&e.f.y<350);
  await u.finde('Mitteilung nach Neustart',(e)=>e.text.includes('Neue Mitteilung'));
  u.bild('05-ptt-nach-neustart');
  await zuklappen();
  await abschnitt('Communitys');
  await u.finde('Vorschau wiederhergestellt',(e)=>e.text==='Vorschau anzeigen, Aus');
  ok('Bei beendeter iOS-App Zustellung serverseitig verfügbar. Auswahl bleibt nach Start erhalten.');
  console.log(`${anzahl}/${process.env.E16_TON_NACHLAUF ? 5 : process.env.E16_LISTEN_ABNAHME === '5' ? 7 : process.env.E16_LISTEN_ABNAHME === '4' ? 2 : process.env.E16_LISTEN_ABNAHME === '3' ? 3 : process.env.E16_LISTEN_ABNAHME === '2' ? 5 : process.env.E16_LISTEN_ABNAHME ? 6 : 9} Simulator-Prüfungen`);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
}).finally(async () => {
  await fixture?.ende();
});
