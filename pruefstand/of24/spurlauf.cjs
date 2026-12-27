// Originallauf expo-web-chatlisten (Gruppe suche) mit Mitschnitt: Lage des Treffers und Spur der App ab dem Einfügen der Nachricht.
// Braucht die Messspur (git apply pruefstand/of24/spur.patch) und legt für den Lauf app/test/_spur-<PID>.cjs an.
const fs = require('node:fs'), path = require('node:path'); const T = path.join(__dirname, '../../app/test');
let q = fs.readFileSync(path.join(T, 'expo-web-chatlisten.cjs'), 'utf8');
const a = "        await sql(`insert into ${tab}(${sp},sender_id,text) values('${wo}','${DU}','ganz neu') returning id`); await s.waitForTimeout(6500);";
if (q.split(a).length !== 2) throw new Error('Originallauf geändert');
q = q.replace(a, `        await s.evaluate((m) => { const t0 = performance.now(), v = []; globalThis.__fs = []; globalThis.__t0 = t0; globalThis.__v = v; let l = ''; globalThis.__u = setInterval(() => { const e = [...document.querySelectorAll('[data-testid="nachricht-' + m + '"]')].pop(), r = e?.getBoundingClientRect(); const k = r ? Math.round(r.top) + (r.top < 40 || r.bottom > innerHeight - 20 ? ' AUS' : '') : 'fehlt'; if (k !== l) { v.push(Math.round(performance.now() - t0) + ':' + k); l = k; } }, 30); }, nadeln[4].id);
${a}
        console.log('   LAGE ' + ort + ' ' + JSON.stringify(await s.evaluate(() => { clearInterval(globalThis.__u); return globalThis.__v; })));
        console.log('   SPUR ' + ort + ' ' + JSON.stringify(await s.evaluate(() => globalThis.__fs.map((x) => [Math.round(x[0] - globalThis.__t0), ...x.slice(1).map((y) => typeof y === 'number' ? Math.round(y) : y)]))));`);
if (process.env.ORTE) q = q.replace("of [['Zweierchat'", "of [['Zweierchat'").replace("() => o.kanalAuf(s)]]) {", "() => o.kanalAuf(s)]].filter((x) => process.env.ORTE.includes(x[0]))) {");
const f = path.join(T, `_spur-${process.pid}.cjs`); fs.writeFileSync(f, q); process.on('exit', () => fs.rmSync(f, { force: true })); require(f);
