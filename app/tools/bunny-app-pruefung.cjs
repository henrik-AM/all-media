const { pruefAnmelden } = require('../test/_anmelden'); // captcha-feste Anmeldung (C8)
// Begleitprobe zur echten Simulatorbedienung. Kein Reset.
// leer-loeschen entfernt ausschließlich medienlose Bunny-App-Prüfbeiträge.
// Tokens und signierte URLs bleiben ausschließlich im Arbeitsspeicher.
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { createClient } = require('@supabase/supabase-js');
require('../test/_ki_belegung').pruefeBelegung('testbestand');
const env = fs.readFileSync(path.join(__dirname, '../.env.local'), 'utf8');
const wert = n => (env.match(new RegExp('^' + n + '=(.*)$', 'm')) || [])[1]?.trim();
const client = createClient(wert('EXPO_PUBLIC_SUPABASE_URL'), wert('EXPO_PUBLIC_SUPABASE_ANON_KEY'), {auth:{persistSession:false,autoRefreshToken:false}});
const basis = process.env.AM_WEBSITE || require('../../gemeinsam/erstellen').WEBSITE;
const belege = new Map();
let ich, token, anfang;
const protokoll = z => {
  const zeile = JSON.stringify({zeit:new Date().toISOString(),...z});
  fs.appendFileSync(path.join(__dirname, '../../pruefbelege/bunny-app/api.jsonl'), zeile+'\n');
  console.log(zeile);
};
async function bestand() {
  const {data,error} = await client.from('posts').select('id,kind,description,media_url,thumbnail_url').eq('user_id',ich).order('created_at',{ascending:false});
  if(error) throw error;
  return data;
}
async function befehl(s) {
  if(s==='leer-loeschen'||s==='wiederholung-aufraeumen') {
    const leere = (await bestand()).filter(p=>p.description.startsWith('Bunny-App 28.10.2026')&&(s==='wiederholung-aufraeumen'||!p.media_url));
    for(const p of leere) {
      const r=await fetch(basis+`/api/eigene/${p.id}/loeschen`,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
      if(!r.ok) throw new Error('Leeren Prüfbeitrag löschen fehlgeschlagen: '+r.status);
    }
    anfang=(await bestand()).length;
    protokoll({bereinigteLeere:leere.length,anfang});
  }
  const alle = await bestand();
  const eigene = alle.filter(p=>p.description.startsWith('Bunny-App 28.10.2026'));
  protokoll({befehl:s,eigeneBeitraege:alle.length,pruefbeitraege:eigene.map(p=>({id:p.id,art:p.kind,text:p.description})),anfang});
  if(s==='vorher') for(const p of eigene) {
    const pfad = p.media_url?.split('/object/public/media/')[1];
    if(!pfad) throw new Error('Kein beständiger Medienpfad');
    const r = await fetch(basis+'/api/medien/unterschreiben',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({pfade:[pfad]})});
    const z = await r.json();
    const url = z.dateien?.[0]?.url;
    if(!r.ok||!url) throw new Error('Signatur fehlgeschlagen: '+r.status);
    const u = new URL(url);
    const erwartet = new URL(/^https?:\/\//.test(process.env.BUNNY_PULL_HOST||'') ? process.env.BUNNY_PULL_HOST : 'https://'+(process.env.BUNNY_PULL_HOST||'medien.all-media.app')).hostname;
    if(u.hostname!==erwartet) throw new Error('Falscher CDN-Host: '+u.hostname+' statt '+erwartet);
    const antwort = await fetch(url,{headers:{Range:'bytes=0-1023'}});
    await antwort.arrayBuffer();
    belege.set(p.id,{url,pfad});
    protokoll({id:p.id,host:u.hostname,pfad,status:antwort.status,typ:antwort.headers.get('content-type'),range:antwort.headers.get('content-range')});
  }
  if(s==='nachher') {
    if(belege.size!==2) throw new Error('Genau zwei vorherige Medienbelege erforderlich');
    for(const [id,b] of belege) {
      const r = await fetch(b.url,{headers:{Range:'bytes=0-31'}}); await r.arrayBuffer();
      protokoll({id,pfad:b.pfad,nochInDatenbank:alle.some(p=>p.id===id),statusNachLoeschen:r.status});
      if(r.status!==404 || alle.some(p=>p.id===id)) throw new Error('Löschung nicht vollständig');
    }
    if(eigene.length!==0 || alle.length!==anfang) throw new Error('Bestandszählung weicht ab');
    protokoll({abschluss:'2/2 Beiträge gelöscht, 2/2 vorherige URLs 404, Ausgangsbestand wiederhergestellt'});
  }
}
(async()=>{
  const {data,error}=await pruefAnmelden(client, {email:'test@all-media.app',password:wert('AM_TESTKONTO_PASS')});
  if(error) throw error;
  ich=data.user.id;token=data.session.access_token;anfang=(await bestand()).length;
  protokoll({bereit:true,anfang,konto:'test@all-media.app'});
  if(process.argv.includes('--loeschen')) {
    const pruefbeitraege=(await bestand()).filter(p=>p.description.startsWith('Bunny-App 28.10.2026'));
    if(pruefbeitraege.length!==2 || pruefbeitraege.some(p=>!p.media_url)) throw new Error('Genau zwei vollständige eigene Prüfbeiträge erforderlich');
    for(const p of pruefbeitraege) {
      const r=await fetch(basis+`/api/eigene/${p.id}/loeschen`,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
      const antwort=await r.json();
      protokoll({geloescht:p.id,status:r.status,erfolg:antwort.ok===true});
      if(!r.ok||!antwort.ok) throw new Error('Prüfbeitrag löschen fehlgeschlagen');
    }
    return;
  }
  for await(const s of readline.createInterface({input:process.stdin})) {
    if(s==='ende') break;
    try {await befehl(s.trim());} catch(e) {protokoll({fehler:e.message});}
  }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
