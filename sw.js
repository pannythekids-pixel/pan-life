// เก็บหน้าแอปไว้ในเครื่อง เปิดได้ทันที แล้วอัปเดตเวอร์ชันใหม่เบื้องหลัง
const CACHE = 'pan-life-v101';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
// cache:'reload' = ข้าม HTTP cache ของเบราว์เซอร์ (GitHub Pages เก็บไว้ 10 นาที) ให้ได้ไฟล์ใหม่จริง
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'pan-life-files' && k !== 'pl-vid').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin === location.origin && url.pathname.indexOf('/vstream/') >= 0) return e.respondWith(vstream(e, url));
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // ข้อมูลจาก Apps Script ไม่ cache
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, {ignoreSearch: true}).then(hit => {
    const net = fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  })));
});

// ▶ วิดีโอเคส: ตัวเล่นขอไฟล์เป็นช่วง (Range) → ขอท่อนนั้นจากหน้าแอป (ซึ่งดึงผ่าน Apps Script) แล้วส่งกลับแบบ 206 เล่นได้ก่อนโหลดครบ
async function vstream(e, url) {
  const id = decodeURIComponent(url.pathname.split('/vstream/')[1] || ''), size = +url.searchParams.get('s'), C = +url.searchParams.get('c'), mime = url.searchParams.get('m') || 'video/mp4';
  const m = /bytes=(\d*)-(\d*)/.exec(e.request.headers.get('range') || '');
  let a = m && m[1] !== '' ? +m[1] : 0, b = m && m[2] !== '' ? +m[2] : size - 1;
  if (m && m[1] === '' && m[2] !== '') { a = Math.max(0, size - +m[2]); b = size - 1; }
  if (a >= size) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  const i = Math.floor(a / C); b = Math.min(b, (i + 1) * C - 1, size - 1);
  let client = e.clientId && await self.clients.get(e.clientId);
  if (!client) client = (await self.clients.matchAll({ type: 'window' }))[0];
  if (!client) return new Response('', { status: 503 });
  const got = await new Promise(res => { const ch = new MessageChannel(); ch.port1.onmessage = ev => res(ev.data); client.postMessage({ t: 'vchunk', id: id, i: i }, [ch.port2]); setTimeout(() => res({ err: 'timeout' }), 90000); });
  if (!got || got.err) return new Response('', { status: 502 });
  const body = new Uint8Array(got.buf).slice(a - i * C, b - i * C + 1);
  return new Response(body, { status: 206, headers: { 'Content-Type': mime, 'Content-Length': String(body.length), 'Content-Range': 'bytes ' + a + '-' + b + '/' + size, 'Accept-Ranges': 'bytes' } });
}
