import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { seed, tick } from './dist/domain.mjs';
import { assetResponse, createService, emailKey, HttpError, json, mimeTypes, newAdmin, updateState } from './service.mjs';
import { createWebhook } from './webhook.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const dist = realpathSync(resolve(here, 'dist'));
const demo = process.argv.includes('--demo');
const host = process.env.NHIPVIEC_HOST || '127.0.0.1';
const port = Number(process.env.NHIPVIEC_PORT || 4173);
const setupCode = process.env.NHIPVIEC_SETUP_CODE || '';
const publicOrigin = process.env.NHIPVIEC_ORIGIN ? new URL(process.env.NHIPVIEC_ORIGIN).origin : null;
const dataDirectory = process.env.NHIPVIEC_DATA_DIR || resolve(here, '.data');
const derive = promisify(scrypt);
const sessionSeconds = 60 * 60 * 24 * 7;
const cookieName = demo ? 'nhipviec_demo' : 'nhipviec_session';

if (demo && !['127.0.0.1', '::1', 'localhost'].includes(host)) {
  throw new Error('Chế độ trải nghiệm chỉ chạy trên máy này.');
}

mkdirSync(dataDirectory, { recursive: true });
const db = new DatabaseSync(resolve(dataDirectory, demo ? 'demo.sqlite' : 'workspace.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, body BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS credentials (person_id TEXT PRIMARY KEY, salt TEXT NOT NULL, secret TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, person_id TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS invitations (person_id TEXT PRIMARY KEY, email TEXT NOT NULL, code TEXT NOT NULL, expires INTEGER NOT NULL);
`);
db.prepare('INSERT OR IGNORE INTO workspace VALUES (1, 0, ?)').run(JSON.stringify(seed(new Date(), demo)));

const readWorkspace = db.prepare('SELECT revision, body FROM workspace WHERE id = 1');
const writeWorkspace = db.prepare('UPDATE workspace SET revision = revision + 1, body = ? WHERE id = 1 AND revision = ?');
const webhook = demo ? null : createWebhook(db, {
  url: process.env.NHIPVIEC_WEBHOOK_URL,
  token: process.env.NHIPVIEC_WEBHOOK_TOKEN,
});
const store = {
  load() {
    const row = readWorkspace.get();
    return { revision: row.revision, state: JSON.parse(row.body) };
  },
  save(revision, state) {
    if (!webhook) return writeWorkspace.run(JSON.stringify(state), revision).changes === 1;
    const previous = this.load();
    if (previous.revision !== revision) return false;
    db.exec('SAVEPOINT save_workspace');
    try {
      const saved = writeWorkspace.run(JSON.stringify(state), revision).changes === 1;
      if (saved) webhook.assignments(previous.state, state);
      db.exec('RELEASE save_workspace');
      return saved;
    } catch (error) {
      db.exec('ROLLBACK TO save_workspace; RELEASE save_workspace');
      throw error;
    }
  },
  async putFile(id, body) {
    db.prepare('INSERT INTO files VALUES (?, ?)').run(id, new Uint8Array(body));
  },
  async getFile(id) {
    const body = db.prepare('SELECT body FROM files WHERE id = ?').get(id)?.body;
    return body ? { body, size: body.byteLength } : null;
  },
  async deleteFile(id) {
    db.prepare('DELETE FROM files WHERE id = ?').run(id);
  },
};

if (!demo && !['127.0.0.1', '::1', 'localhost'].includes(host)
    && !store.load().state.people.length && setupCode.length < 16) {
  throw new Error('Đặt NHIPVIEC_SETUP_CODE từ 16 ký tự trước khi khởi tạo qua mạng.');
}

function cookieValue(request) {
  return (request.headers.get('cookie') || '').split(';')
    .map(item => item.trim()).find(item => item.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
}

function cookie(request, value, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

const digest = value => createHash('sha256').update(value).digest('hex');

function getSession(request) {
  const { people } = store.load().state;
  const token = cookieValue(request);
  if (demo) {
    const actor = people.find(person => person.id === token) || people.find(person => person.role === 'admin');
    return { mode: 'demo', actor, needsSetup: false, personas: people };
  }
  const session = token && db.prepare('SELECT person_id FROM sessions WHERE token = ? AND expires > ?').get(digest(token), Date.now());
  const actor = people.find(person => person.id === session?.person_id) || null;
  return { mode: 'local', actor, needsSetup: !people.length, setupCodeRequired: Boolean(setupCode) };
}

function transaction(run) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const limits = new Map();
function checkLoginRate(address) {
  const now = Date.now();
  for (const [key, bucket] of limits) if (bucket.until <= now) limits.delete(key);
  let bucket = limits.get(address);
  if (!bucket) {
    bucket = { count: 0, until: now + 60_000 };
    limits.set(address, bucket);
  }
  if (++bucket.count > 12) throw new HttpError(429, 'Bạn đã thử quá nhiều lần. Vui lòng đợi một phút.');
}

async function login(request, input, context) {
  checkLoginRate(context.address || 'local');
  const email = emailKey(input.email);
  const password = typeof input.password === 'string' ? input.password : '';
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const code = typeof input.code === 'string' ? input.code.trim() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190 || !password || password.length > 256) {
    throw new HttpError(400, 'Vui lòng nhập email và mật khẩu hợp lệ.');
  }

  const { state } = store.load();
  let person = state.people.find(item => emailKey(item.email) === email);
  const initializing = !state.people.length;
  const oldCredential = person && db.prepare('SELECT salt, secret FROM credentials WHERE person_id = ?').get(person.id);
  const matchesPassword = oldCredential && timingSafeEqual(
    Buffer.from(oldCredential.secret, 'hex'), await derive(password, oldCredential.salt, 64),
  );
  let credential;
  if (!matchesPassword) {
    if (initializing) {
      if (!name || name.length > 100) throw new HttpError(400, 'Vui lòng nhập họ tên quản trị viên.');
      if (setupCode && digest(setupCode) !== digest(code)) throw new HttpError(403, 'Mã khởi tạo không hợp lệ.');
      person = newAdmin(name, email);
    } else if (!person || !validInvitation(person.id, email, code)) {
      throw new HttpError(401, 'Email, mật khẩu hoặc mã kích hoạt không hợp lệ.');
    }
    if (password.length < 10) throw new HttpError(400, 'Mật khẩu cần ít nhất 10 ký tự.');
    const salt = randomBytes(18).toString('hex');
    credential = { salt, secret: (await derive(password, salt, 64)).toString('hex') };
  }

  const token = randomBytes(32).toString('base64url');
  transaction(() => {
    const current = store.load();
    if (initializing) {
      if (current.state.people.length) throw new HttpError(409, 'Không gian làm việc vừa được khởi tạo. Vui lòng đăng nhập.');
      store.save(current.revision, { ...current.state, people: [person] });
    } else {
      const latest = current.state.people.find(item => item.id === person.id && emailKey(item.email) === email);
      if (!latest || (credential && !validInvitation(person.id, email, code))) {
        throw new HttpError(401, 'Mã kích hoạt không còn hiệu lực.');
      }
      if (!credential && db.prepare('SELECT secret FROM credentials WHERE person_id = ?').get(person.id)?.secret !== oldCredential?.secret) {
        throw new HttpError(401, 'Mật khẩu vừa thay đổi. Vui lòng đăng nhập lại.');
      }
      person = latest;
    }
    if (credential) {
      db.prepare('INSERT OR REPLACE INTO credentials VALUES (?, ?, ?)').run(person.id, credential.salt, credential.secret);
      db.prepare('DELETE FROM invitations WHERE person_id = ?').run(person.id);
      db.prepare('DELETE FROM sessions WHERE person_id = ?').run(person.id);
    }
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), person.id, Date.now() + sessionSeconds * 1000);
  });
  return { mode: 'local', actor: person, needsSetup: false, cookie: cookie(request, token, sessionSeconds) };
}

function validInvitation(id, email, code) {
  if (!/^[A-F\d]{16}$/i.test(code)) return false;
  const invitation = db.prepare('SELECT code FROM invitations WHERE person_id = ? AND email = ? AND expires > ?')
    .get(id, email, Date.now());
  return invitation?.code === digest(code.toUpperCase());
}

function scopeContains(departments, root, department) {
  const remaining = new Set(departments.map(item => item.id));
  while (remaining.delete(department)) {
    if (department === root) return true;
    department = departments.find(item => item.id === department)?.parentId;
  }
  return false;
}

function invite(actorId, id) {
  return transaction(() => {
    const { people, departments } = store.load().state;
    const actor = people.find(item => item.id === actorId);
    const person = people.find(item => item.id === id);
    if (!actor || !person || actorId === id || person.role === 'admin') {
      throw new HttpError(404, 'Không thể tạo mã kích hoạt cho tài khoản này.');
    }
    if (actor.role !== 'admin' && !(actor.role === 'manager' && person.role === 'employee'
        && scopeContains(departments, actor.departmentId, person.departmentId))) {
      throw new HttpError(403, 'Bạn không có quyền tạo mã kích hoạt cho tài khoản này.');
    }
    const code = randomBytes(8).toString('hex').toUpperCase();
    const expires = Date.now() + 24 * 60 * 60 * 1000;
    db.prepare('INSERT OR REPLACE INTO invitations VALUES (?, ?, ?, ?)').run(id, emailKey(person.email), digest(code), expires);
    return { code, expires: new Date(expires).toISOString() };
  });
}

const handlers = demo ? {
  persona(request, id) {
    const session = getSession(request);
    const actor = session.personas.find(person => person.id === id);
    if (!actor) throw new HttpError(404, 'Không tìm thấy tài khoản trải nghiệm.');
    return { ...session, actor, cookie: cookie(request, id, sessionSeconds) };
  },
} : {
  login,
  invite,
  logout(request) {
    const token = cookieValue(request);
    if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(digest(token));
    return { mode: 'local', actor: null, needsSetup: !store.load().state.people.length, cookie: cookie(request, '', 0) };
  },
};

function assets(request, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Phương thức không hợp lệ.' }, 405);
  const path = pathname === '/' || pathname === '/index.html' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  if (!path || path.includes('\\') || path.split('/').some(part => !part || part.startsWith('.')) || path.startsWith('server/')) {
    return json({ error: 'Không tìm thấy trang.' }, 404);
  }
  const filename = resolve(dist, path);
  if (!Object.hasOwn(mimeTypes, path.split('.').at(-1)) || !statSync(filename, { throwIfNoEntry: false })?.isFile()) {
    return json({ error: 'Không tìm thấy trang.' }, 404);
  }
  const fromDist = relative(dist, realpathSync(filename));
  if (fromDist === '..' || fromDist.startsWith(`..${sep}`) || isAbsolute(fromDist)) {
    return json({ error: 'Không tìm thấy trang.' }, 404);
  }
  return assetResponse(readFileSync(filename), path, request);
}

const handle = createService({ store, session: getSession, ...handlers }, assets);
const server = createServer(async (incoming, outgoing) => {
  try {
    const origin = publicOrigin || `http://${incoming.headers.host || 'localhost'}`;
    if (!incoming.url?.startsWith('/') || incoming.url.startsWith('//')) throw new Error('Invalid URL');
    const init = { method: incoming.method, headers: incoming.headers };
    if (!['GET', 'HEAD'].includes(incoming.method)) {
      init.body = Readable.toWeb(incoming);
      init.duplex = 'half';
    }
    const response = await handle(new Request(`${origin}${incoming.url}`, init), { address: incoming.socket.remoteAddress });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing);
    else outgoing.end();
  } catch (error) {
    if (!outgoing.headersSent) {
      outgoing.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      outgoing.end('Yêu cầu không hợp lệ.');
    } else if (!outgoing.destroyed) {
      outgoing.destroy(error);
    }
  }
});

setInterval(() => updateState(store, current => tick(current, new Date())).catch(error => console.error(error.message)), 60_000).unref();
if (webhook) {
  setInterval(async () => {
    try {
      webhook.overdue(store.load().state);
      await webhook.flush();
    } catch {
      console.error('Không thể xử lý hàng đợi webhook.');
    }
  }, 15_000).unref();
}
server.listen(port, host, () => {
  const actualPort = server.address().port;
  const urlHost = host.includes(':') ? `[${host}]` : host;
  console.log(`Nhịp Việc${demo ? ' · Trải nghiệm' : ''}: ${publicOrigin || `http://${urlHost}:${actualPort}`}`);
});
