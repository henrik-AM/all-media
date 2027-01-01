/** Steht zwischen App und lokaler Supabase (54321): hält die Orte an oder lässt sie scheitern. Umschalten: /__wie/gut|warten|kaputt|leer (leer: Konto ohne Chats) */
const http = require('node:http'), net = require('node:net');
let wie = 'gut', wartend = [];
const weiter = (q, a) => { const z = http.request({ host: '127.0.0.1', port: 54321, path: q.url, method: q.method, headers: q.headers }, (r) => { a.writeHead(r.statusCode, r.headers); r.pipe(a); }); z.on('error', () => a.destroy()); q.pipe(z); };
const s = http.createServer((q, a) => {
  console.log(wie, q.method, q.url.slice(0, 90));
  if (q.url.startsWith('/__wie/')) { wie = q.url.slice(7); if (wie === 'gut') wartend.splice(0).forEach((f) => f()); return a.end(wie); }
  if (q.url.startsWith('/rest/v1/places?')) { if (wie === 'kaputt') return q.socket.destroy(); if (wie === 'warten') return wartend.push(() => weiter(q, a)); }
  if (wie === 'leer' && q.method === 'GET' && q.url.startsWith('/rest/v1/chat_members?')) { a.writeHead(200, { 'content-type': 'application/json' }); return a.end('[]'); }
  weiter(q, a);
});
s.on('upgrade', (q, sock, kopf) => { const z = net.connect(54321, '127.0.0.1', () => { z.write(`${q.method} ${q.url} HTTP/1.1\r\n` + q.rawHeaders.reduce((t, w, i) => t + w + (i % 2 ? '\r\n' : ': '), '') + '\r\n'); z.write(kopf); z.pipe(sock); sock.pipe(z); }); z.on('error', () => sock.destroy()); sock.on('error', () => z.destroy()); });
s.listen(54341, '127.0.0.1');
