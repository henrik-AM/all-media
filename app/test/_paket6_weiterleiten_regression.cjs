const path = require('node:path');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const root = process.env.AM_PAKET6_QUELLE || path.resolve(__dirname, '../..');
require(path.join(root,'app/test/_offline_sperre.cjs'));
const {client,app,basis,A,B,Krypto}=require(path.join(root,'app/test/_paket6_hilfe.cjs'));
function bestand(){
 const db=basis();
 db.messages.push({id:'quelle',text:'Weiterleitung',sender_id:B,krypto:0});
 db.chats.push({id:'zweites',is_group:false,bereich:'messenger'});
 db.chat_members.push({chat_id:'zweites',user_id:A},{chat_id:'zweites',user_id:B});
 return db;
}
test('Später nicht lesbares Ziel: kein vorheriger Nachrichten-/Kuvertschreibvorgang',async()=>{
 const db=bestand();
 await assert.rejects(app().aktionen().nachrichtWeiterleiten(client(db),A,'quelle',['zwei','unbekannt']));
 assert.equal(db.messages.length,1);
 assert.equal(db.message_keys.length,0);
});
test('Späterer Zweierchat mit drittem Mitglied: kein Teilversand',async()=>{
 const db=bestand();db.chat_members.push({chat_id:'zweites',user_id:'dritter'});
 await assert.rejects(app().aktionen().nachrichtWeiterleiten(client(db),A,'quelle',['zwei','zweites']));
 assert.equal(db.messages.length,1);
 assert.equal(db.message_keys.length,0);
});
test('Zwei gültige Ziele: getrennte Chiffren, jedes Ziel mit passendem lesbarem Kuvert',async()=>{
 const db=bestand();
 assert.deepEqual(await app().aktionen().nachrichtWeiterleiten(client(db),A,'quelle',['zwei','zweites']),{gesendet:['zwei','zweites'],abgelehnt:[]});
 const neu=db.messages.filter(m=>m.id!=='quelle');
 assert.equal(neu.length,2);assert.notEqual(neu[0].chiffre,neu[1].chiffre);
 for(const n of neu){
  assert.equal(n.text,'');assert.equal(n.krypto,2);
  const kuvert=db.message_keys.find(k=>k.message_id===n.id&&k.schluessel_id==='b');
  assert.ok(kuvert);
  assert.equal(Krypto.entschluesseln({version:n.krypto,kontext:Krypto.kontextAusZeile(n),chiffre:n.chiffre,nonce:n.krypto_nonce,absender:n.absender_schluessel},kuvert,db.pb.geheim),'Weiterleitung');
 }
});

// OF Allein 20, Codex-Runde 2: Die Anfrage wird erst nach der Prüfung abgelehnt.
const ablehnend=(db,ziele)=>{
 const c=client(db);
 return new Proxy(c,{get(o,k){
  // Mit Kuverts geht alles in einem Aufruf (Schema 201).
  if(k==='rpc')return async(n,a)=>n==='nachricht_mit_kuverts'&&ziele.includes(a.p_nachricht.chat_id)?{data:null,error:Object.assign(new Error('Deine Anfrage wurde abgelehnt'),{code:'42501'})}:o.rpc(n,a);
  if(k!=='from')return typeof o[k]==='function'?o[k].bind(o):o[k];
  return (tabelle)=>{
   const t=o.from(tabelle);
   if(tabelle!=='messages')return t;
   return new Proxy(t,{get(q,n){
    if(n==='insert')return (z)=>ziele.includes(z.chat_id)
      ?{select:()=>({single:async()=>({data:null,error:Object.assign(new Error('Deine Anfrage wurde abgelehnt'),{code:'42501'})})})}:q.insert(z);
    return typeof q[n]==='function'?q[n].bind(q):q[n];
   }});
  };
 }});
};
test('Ein Ziel lehnt nach der Prüfung ab: Die übrigen bekommen die Nachricht, das Ergebnis nennt es',async()=>{
 const db=bestand();
 const e=await app().aktionen().nachrichtWeiterleiten(ablehnend(db,['zwei']),A,'quelle',['zwei','zweites']);
 assert.deepEqual(e,{gesendet:['zweites'],abgelehnt:[{chatId:'zwei',grund:'Deine Anfrage wurde abgelehnt'}]});
 assert.deepEqual(db.messages.filter(m=>m.id!=='quelle').map(m=>m.chat_id),['zweites']);
});
test('Nach einem Teilerfolg noch einmal: Wer sie hat, bekommt sie nicht doppelt',async()=>{
 const db=bestand(),Ak=app().aktionen();
 const sperre=['zweites'],c=ablehnend(db,sperre);
 const eins=await Ak.nachrichtWeiterleiten(c,A,'quelle',['zwei','zweites']);
 assert.deepEqual(eins.gesendet,['zwei']);
 sperre.length=0;
 const zwei=await Ak.nachrichtWeiterleiten(c,A,'quelle',['zwei','zweites']);
 assert.deepEqual(zwei,{gesendet:['zwei','zweites'],abgelehnt:[]});
 assert.deepEqual(db.messages.filter(m=>m.id!=='quelle').map(m=>m.chat_id),['zwei','zweites']);
 // Alles angekommen: Danach ist es ein neues, gewolltes Weiterleiten.
 await Ak.nachrichtWeiterleiten(c,A,'quelle',['zwei']);
 assert.equal(db.messages.filter(m=>m.chat_id==='zwei'&&m.id!=='quelle').length,2);
});
test('Gespeichert, aber die Antwort ging verloren: Die Wiederholung legt nichts doppelt an',async()=>{
 const db=bestand(),Ak=app().aktionen(),echt=client(db);let verloren=true;
 const c=new Proxy(echt,{get(o,k){
  if(k==='rpc')return async(n,a)=>{const r=await o.rpc(n,a);if(n==='nachricht_mit_kuverts'&&verloren){verloren=false;return {data:null,error:new Error('Netz weg')};}return r;};
  return typeof o[k]==='function'?o[k].bind(o):o[k];}});
 const eins=await Ak.nachrichtWeiterleiten(c,A,'quelle',['zwei']);assert.deepEqual(eins,{gesendet:[],abgelehnt:[{chatId:'zwei',grund:'Netz weg'}]});
 assert.deepEqual((await Ak.nachrichtWeiterleiten(c,A,'quelle',['zwei'])).gesendet,['zwei']);
 assert.equal(db.messages.filter(m=>m.id!=='quelle').length,1);
});
test('Alle Ziele lehnen ab: kein vorgetäuschter Erfolg, jedes mit seinem Grund',async()=>{
 const db=bestand();
 const e=await app().aktionen().nachrichtWeiterleiten(ablehnend(db,['zwei','zweites']),A,'quelle',['zwei','zweites']);
 assert.deepEqual(e,{gesendet:[],abgelehnt:['zwei','zweites'].map(chatId=>({chatId,grund:'Deine Anfrage wurde abgelehnt'}))});
 assert.equal(db.messages.length,1);
});
