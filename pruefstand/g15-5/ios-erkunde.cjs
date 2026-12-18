const u = require('./ios-ui.cjs');
(async () => {
  for (const s of JSON.parse(process.argv[2] || '[]')) {
    if (s[0] === 'tipp') await u.tipp(s[1], s[2] ? (e) => e.text.includes(s[1]) : undefined);
    if (s[0] === 'text') u.text(s[1]);
    if (s[0] === 'paste') { require('node:child_process').execFileSync('xcrun', ['simctl', 'pbcopy', u.id], { input: s[1] }); await u.warte(300); u.axe('key-combo', '--modifiers', '227', '--key', '25'); }
    if (s[0] === 'tippxy') u.axe('touch', '-x', String(s[1]), '-y', String(s[2]), '--down', '--up', '--delay', '0.12');
    if (s[0] === 'warte') await u.warte(s[1]);
    await u.warte(800);
  }
  console.log(u.elemente().filter((e) => e.text && e.typ !== 'Application').map((e) => [e.typ, JSON.stringify(e.text).slice(0, 90), Math.round(e.f.x), Math.round(e.f.y), Math.round(e.f.width), Math.round(e.f.height)].join(' ')).join('\n'));
  if (process.argv[3]) u.bild(process.argv[3]);
})();
