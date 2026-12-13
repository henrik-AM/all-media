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
    const ergebnis = await client.from('user_settings').upsert({
      user_id: ich, schluessel, wert: an ? 'an' : 'aus',
    }, { onConflict: 'user_id,schluessel' });
    if (ergebnis.error) throw ergebnis.error;
  }

  async function vomBeitrag(client, ich, beitragId, gewuenscht) {
    const { data: beitrag, error } = await client.from('posts').select('user_id').eq('id', beitragId).maybeSingle();
    if (error) throw error;
    if (!beitrag) throw new Error('Diesen Beitrag gibt es nicht mehr.');
    const id = beitrag.user_id;
    let an = gewuenscht;
    if (typeof an !== 'boolean') {
      const { data, error: lesefehler } = await client.from('user_settings').select('wert')
        .eq('user_id', ich).eq('schluessel', praefix + id).maybeSingle();
      if (lesefehler) throw lesefehler;
      an = data?.wert !== 'an';
    }
    await setzen(client, ich, id, an);
    return an;
  }

  return { laden, setzen, vomBeitrag };
});
