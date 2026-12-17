/** Tatsächliche App-Funktionskörper: Profil → gezieltes Nachladen → Feed; kein Renderer/Netz. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
let n=0;async function test(name,f){await f();console.log(`OK ${++n} ${name}`);}
function wert(datei,name,env,hook=false){const ast=ts.createSourceFile(datei,fs.readFileSync(path.join(__dirname,'..',datei),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let init;function finden(x){if(ts.isVariableDeclaration(x)&&x.name.getText(ast)===name)init=x.initializer;ts.forEachChild(x,finden);}finden(ast);const quelle=(hook?init.arguments[0]:init).getText(ast);const js=ts.transpileModule('module.exports='+quelle,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;const context={module:{exports:{}},console,aktuelleAnmeldung:{current:'A'},eigenId:'A',ladeVorgang:{current:null},...env};vm.runInNewContext(js,context);return context.module.exports;}
(async()=>{
 const id='ab260026-0000-4000-8000-000000000001';
 await test('Profil wartet auf geladenen Beitrag vor Navigation',async()=>{const events=[];let ende;const fn=wert('App.tsx','kachelOeffnen',{daten:{beitragNachladen:()=>new Promise(r=>ende=r)},setNotice:t=>events.push(t),eintragOeffnen:(a,i)=>events.push([a,i])});const p=fn({id,kind:'image',art:'post'});assert.equal(events.length,0);ende('post');await p;assert.equal(JSON.stringify(events),JSON.stringify([['beitrag',id]]));});
 for(const art of ['reel','clip'])await test(`Gespeichertes Format ${art} führt trotz abweichender Zielart zum richtigen Spieler`,async()=>{let ziel;const fn=wert('App.tsx','kachelOeffnen',{daten:{beitragNachladen:async()=>art},setNotice(){throw Error('Fehler');},eintragOeffnen:a=>ziel=a});await fn({id,kind:'post',art:'post'});assert.equal(ziel,art);});
 await test('Unsichtbarer/gelöschter Beitrag öffnet kein leeres Ziel',async()=>{let meldung;const fn=wert('App.tsx','kachelOeffnen',{daten:{beitragNachladen:async()=>null},setNotice:t=>meldung=t,eintragOeffnen(){throw Error('Darf nicht öffnen');}});await fn({id});assert.match(meldung,/nicht verfügbar/);});
 await test('Nachladefehler steht sichtbar im Hinweis',async()=>{let meldung;const fn=wert('App.tsx','kachelOeffnen',{daten:{beitragNachladen:async()=>{throw Error('Netz');}},setNotice:t=>meldung=t,eintragOeffnen(){throw Error('Darf nicht öffnen');}});await fn({id});assert.match(meldung,/nicht geladen/);});
 for(const wechsel of [false,true])await test(`Nachladeantwort ${wechsel?'nach Kontowechsel verworfen':'einmal in richtigen Feed übernommen'}`,async()=>{let ende,geladen=0;const ref={current:'A'};let daten={ichId:'A',posts:[{id:'alt'}],videos:[],clips:[]};const fn=wert('contexts/DatenContext.tsx','beitragNachladen',{daten,ichId:'A',kontoRef:ref,supabase:{auth:{getSession:async()=>({data:{session:{access_token:ref.current}}})}},ladeBeitraege:async(_c,_u,filter)=>{geladen++;assert.equal(filter,id);return new Promise(r=>ende=r);},setDaten:f=>daten=f(daten)},true);const p=fn(id);await new Promise(setImmediate);if(wechsel)ref.current='B';ende({posts:[{id}],videos:[],clips:[]});assert.equal(await p,wechsel?null:'post');assert.equal(geladen,1);assert.equal(daten.posts.length,wechsel?1:2);});
 for (const vorhanden of [false,true]) await test(vorhanden
 ? 'Mitteilung beim Kontostart behält einen regulären Beitrag im Feed'
 : 'Mitteilung während der Initialisierung wartet auf die eigenen Daten',async()=>{
   let bereit,abrufe=0;
   let daten={ichId:'Alt',posts:[{id}],videos:[],clips:[]};
   const antwort=new Promise(r=>bereit=r);
   const fn=wert('contexts/DatenContext.tsx','beitragNachladen',{
     daten,ichId:'A',kontoRef:{current:'A'},ladeVorgang:{current:{konto:'A',antwort}},
     supabase:{auth:{getSession:async()=>({data:{session:{access_token:'tokenA'}}})}},
     ladeBeitraege:async()=>{abrufe++;return {posts:[],videos:[],clips:[{id}]};},
     setDaten:f=>daten=f(daten),
   },true);
   const p=fn(id);
   await new Promise(setImmediate);
   assert.equal(abrufe,0);
   daten={ichId:'A',posts:[],videos:[],clips:vorhanden?[{id}]:[]};
   bereit(daten);
   assert.equal(await p,'clip');
   assert.equal(abrufe,1);
   assert.equal(daten.clips[0].id,id);
   assert.equal(Boolean(daten.clips[0].nurEinzeln),!vorhanden);
 });
 await test('Mitteilung wartet auch auf eine zweite laufende Startladung',async()=>{
   let ersteBereit,zweiteBereit,abrufe=0;
   let daten={ichId:'Alt',posts:[],videos:[],clips:[]};
   const erste=new Promise(r=>ersteBereit=r);
   const zweite=new Promise(r=>zweiteBereit=r);
   const ladeVorgang={current:{konto:'A',antwort:erste}};
   const fn=wert('contexts/DatenContext.tsx','beitragNachladen',{
     daten,ichId:'A',kontoRef:{current:'A'},ladeVorgang,
     supabase:{auth:{getSession:async()=>({data:{session:{access_token:'tokenA'}}})}},
     ladeBeitraege:async()=>{abrufe++;return {posts:[],videos:[],clips:[{id}]};},
     setDaten:f=>daten=f(daten),
   },true);
   const p=fn(id);
   ladeVorgang.current={konto:'A',antwort:zweite};
   ersteBereit(daten);
   await new Promise(setImmediate);
   assert.equal(abrufe,0);
   daten={ichId:'A',posts:[],videos:[],clips:[]};
   ladeVorgang.current=null;
   zweiteBereit(daten);
   assert.equal(await p,'clip');
   assert.equal(abrufe,1);
   assert.equal(daten.clips[0].id,id);
 });
 await test('Fehlgeschlagener Kontostart öffnet keinen leeren Beitrag',async()=>{
   const fn=wert('contexts/DatenContext.tsx','beitragNachladen',{
     daten:{ichId:'Alt',posts:[],videos:[],clips:[]},ichId:'A',
     kontoRef:{current:'A'},ladeVorgang:{current:null},supabase:{},
   },true);
   assert.equal(await fn(id),null);
 });
 await test('Einzelnachladen filtert ID vor DB-Abruf und begrenzt auf eine Zeile',async()=>{const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/daten.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;const ex={};vm.runInNewContext(code,{exports:ex,module:{exports:ex},require:name=>name.includes('gemeinsam/')?require(name):name==='./medien'?{signiereMedien:async(_c,d)=>d}:{},console});const schritte=[];const q={select(){return this;},or(){return this;},order(){return this;},limit(n){schritte.push(['limit',n]);return this;},eq(k,v){schritte.push([k,v]);return this;},then(ok,bad){schritte.push(['abruf']);return Promise.resolve({data:[]}).then(ok,bad);}};const r=await ex.ladeBeitraege({from:()=>q},'A',id);assert.equal(r.posts.length,0);assert.equal(JSON.stringify(schritte),JSON.stringify([['limit',1],['id',id],['abruf']]));});
 console.log(`${n}/${n} Prüfungen bestanden`);
})().catch(e=>{console.error(e);process.exitCode=1;});
