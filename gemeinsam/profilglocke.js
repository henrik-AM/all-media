(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Profilglocke = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const idMuster = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const praefix = 'vg:';

  async function laden(client, ich) {
    const ids = [];
    const seitengroesse = 500;
    for (let start = 0; ; start += seitengroesse) {
      const { data, error } = await client.from('user_settings').select('schluessel')
        .eq('user_id', ich).eq('wert', 'an').like('schluessel', praefix + '%')
        .order('schluessel').range(start, start + seitengroesse - 1);
      if (error) throw error;
      ids.push(...data.map((zeile) => zeile.schluessel.slice(praefix.length)).filter((id) => idMuster.test(id)));
      if (data.length < seitengroesse) return ids;
    }
  }

  async function setzen(client, ich, id, an) {
    if (!idMuster.test(id) || id === ich) throw new Error('Wähle ein anderes Profil.');
    const schluessel = praefix + id;
    const tabelle = client.from('user_settings');
    const ergebnis = an
      ? await tabelle.upsert({ user_id: ich, schluessel, wert: 'an' }, { onConflict: 'user_id,schluessel' })
      : await tabelle.delete().eq('user_id', ich).eq('schluessel', schluessel);
    if (ergebnis.error) throw ergebnis.error;
  }

  return { laden, setzen };
});
