require('./cdp')(async (p) => {
  const r = await p.evaluate(() => {
    const weg = Object.keys(localStorage).filter(k => /^all-media\.konto\.|^all-media\.sitzung\.v2$|^all-media\.konten\.liste$|^sb-.*-auth-token/.test(k));
    weg.forEach(k => localStorage.removeItem(k));
    const g = localStorage.getItem('allmedia.krypto.geheim.62616c1d-82e2-4ee4-aab9-950e40e438a4') || '';
    return { entfernt: weg, geheimAnfang: g.slice(0, 6), geraet: localStorage.getItem('allmedia.krypto.geraet.62616c1d-82e2-4ee4-aab9-950e40e438a4') };
  });
  console.log(JSON.stringify(r));
});
