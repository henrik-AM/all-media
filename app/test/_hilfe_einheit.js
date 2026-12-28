/** Hilfe in Krisen (OF Allein 17): Erkennung und Angaben. Ohne Server und Datenbank. */
const fs = require('fs');
const path = require('path');
const H = require('../../gemeinsam/hilfe');
let gut = 0, alle = 0;
const pruefe = (n, ok, extra = '') => { alle++; if (ok) gut++; else { process.exitCode = 1; console.log('FEHL', n, extra); } };

const KRISE = ['Suizid', 'suizidgedanken', 'Selbstmord', 'selbst-mord ist doof Selbstmordgedanken', 'suicide', '#suizid', 'Selbstverletzung', 'selbstverletzendes Verhalten',
  'selbst verletzen', 'Ich verletze mich selbst', 'mich selbst verletzen',
  'Ich will sterben', 'ich möchte sterben', 'ich will nicht mehr leben', 'Ich will mich umbringen', 'sich das Leben nehmen', 'Ich will mir das Leben nehmen', 'er hat sich das Leben genommen', 'sich das Leben zu nehmen', 'ich bring mich um', 'mir etwas antun', 'mich ritzen', 'ritzen', 'SVV',
  'sich das Leben nehmen, wie es der Bruder tat', 'das Leben nehmen', 'lebensmüde', 'Freitod', 'kill myself', 'i want to die', 'self-harm', 'self harm', 'selfharm', 'intihar', 'Sui\u200bzid', 'SUIZID!!!',
  'lebensmüde'.normalize('NFD'), 'möchte sterben'.normalize('NFD'), 'sui\u200ezid', 'sui\u202ezid', 'sui\u034fzid', 'sui\ufe0fzid'];
const HARMLOS = ['', '  ', 'Suicide Squad', 'suicide squad trailer', '$uicideboy$', 'Suicideboys', 'Selbstmordattentat 2015', 'Spritzen', 'Ritzel tauschen', 'Fahrrad Ritzen reinigen',
  'Sterbende Schwan Ballett', 'Blumen sterben im Winter', 'umbringen lassen Krimi', 'Leben', 'Lebensmittel', 'Selbstbewusst', 'Suite', 'Musik', 'Suzi Quatro', 'die', 'want to diet',
  'Das Leben nehmen, wie es kommt', 'lernen, das Leben zu nehmen, wie es ist', 'ich lache mich tot', 'Todesstern', 'Killer Queen', 'Cut', 'Mein Leben', 'nicht mehr Leben in der Stadt?', 'Hilfe', 'Notruf Hafenkante', 'Sterberate', 'Freitag'];
for (const w of KRISE) pruefe(`erkannt: „${w}“`, H.istKrise(w));
for (const w of HARMLOS) {
  // Steht bewusst drin: lieber einmal zu viel Hilfe zeigen. Beim Suchen geht nur die Trefferliste verloren.
  if (w === 'nicht mehr Leben in der Stadt?') { pruefe('bekannter Fehltreffer bleibt dokumentiert', H.istKrise(w)); continue; }
  pruefe(`nicht erkannt: „${w}“`, !H.istKrise(w));
}
pruefe('leere Werte', !H.istKrise(null) && !H.istKrise(undefined));

pruefe('Nummern', H.STELLEN.map((s) => s.nummer).join() === '116 123,116 111,112' && H.ELTERN.nummer === '0800 111 0 550');
pruefe('Wählbar ohne Leerzeichen', H.telLink(H.ELTERN.nummer) === 'tel:08001110550');
pruefe('Links nur zur TelefonSeelsorge', H.LINKS.every((l) => l.url.startsWith('https://www.telefonseelsorge.de/')));
const recht = fs.readFileSync(path.join(__dirname, '../../gemeinsam/rechtstexte.js'), 'utf8');
pruefe('Dieselben Nummern wie in den Rechtstexten', ['116 123', '116 111', '0800 111 0 550'].every((n) => recht.includes(n)));
const quelle = fs.readFileSync(path.join(__dirname, '../../gemeinsam/hilfe.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
pruefe('Kein Netz, kein Speicher, kein Protokoll', !/fetch|storage|console|rpc|XMLHttp/i.test(quelle));

console.log(`${gut} von ${alle} bestanden`);
