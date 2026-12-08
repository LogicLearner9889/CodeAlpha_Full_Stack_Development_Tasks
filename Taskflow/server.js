// TaskFlow backend - zero dependencies (Node 16+). Run: node server.js
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'data.json'), PUB = path.join(__dirname, 'public');

// ---------- tiny JSON database ----------
let db = { users: [], projects: [], tasks: [], comments: [], notifications: [], secret: crypto.randomBytes(32).toString('hex') };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) }; } catch (e) { /* first run */ }
const save = () => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
save();
const uid = () => crypto.randomBytes(8).toString('hex');
const now = () => new Date().toISOString();

// ---------- auth (scrypt passwords + HMAC signed tokens) ----------
const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) =>
  salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
const checkPw = (pw, stored) => {
  const [salt, h] = stored.split(':');
  const a = Buffer.from(hashPw(pw, salt).split(':')[1], 'hex'), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const hmac = p => crypto.createHmac('sha256', db.secret).update(p).digest('base64url');
const sign = id => { const p = Buffer.from(JSON.stringify({ id, exp: Date.now() + 7 * 864e5 })).toString('base64url'); return p + '.' + hmac(p); };
const verify = t => {
  try {
    const [p, s] = String(t).split('.');
    if (!p || !s || hmac(p) !== s) return null;
    const d = JSON.parse(Buffer.from(p, 'base64url').toString());
    return d.exp > Date.now() ? db.users.find(u => u.id === d.id) || null : null;
  } catch (e) { return null; }
};
const pub = u => u && { id: u.id, name: u.name, email: u.email };

// ---------- WebSocket (minimal RFC6455 server) ----------
const clients = new Map(); // userId -> Set(socket)
function frame(str) {
  const p = Buffer.from(str), n = p.length;
  const h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255])
    : (() => { const b = Buffer.alloc(10); b[0] = 0x81; b[1] = 127; b.writeBigUInt64BE(BigInt(n), 2); return b; })();
  return Buffer.concat([h, p]);
}
const push = (userId, msg) => (clients.get(userId) || new Set()).forEach(s => { try { s.write(frame(JSON.stringify(msg))); } catch (e) {} });
const emit = (project, type, data = {}) => project.members.forEach(m => push(m, { type, projectId: project.id, ...data }));
function notify(userId, text, projectId, taskId) {
  const n = { id: uid(), userId, text, projectId, taskId, read: false, at: now() };
  db.notifications.push(n); push(userId, { type: 'notification', notification: n });
}

// ---------- helpers ----------
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const body = req => new Promise(r => {
  let d = ''; req.on('data', c => { d += c; if (d.length > 1e6) req.destroy(); });
  req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch (e) { r({}); } });
});
const STATUSES = ['todo', 'doing', 'review', 'done'], PRIOS = ['low', 'medium', 'high'];
const myProject = (id, user) => { const p = db.projects.find(p => p.id === id); return p && p.members.includes(user.id) ? p : null; };
const taskCtx = (id, user) => { const t = db.tasks.find(t => t.id === id); const p = t && myProject(t.projectId, user); return p ? { t, p } : null; };
const clean = (s, max) => String(s ?? '').trim().slice(0, max);

// ---------- API ----------
async function api(req, res, url) {
  const m = req.method, p = url.pathname.replace(/^\/api/, ''), b = ['POST', 'PATCH'].includes(m) ? await body(req) : {};
  let x;
  if (m === 'POST' && p === '/register') {
    const name = clean(b.name, 60), email = clean(b.email, 120).toLowerCase(), pw = String(b.password || '');
    if (!name || !/^\S+@\S+\.\S+$/.test(email)) return send(res, 400, { error: 'Valid name and email required' });
    if (pw.length < 6) return send(res, 400, { error: 'Password must be at least 6 characters' });
    if (db.users.some(u => u.email === email)) return send(res, 409, { error: 'Email already registered' });
    const u = { id: uid(), name, email, password: hashPw(pw), createdAt: now() };
    db.users.push(u); save(); return send(res, 201, { token: sign(u.id), user: pub(u) });
  }
  if (m === 'POST' && p === '/login') {
    const u = db.users.find(u => u.email === clean(b.email, 120).toLowerCase());
    if (!u || !checkPw(String(b.password || ''), u.password)) return send(res, 401, { error: 'Invalid email or password' });
    return send(res, 200, { token: sign(u.id), user: pub(u) });
  }
  const user = verify((req.headers.authorization || '').replace('Bearer ', ''));
  if (!user) return send(res, 401, { error: 'Unauthorized' });

  if (m === 'GET' && p === '/me') return send(res, 200, { user: pub(user) });
  if (m === 'GET' && p === '/projects')
    return send(res, 200, { projects: db.projects.filter(q => q.members.includes(user.id)).map(q => ({ ...q, taskCount: db.tasks.filter(t => t.projectId === q.id).length })) });
  if (m === 'POST' && p === '/projects') {
    const name = clean(b.name, 80); if (!name) return send(res, 400, { error: 'Project name required' });
    const pr = { id: uid(), name, description: clean(b.description, 300), owner: user.id, members: [user.id], createdAt: now() };
    db.projects.push(pr); save(); return send(res, 201, { project: pr });
  }
  if ((x = p.match(/^\/projects\/(\w+)$/)) && m === 'GET') {
    const pr = myProject(x[1], user); if (!pr) return send(res, 404, { error: 'Project not found' });
    return send(res, 200, { project: pr, members: pr.members.map(i => pub(db.users.find(u => u.id === i))).filter(Boolean), tasks: db.tasks.filter(t => t.projectId === pr.id) });
  }
  if ((x = p.match(/^\/projects\/(\w+)$/)) && m === 'DELETE') {
    const pr = myProject(x[1], user); if (!pr) return send(res, 404, { error: 'Project not found' });
    if (pr.owner !== user.id) return send(res, 403, { error: 'Only the owner can delete' });
    const ids = db.tasks.filter(t => t.projectId === pr.id).map(t => t.id);
    db.tasks = db.tasks.filter(t => t.projectId !== pr.id); db.comments = db.comments.filter(c => !ids.includes(c.taskId));
    db.projects = db.projects.filter(q => q.id !== pr.id); save(); emit(pr, 'project:deleted'); return send(res, 200, { ok: true });
  }
  if ((x = p.match(/^\/projects\/(\w+)\/members$/)) && m === 'POST') {
    const pr = myProject(x[1], user); if (!pr) return send(res, 404, { error: 'Project not found' });
    const u = db.users.find(u => u.email === clean(b.email, 120).toLowerCase());
    if (!u) return send(res, 404, { error: 'No user with that email (they must register first)' });
    if (pr.members.includes(u.id)) return send(res, 409, { error: 'Already a member' });
    pr.members.push(u.id); save(); notify(u.id, `${user.name} added you to "${pr.name}"`, pr.id); save(); emit(pr, 'project:updated');
    return send(res, 200, { ok: true });
  }
  if ((x = p.match(/^\/projects\/(\w+)\/tasks$/)) && m === 'POST') {
    const pr = myProject(x[1], user); if (!pr) return send(res, 404, { error: 'Project not found' });
    const title = clean(b.title, 120); if (!title) return send(res, 400, { error: 'Title required' });
    const t = { id: uid(), projectId: pr.id, title, description: clean(b.description, 2000),
      status: STATUSES.includes(b.status) ? b.status : 'todo', priority: PRIOS.includes(b.priority) ? b.priority : 'medium',
      assignee: pr.members.includes(b.assignee) ? b.assignee : null, createdBy: user.id, createdAt: now() };
    db.tasks.push(t);
    if (t.assignee && t.assignee !== user.id) notify(t.assignee, `${user.name} assigned you "${t.title}"`, pr.id, t.id);
    save(); emit(pr, 'task:created', { taskId: t.id }); return send(res, 201, { task: t });
  }
  if ((x = p.match(/^\/tasks\/(\w+)$/)) && ['PATCH', 'DELETE'].includes(m)) {
    const c = taskCtx(x[1], user); if (!c) return send(res, 404, { error: 'Task not found' });
    const { t, p: pr } = c;
    if (m === 'DELETE') {
      db.tasks = db.tasks.filter(k => k.id !== t.id); db.comments = db.comments.filter(k => k.taskId !== t.id);
      save(); emit(pr, 'task:deleted', { taskId: t.id }); return send(res, 200, { ok: true });
    }
    const prev = t.assignee;
    if (b.title !== undefined && clean(b.title, 120)) t.title = clean(b.title, 120);
    if (b.description !== undefined) t.description = clean(b.description, 2000);
    if (STATUSES.includes(b.status)) t.status = b.status;
    if (PRIOS.includes(b.priority)) t.priority = b.priority;
    if (b.assignee !== undefined) t.assignee = pr.members.includes(b.assignee) ? b.assignee : null;
    if (t.assignee && t.assignee !== prev && t.assignee !== user.id) notify(t.assignee, `${user.name} assigned you "${t.title}"`, pr.id, t.id);
    save(); emit(pr, 'task:updated', { taskId: t.id }); return send(res, 200, { task: t });
  }
  if ((x = p.match(/^\/tasks\/(\w+)\/comments$/))) {
    const c = taskCtx(x[1], user); if (!c) return send(res, 404, { error: 'Task not found' });
    if (m === 'GET') return send(res, 200, { comments: db.comments.filter(k => k.taskId === c.t.id).map(k => ({ ...k, author: pub(db.users.find(u => u.id === k.userId)) })) });
    if (m === 'POST') {
      const text = clean(b.text, 1000); if (!text) return send(res, 400, { error: 'Comment is empty' });
      const k = { id: uid(), taskId: c.t.id, userId: user.id, text, at: now() }; db.comments.push(k);
      new Set([c.t.assignee, c.t.createdBy]).forEach(i => i && i !== user.id && notify(i, `${user.name} commented on "${c.t.title}"`, c.p.id, c.t.id));
      save(); emit(c.p, 'comment:created', { taskId: c.t.id }); return send(res, 201, { comment: k });
    }
  }
  if (m === 'GET' && p === '/notifications') return send(res, 200, { notifications: db.notifications.filter(n => n.userId === user.id).slice(-50).reverse() });
  if (m === 'POST' && p === '/notifications/read') { db.notifications.forEach(n => n.userId === user.id && (n.read = true)); save(); return send(res, 200, { ok: true }); }
  send(res, 404, { error: 'Not found' });
}

// ---------- HTTP server (API + static files) ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let f = path.normalize(path.join(PUB, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: 'Server error' }); }
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x'), user = verify(url.searchParams.get('token')), key = req.headers['sec-websocket-key'];
  if (url.pathname !== '/ws' || !user || !key) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  if (!clients.has(user.id)) clients.set(user.id, new Set());
  clients.get(user.id).add(socket);
  const drop = () => { const s = clients.get(user.id); s && s.delete(socket); socket.destroy(); };
  socket.on('data', d => {
    const op = d[0] & 15;
    if (op === 8) { try { socket.write(Buffer.from([0x88, 0])); } catch (e) {} drop(); }
    else if (op === 9) socket.write(Buffer.from([0x8a, 0])); // ping -> pong
  });
  socket.on('close', drop); socket.on('error', drop);
});

server.listen(PORT, () => console.log(`TaskFlow running at http://localhost:${PORT}`));
