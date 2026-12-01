import { apply, tick, view } from './dist/domain.mjs';

export const fileLimit = 8 * 1024 * 1024;
const stateLimit = 1_750_000;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(body, status = 200, extraHeaders) {
  const headers = new Headers(extraHeaders);
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store');
  headers.set('x-content-type-options', 'nosniff');
  return new Response(JSON.stringify(body), { status, headers });
}

export const emailKey = value => String(value || '').trim().toLowerCase();

export function newAdmin(name, email) {
  return {
    id: crypto.randomUUID(), name: name.trim().slice(0, 100), email: emailKey(email),
    role: 'admin', departmentId: null, color: '#7866d6', capacity: 8,
    skills: [], leaveFrom: '', leaveTo: '',
  };
}

export async function updateState(store, transform) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const current = await store.load();
    const next = transform(current.state);
    if (next === current.state) return next;
    if (new TextEncoder().encode(JSON.stringify(next)).length > stateLimit) {
      throw new HttpError(413, 'Kho dữ liệu đã đạt giới hạn lưu trữ.');
    }
    if (await store.save(current.revision, next)) return next;
  }
  throw new HttpError(409, 'Dữ liệu vừa thay đổi. Vui lòng thử lại.');
}

async function readBody(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) {
    throw new HttpError(413, 'Dữ liệu gửi lên vượt quá giới hạn.');
  }
  if (!request.body) return new Blob();
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return new Blob(chunks);
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => {});
        throw new HttpError(413, 'Dữ liệu gửi lên vượt quá giới hạn.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

async function readJson(request) {
  const body = await readBody(request, 256 * 1024);
  try {
    const parsed = JSON.parse(await body.text());
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    throw new HttpError(400, 'Dữ liệu JSON không hợp lệ.');
  }
}

async function readUpload(request) {
  const type = request.headers.get('content-type') || '';
  if (!type.startsWith('multipart/form-data;')) throw new HttpError(400, 'Vui lòng chọn một tệp.');
  const blob = await readBody(request, fileLimit + 64 * 1024);
  let file;
  try {
    file = (await new Response(blob, { headers: { 'content-type': type } }).formData()).get('file');
  } catch {
    throw new HttpError(400, 'Không đọc được tệp đính kèm.');
  }
  if (!(file instanceof File) || file.size === 0) throw new HttpError(400, 'Vui lòng chọn tệp có nội dung.');
  if (file.size > fileLimit) throw new HttpError(413, 'Mỗi tệp đính kèm tối đa 8 MB.');
  return file;
}

function fileInView(state, actorId, taskId, attachmentId) {
  const task = view(state, actorId).tasks.find(item => item.id === taskId);
  const attachment = task?.attachments.find(item => item.id === attachmentId);
  if (!attachment) throw new HttpError(404, 'Không tìm thấy tệp đính kèm.');
  return attachment;
}

function sessionResponse(session) {
  const { cookie, ...body } = session;
  return json(body, 200, cookie ? { 'set-cookie': cookie } : undefined);
}

function sameOrigin(request, origin) {
  const source = request.headers.get('origin');
  if ((source && source !== origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new HttpError(403, 'Yêu cầu đến từ một trang khác.');
  }
}

function disposition(name) {
  const encoded = encodeURIComponent(name).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16)}`);
  return `attachment; filename="tep-dinh-kem"; filename*=UTF-8''${encoded}`;
}

export const mimeTypes = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', svg: 'image/svg+xml', png: 'image/png',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', ico: 'image/x-icon',
  woff2: 'font/woff2', woff: 'font/woff', txt: 'text/plain; charset=utf-8',
};

export function assetResponse(body, path, request) {
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: {
      'content-type': mimeTypes[path.split('.').at(-1)] || 'application/octet-stream',
      'cache-control': 'no-cache', 'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
    },
  });
}

export function createService(platform, assets) {
  return async (request, context = {}) => {
    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;
      if (!path.startsWith('/api/')) return await assets(request, path);
      if (method !== 'GET' && method !== 'HEAD') sameOrigin(request, url.origin);

      if (path === '/api/login' && method === 'POST' && platform.login) {
        return sessionResponse(await platform.login(request, await readJson(request), context));
      }
      if (path === '/api/logout' && method === 'POST' && platform.logout) {
        return sessionResponse(await platform.logout(request));
      }
      if (path === '/api/persona' && method === 'POST' && platform.persona) {
        const { id } = await readJson(request);
        return sessionResponse(await platform.persona(request, id));
      }

      const { store } = platform;
      const session = await platform.session(request);
      if (path === '/api/session' && method === 'GET') return sessionResponse(session);
      if (!session.actor) throw new HttpError(401, 'Vui lòng đăng nhập để tiếp tục.');

      const actorId = session.actor.id;
      if (path === '/api/invite' && method === 'POST' && platform.invite) {
        const { id } = await readJson(request);
        return json(await platform.invite(actorId, id));
      }
      if (path === '/api/state' && method === 'GET') {
        const state = await updateState(store, current => tick(current, new Date()));
        return json(view(state, actorId));
      }
      if (path === '/api/command' && method === 'POST') {
        const command = await readJson(request);
        if (command.type === 'task.attach' || command.type === 'task.detach') {
          throw new HttpError(400, 'Vui lòng dùng chức năng tải tệp trong công việc.');
        }
        const now = new Date();
        const state = await updateState(store, current => apply(tick(current, now), actorId, command, now));
        return json(view(state, actorId));
      }

      const matchingFile = path.match(/^\/api\/tasks\/([a-z\d_-]+)\/attachments(?:\/([a-z\d_-]+))?$/i);
      if (matchingFile) {
        const [, id, attachmentId] = matchingFile;
        if (!attachmentId && method === 'POST') {
          const file = await readUpload(request);
          const name = Array.from(file.name.toWellFormed().replace(/[\p{Cc}\\/]/gu, '_')).slice(0, 160).join('');
          const attachment = {
            id: crypto.randomUUID(), name: name || 'tep-dinh-kem', size: file.size,
            type: file.type || 'application/octet-stream',
          };
          const command = { type: 'task.attach', id, attachment };
          apply((await store.load()).state, actorId, command, new Date());
          await store.putFile(attachment.id, await file.arrayBuffer());
          let state;
          try {
            state = await updateState(store, current => apply(current, actorId, command, new Date()));
          } catch (error) {
            await store.deleteFile(attachment.id).catch(() => {});
            throw error;
          }
          return json(view(state, actorId), 201);
        }
        if (attachmentId && (method === 'GET' || method === 'HEAD')) {
          const attachment = fileInView((await store.load()).state, actorId, id, attachmentId);
          const file = await store.getFile(attachmentId);
          if (!file) throw new HttpError(404, 'Tệp đính kèm không còn trong kho lưu trữ.');
          if (method === 'HEAD' && file.body instanceof ReadableStream) await file.body.cancel();
          return new Response(method === 'HEAD' ? null : file.body, {
            headers: {
              'content-type': 'application/octet-stream', 'content-length': String(file.size),
              'content-disposition': disposition(attachment.name), 'cache-control': 'no-store',
              'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox",
            },
          });
        }
        if (attachmentId && method === 'DELETE') {
          const command = { type: 'task.detach', id, attachmentId };
          const state = await updateState(store, current => {
            fileInView(current, actorId, id, attachmentId);
            return apply(current, actorId, command, new Date());
          });
          await store.deleteFile(attachmentId).catch(error => console.error('Attachment cleanup failed', error.name));
          return json(view(state, actorId));
        }
      }

      return json({ error: 'Không tìm thấy chức năng này.' }, 404);
    } catch (error) {
      if (Number.isInteger(error.status) && error.status >= 400 && error.status < 500) {
        return json({ error: error.message }, error.status);
      }
      console.error(error);
      return json({ error: 'Hệ thống gặp lỗi. Vui lòng thử lại.' }, 500);
    }
  };
}
