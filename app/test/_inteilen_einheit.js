/**
 * Abfragen mit wachsenden Listen in Teilen (gemeinsam/inteilen.js), ohne Netz.
 * Die Attrappe lehnt mehr als 250 Kennungen ab, wie der echte Server.
 *
 * Start:  node test/_inteilen_einheit.js
 */
const { inTeilen } = require('../../gemeinsam/inteilen');
const S = require('../../web/server/supabase-api.js');
const Chatblase = require('../../gemeinsam/chatblase');
let ok = 0, fehl = 0; console.warn = () => {};
const pruefe = (n, b, i) => { b ? ok++ : fehl++; console.log((b ? '  OK   ' : '  FEHL ') + n + (b ? '' : `  (${i})`)); };

/** Beliebige Aufrufkette; `antwort` bekommt Tabelle und längste Kennungsliste. */
const client = (antwort) => {
  const kette = (tabelle) => {
    let liste = [];
    const q = new Proxy({}, { get: (_z, name) => name === 'then'
      ? (gut, schlecht) => Promise.resolve(liste.length > 250 ? { data: null, error: { message: 'URI too long', code: '414' } } : antwort(tabelle, liste)).then(gut, schlecht)
      : (...a) => { if (name === 'in') liste = a[1]; return q; } });
    return q;
  };
  return { from: kette, rpc: kette };
};
const ids = Array.from({ length: 500 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);

(async () => {
  const teile = [];
  const alle = await inTeilen(ids, async (t) => { teile.push(t.length); return { data: t, error: null }; });
  pruefe('500 Kennungen: fünf Teile zu 100, Reihenfolge bleibt', teile.join() === '100,100,100,100,100' && alle.data.join() === ids.join() && !alle.error, teile);
  const halb = await inTeilen(ids, async (t) => (t[0] === ids[100] ? { data: null, error: { message: 'weg' } } : { data: t, error: null }));
  pruefe('Ein Teil scheitert: Fehler kommt an, der Rest bleibt', halb.error?.message === 'weg' && halb.data.length === 400, JSON.stringify(halb.error));
  const versuche = {};
  const nochmal = await inTeilen(ids, async (t) => { versuche[t[0]] = (versuche[t[0]] || 0) + 1; return t[0] === ids[100] && versuche[t[0]] === 1 ? { data: null, error: { message: 'kurz weg' } } : { data: t, error: null }; });
  pruefe('Kurzer Aussetzer: nur dieser Teil wird einmal wiederholt', !nochmal.error && nochmal.data.join() === ids.join() && Object.values(versuche).join() === '1,2,1,1,1', JSON.stringify(versuche));
  pruefe('Leere Liste: keine Abfrage', (await inTeilen([], () => { throw new Error('gefragt'); })).data.length === 0);

  const zeilen = ids.map((id, i) => ({ id, chat_id: 'c', sender_id: 'du', text: 't' + i, krypto: 1, chiffre: 'x', krypto_nonce: 'y', absender_schluessel: 'z', created_at: new Date(1e12 - i * 1000).toISOString() }));
  const db = (stoerung) => client((tabelle, liste) => {
    if (tabelle === stoerung) return { data: null, error: { message: 'Störung' } };
    if (tabelle === 'messages') return { data: zeilen, error: null };
    if (tabelle === 'message_reactions') return { data: liste.map((id) => ({ message_id: id, user_id: 'du', emoji: '👍' })), error: null };
    if (tabelle === 'message_keys') return { data: liste.map((id) => ({ message_id: id, nonce: 'n', chiffre: 'k' })), error: null };
    return { data: [], error: null };
  });
  const verlauf = await S.ladeNachrichten(db(), 'c', 'ich', 's').catch((e) => e);
  pruefe('Server: 500 Nachrichten mit Reaktion', verlauf.length === 500 && verlauf.every((n) => JSON.stringify(n).includes('👍')), verlauf.message || verlauf.length);
  pruefe('Server: 500 Nachrichten mit Kuvert', verlauf.length === 500 && verlauf.every((n) => JSON.stringify(n).includes('"nonce":"n"')), JSON.stringify(verlauf[0]).slice(0, 400));
  const gestoert = await S.ladeNachrichten(db('message_reactions'), 'c', 'ich', 's').then(() => null, (e) => e);
  pruefe('Server: gescheiterte Reaktionen gelten nicht als „keine“', gestoert?.message === 'Störung', gestoert);
  const sichtbar = await Chatblase.geteiltSichtbar(client((_t, liste) => ({ data: liste.map((id) => ({ id })), error: null })), ids);
  pruefe('Chatliste: 500 geteilte Beiträge geprüft', sichtbar?.size === 500, sichtbar?.size);
  console.log(`\n${ok} von ${ok + fehl} Prüfungen bestanden`); process.exit(fehl ? 1 : 0);
})();
