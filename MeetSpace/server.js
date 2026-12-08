// MeetSpace backend: secure auth + Socket.io signaling for WebRTC. Run: npm install && npm start
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { Server } = require('socket.io');
const PORT = process.env.PORT || 4000, MAX_PEERS = 8;
const DB_FILE = path.join(__dirname, 'data.json'), PUB = path.join(__dirname, 'public');

// ---------- storage ----------
let db = { users: [], secret: crypto.randomBytes(32).toString('hex') };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) }; } catch (e) { /* first run */ }
const save = () => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
save();

// ---------- auth: scrypt password hashes + HMAC-signed expiring tokens ----------
const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
const checkPw = (pw, stored) => {
  const [salt, h] = stored.split(':'), a = Buffer.from(hashPw(pw, salt).split(':')[1], 'hex'), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const hmac = p => crypto.createHmac('sha256', db.secret).update(p).digest('base64url');
const sign = id => { const p = Buffer.from(JSON.stringify({ id, exp: Date.now() + 864e5 })).toString('base64url'); return p + '.' + hmac(p); };
const verify = t => {
  try {
    const [p, s] = String(t).split('.');
    if (!p || !s || hmac(p) !== s) return null;
    const d = JSON.parse(Buffer.from(p, 'base64url').toString());
    return d.exp > Date.now() ? db.users.find(u => u.id === d.id) || null : null;
  } catch (e) { return null; }
};
const pub = u => ({ id: u.id, name: u.name, email: u.email });

// brute-force protection: 8 attempts / minute / IP
const hits = new Map();
const limited = ip => { const n = Date.now(), a = (hits.get(ip) || []).filter(t => n - t < 6e4); a.push(n); hits.set(ip, a); return a.length > 8; };

const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const readBody = req => new Promise(r => {
  let d = ''; req.on('data', c => { d += c; if (d.length > 1e5) req.destroy(); });
  req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch (e) { r({}); } });
});
const str = (s, max) => String(s ?? '').trim().slice(0, max);

async function api(req, res, p) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (limited(req.socket.remoteAddress)) return send(res, 429, { error: 'Too many attempts, wait a minute' });
  const b = await readBody(req), email = str(b.email, 120).toLowerCase(), pw = String(b.password || '');
  if (p === '/api/register') {
    const name = str(b.name, 40);
    if (!name || !/^\S+@\S+\.\S+$/.test(email)) return send(res, 400, { error: 'Valid name and email required' });
    if (pw.length < 8) return send(res, 400, { error: 'Password must be at least 8 characters' });
    if (db.users.some(u => u.email === email)) return send(res, 409, { error: 'Email already registered' });
    const u = { id: crypto.randomBytes(8).toString('hex'), name, email, password: hashPw(pw) };
    db.users.push(u); save(); return send(res, 201, { token: sign(u.id), user: pub(u) });
  }
  if (p === '/api/login') {
    const u = db.users.find(u => u.email === email);
    if (!u || !checkPw(pw, u.password)) return send(res, 401, { error: 'Invalid email or password' });
    return send(res, 200, { token: sign(u.id), user: pub(u) });
  }
  send(res, 404, { error: 'Not found' });
}

// ---------- HTTP (API + static) ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self)');
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url.pathname);
    let f = path.normalize(path.join(PUB, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: 'Server error' }); }
});

// ---------- Socket.io: signaling + relays (server only ever sees ciphertext for chat/files) ----------
const io = new Server(server, { maxHttpBufferSize: 15e6 });
const rooms = new Map(); // room -> { members: Map(socketId -> name), wb: [] }
const isBin = b => Buffer.isBuffer(b) || b instanceof ArrayBuffer;
const num = n => typeof n === 'number' && isFinite(n);

io.use((socket, next) => {
  const u = verify(socket.handshake.auth && socket.handshake.auth.token);
  if (!u) return next(new Error('unauthorized'));
  socket.data.user = pub(u); next();
});

io.on('connection', socket => {
  const me = socket.data.user;
  const room = () => socket.data.room;
  const leave = () => {
    const name = room(), r = rooms.get(name); if (!r) return;
    r.members.delete(socket.id); socket.leave(name); socket.to(name).emit('peer-left', socket.id);
    if (!r.members.size) rooms.delete(name);
    socket.data.room = null;
  };

  socket.on('join', (name, ack) => {
    if (typeof ack !== 'function') ack = () => {};
    if (typeof name !== 'string' || !/^[\w-]{3,40}$/.test(name)) return ack({ error: 'Room code: 3-40 letters, numbers, - or _' });
    leave();
    let r = rooms.get(name); if (!r) rooms.set(name, r = { members: new Map(), wb: [] });
    if (r.members.size >= MAX_PEERS) return ack({ error: `Room is full (max ${MAX_PEERS})` });
    const peers = [...r.members].map(([id, n]) => ({ id, name: n }));
    r.members.set(socket.id, me.name); socket.join(name); socket.data.room = name;
    socket.to(name).emit('peer-joined', { id: socket.id, name: me.name });
    ack({ id: socket.id, peers, wb: r.wb });
  });
  socket.on('leave', leave);

  socket.on('signal', msg => { // WebRTC offer/answer/ICE relay, only inside the same room
    const r = rooms.get(room()); if (!r || !msg || !r.members.has(msg.to)) return;
    io.to(msg.to).emit('signal', { from: socket.id, data: msg.data });
  });
  socket.on('chat', buf => {
    if (!room() || !isBin(buf) || buf.byteLength > 20000) return;
    socket.to(room()).emit('chat', { from: me.name, data: buf, at: Date.now() });
  });
  socket.on('file', m => {
    if (!room() || !m || !isBin(m.meta) || !isBin(m.data) || m.meta.byteLength > 2000 || m.data.byteLength > 11e6) return;
    socket.to(room()).emit('file', { from: me.name, meta: m.meta, data: m.data, at: Date.now() });
  });
  socket.on('wb', s => { // whiteboard stroke segment (normalised 0..1 coords)
    const r = rooms.get(room());
    if (!r || !s || ![s.x0, s.y0, s.x1, s.y1, s.size].every(num) || typeof s.color !== 'string' || s.color.length > 9) return;
    const seg = { x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1, size: s.size, color: s.color };
    r.wb.push(seg); if (r.wb.length > 20000) r.wb.shift();
    socket.to(room()).emit('wb', seg);
  });
  socket.on('wb-clear', () => { const r = rooms.get(room()); if (r) { r.wb = []; socket.to(room()).emit('wb-clear'); } });
  socket.on('disconnect', leave);
});

server.listen(PORT, () => console.log(`MeetSpace running at http://localhost:${PORT}`));
