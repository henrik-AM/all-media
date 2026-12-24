// Vorschaltserver für echte Handy-Browser: /an?konto=pruef setzt die lokale Sitzung und öffnet die Website.
const http = require('node:http'); const { konten } = require('../../app/test/_kontenpool'); const T = require('../../app/test/_testpasswoerter');
const [ziel, port] = [Number(process.argv[2]), Number(process.argv[3])]; const S = process.env.SUPABASE_URL, A = process.env.SUPABASE_ANON_KEY;
if (!/127\.0\.0\.1|localhost/.test(S)) throw new Error('nur lokal');
http.createServer(async (q, r) => {
  if (q.url.startsWith('/an?')) { const p = /pruef/.test(q.url), k = konten();
    const s = await (await fetch(`${S}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: A, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: p ? k.pruef : k.partner, password: p ? T.PRUEFKONTO_PASS : T.TESTKONTO_PASS }) })).json();
    r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end(`<script>localStorage.setItem('all-media-sitzung', ${JSON.stringify(JSON.stringify(s))});localStorage.setItem('sb-127-auth-token', localStorage.getItem('all-media-sitzung'));location.replace('/')</script>`); }
  const w = http.request({ host: 'localhost', port: ziel, path: q.url, method: q.method, headers: { ...q.headers, host: 'localhost:' + ziel, ...(q.headers.origin ? { origin: 'http://localhost:' + ziel } : {}) } }, (a) => { const c = 'content-security-policy'; if (a.headers[c]) a.headers[c] = a.headers[c].replace(/;?\s*upgrade-insecure-requests/, ''); delete a.headers['strict-transport-security']; r.writeHead(a.statusCode, a.headers); a.pipe(r); }); w.on('error', () => r.destroy()); q.pipe(w);
}).listen(port, '127.0.0.1', () => console.log('bereit ' + port));
