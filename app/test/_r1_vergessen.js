// R1 Befund 7: PIN vergessen bei aktivem Zwei-Faktor — Website (Spendenweg) und App-Code (aktionen.ts).
process.loadEnvFile(require('path').join(__dirname,'..','.env.local'));
const crypto=require('crypto');const K=require('./_kontenpool').konten();const {PRUEFKONTO_PASS}=require('./_testpasswoerter');
const {seiteAnmelden,tokenHolen}=require('./_anmelden');const {createClient}=require('@supabase/supabase-js');const {chromium}=require('playwright-core');
function b32(g){const A='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let b='';for(const z of g.replace(/=+$/,''))b+=A.indexOf(z).toString(2).padStart(5,'0');const o=[];for(let i=0;i+8<=b.length;i+=8)o.push(parseInt(b.slice(i,i+8),2));return Buffer.from(o);}
function totp(g,d=0){const p=Buffer.alloc(8);p.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)+d));const h=crypto.createHmac('sha1',b32(g)).update(p).digest();const o=h[19]&15;return String((((h[o]&127)<<24)|(h[o+1]<<16)|(h[o+2]<<8)|h[o+3])%1e6).padStart(6,'0');}
let ok=0,n=0;const p=(t,v,i='')=>{n++;if(v)ok++;console.log((v?'  PASS ':'  FAIL ')+t+(v?'':' — '+i));};
setTimeout(()=>{console.log('ZEITGRENZE');process.exit(3);},240000).unref();
(async()=>{const U=process.env.EXPO_PUBLIC_SUPABASE_URL,KEY=process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const c=createClient(U,KEY,{auth:{persistSession:false}});const t=await tokenHolen(K.pruef,PRUEFKONTO_PASS);await c.auth.setSession({access_token:t.access_token,refresh_token:t.refresh_token});
const e=await c.auth.mfa.enroll({factorType:'totp',friendlyName:'r1'+Date.now()});const fid=e.data.id,g=e.data.totp.secret;
await c.auth.mfa.challengeAndVerify({factorId:fid,code:totp(g)});
const b=await chromium.launch();
try{
 // App-Code: die Funktion spendencodeMitPasswort aus aktionen.ts (per TS-AST, ohne React Native)
 const ts=require('typescript'),path=require('path'),fs=require('fs');const W=path.join(__dirname,'..','..');
 const quelle=fs.readFileSync(path.join(W,'app/lib/aktionen.ts'),'utf8');const sf=ts.createSourceFile('a.ts',quelle,ts.ScriptTarget.ES2020,true);
 let fnText='';sf.forEachChild(nd=>{if(ts.isFunctionDeclaration(nd)&&nd.name?.text==='spendencodeMitPasswort')fnText=nd.getText(sf);});
 const js=ts.transpileModule(fnText.replace(/^export /,''),{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText;
 const Zahlung=require('../../gemeinsam/zahlung');let gesetzt=false;
 const spendencodeMitPasswort=new Function('Zahlung','SpendenFehler','captchaHolen','spendencodeSetzen',js+'; return spendencodeMitPasswort;')(Zahlung,Error,async()=>undefined,async()=>{gesetzt=true;});
 const m={exports:{spendencodeMitPasswort}};
 let msg='';try{await m.exports.spendencodeMitPasswort(c,K.pruef,PRUEFKONTO_PASS,'ABCDEF12');}catch(x){msg=x.message}
 p('App-Code: mit Zwei-Faktor kein Neuanmelden, Hinweis auf den Weg mit Code',/Zwei-Faktor/.test(msg),msg);
 const st=await c.auth.mfa.getAuthenticatorAssuranceLevel();p('App-Code: PIN nicht gesetzt',!gesetzt);p('App-Code: Sitzung bleibt aal2',st.data?.currentLevel==='aal2',JSON.stringify(st.data));
 // Website: Spendenweg → PIN ändern → PIN vergessen? → Passwort
 const s=await b.newPage();await s.goto('http://localhost:3441',{waitUntil:'load'});
 const s2=await c.auth.getSession();await s.evaluate(async({a,r})=>{const k=await window.Anmeldung.aufbauen();await k.auth.setSession({access_token:a,refresh_token:r});},{a:s2.data.session.access_token,r:s2.data.session.refresh_token});
 await s.reload({waitUntil:'load'});console.log('  nach reload');await s.waitForFunction(()=>typeof spendenweg==='function'&&window.Anmeldung?.angemeldet?.(),null,{timeout:30000});console.log('  bereit');
 s.setDefaultTimeout(15000);await s.evaluate(()=>{ void spendenweg(null,'code'); });console.log('  blatt');await s.waitForSelector('#swCodeBearbeiten');await s.click('#swCodeBearbeiten');await s.click('#swVergessen');
 await s.fill('#swPasswort',PRUEFKONTO_PASS);await s.fill('#swNeu','ABCDEF12');await s.fill('#swNeu2','ABCDEF12');
 const knopf=await s.$$eval('.sheet button',bs=>bs.map(b=>b.id).filter(Boolean));const sp=knopf.find(i=>/Speichern|Festlegen|Neu$|MitPasswort|swOk|swSpeichern/i.test(i))||knopf[0];
 console.log('  Knöpfe:',knopf.join(','));await s.click('#'+sp);await s.waitForTimeout(2000);
 const w=await s.evaluate(()=>document.querySelector('.sheet .sheet__fehler, .sheet [data-meldung], .sheet .is-fehler')?.textContent||document.querySelector('.sheet')?.textContent.slice(-300));
 p('Website: mit Zwei-Faktor kein Neuanmelden, Hinweis auf den Weg mit Code',/Zwei-Faktor/.test(w),w);
 const lvl=await s.evaluate(async()=>{const k=await window.Anmeldung.aufbauen();return (await k.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel;});p('Website: Sitzung bleibt aal2',lvl==='aal2',lvl);
}finally{await b.close();const v=await c.auth.mfa.challengeAndVerify({factorId:fid,code:totp(g,1)});await c.auth.mfa.challengeAndVerify({factorId:fid,code:totp(g)}).catch(()=>0);const u=await c.auth.mfa.unenroll({factorId:fid});const l=await c.auth.mfa.listFactors();p('Aufräumen: kein Faktor bleibt',!(l.data?.all||[]).length,u.error?.message);console.log(`${ok}/${n}`);}
})();
