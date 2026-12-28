/**
 * Wegwerfkonten für Läufe, die ein Konto wirklich löschen (Schema 177).
 * Poolkonten gehen dafür nicht: konto_loeschen() lehnt Testkonten ab.
 * Nur LOKALE Supabase; jeder Lauf räumt mit weg() auf.
 */
const crypto = require('node:crypto');
const Rechtstexte = require('../../gemeinsam/rechtstexte');
const { createClient } = require('../../web/node_modules/@supabase/supabase-js');

const ADRESSE = process.env.SUPABASE_URL || '';
const nurLokal = () => {
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(ADRESSE)) throw new Error('Wegwerfkonten nur gegen die lokale Supabase (pruefen-lokal.sh)');
};
const neuerClient = (schluessel) => createClient(ADRESSE, schluessel, { auth: { persistSession: false, autoRefreshToken: false } });
const dienst = () => { nurLokal(); return neuerClient(process.env.SUPABASE_SERVICE_ROLE_KEY); };

/** Zeitcode nach RFC 6238 aus dem Base32-Geheimnis; versatz in Fenstern zu 30 s. */
function totp(geheim, versatz = 0) {
  const bits = [...geheim.replace(/=+$/, '')].map((z) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(z).toString(2).padStart(5, '0')).join('');
  const schluessel = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const zeit = Buffer.alloc(8);
  zeit.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + versatz));
  const h = crypto.createHmac('sha1', schluessel).update(zeit).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}

/** Jeder Code gilt einmal. Wer mehrere braucht, nimmt −1, 0 und +1 — dafür muss das Fenster noch offen bleiben. */
const fensterAbwarten = async (sekunden = 18) => {
  const rest = 30000 - (Date.now() % 30000);
  if (rest < sekunden * 1000) await new Promise((ok) => setTimeout(ok, rest + 200));
};

/** Legt ein bestätigtes, freigegebenes, erwachsenes Konto mit Zustimmung zu den Texten an und meldet es an. */
async function anlegen(sql, name) {
  const D = dienst();
  const nr = crypto.randomInt(1e8, 1e9);
  const email = `loesch177-${name}-${nr}@example.invalid`;
  const passwort = crypto.randomBytes(12).toString('base64url') + 'aA1!';
  const { data, error } = await D.auth.admin.createUser({
    email, password: passwort, email_confirm: true,
    user_metadata: { name: `Lösch ${name}`, handle: `@l177${name}${nr}`, geburtsdatum: '1990-01-01', land: 'DE', ...Rechtstexte.zustimmungsDaten(new Date()) },
  });
  if (error) throw error;
  // Ab hier gibt es das Konto. Geht etwas schief, kennt es sonst niemand mehr, der aufräumt.
  try {
    await sql(`update public.konto_alter set status='frei' where user_id='${data.user.id}' returning user_id`);
    const client = neuerClient(process.env.SUPABASE_ANON_KEY);
    const an = await client.auth.signInWithPassword({ email, password: passwort });
    if (an.error) throw an.error;
    return { id: data.user.id, email, passwort, client };
  } catch (e) {
    await weg(sql, data.user.id).catch((f) => console.error(`  FEHL  Wegwerfkonto ${data.user.id} blieb stehen: ${f.message}`));
    throw e;
  }
}

/** Authenticator-App einrichten; gibt das Geheimnis zurück. */
async function zweiFaktor(konto, versatz = 0) {
  const f = await konto.client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Prüf' });
  if (f.error) throw f.error;
  const v = await konto.client.auth.mfa.challengeAndVerify({ factorId: f.data.id, code: totp(f.data.totp.secret, versatz) });
  if (v.error) throw v.error;
  return f.data.totp.secret;
}

/** Konto samt Resten entfernen. Medienzeilen halten das Konto fest (restrict), darum zuerst. */
async function weg(sql, id) {
  await sql(`with a as (delete from public.medien_loeschauftraege where pfad like '%${id}%' returning 1),
    b as (delete from public.medien_objekte where pfad like '%${id}%' and migriert_am is null returning 1) select count(*) from a`);
  const D = dienst();
  const { data } = await D.auth.admin.getUserById(id);
  if (!data?.user) return;
  const { error } = await D.auth.admin.deleteUser(id);
  if (error) throw error;
}

module.exports = { anlegen, dienst, fensterAbwarten, neuerClient, nurLokal, totp, weg, zweiFaktor };
