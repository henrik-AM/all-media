// App über Metro öffnen, Systemfrage und Expo-Hinweise wegtippen.
const u = require('./ios-ui.cjs');
module.exports = async () => {
  u.xcrun('openurl', 'exp://127.0.0.1:' + (process.env.EXPO_PORT || 8131));
  for (let i = 0; i < 20; i++) {
    await u.warte(1000);
    let da = []; try { da = u.elemente(); } catch { continue; }
    const k = da.find((e) => e.typ === 'Button' && /^(Öffnen|Open|Continue|Close)$/.test(e.text));
    if (k) { await u.tipp(k.text, (e) => e.typ === 'Button' && e.text === k.text); continue; }
    if (da.some((e) => /E-Mail|Videos/.test(e.text))) return;
  }
};
if (require.main === module) module.exports().then(() => { u.bild('an'); console.log(u.liste().slice(0, 1500)); });
