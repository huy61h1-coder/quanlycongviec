import { apply, seed, tick, view } from './domain.js?v=0720d842eb11';

const namespace = 'nhip-viec-demo:' + new URL('.', import.meta.url).pathname;
const personKey = namespace + 'persona';
const fileLimit = 8 * 1024 * 1024;
let opened;
let currentPersona;

function failure(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function storageFailure(error) {
  if (error?.name === 'QuotaExceededError') {
    return failure('Bộ nhớ trình duyệt đã đầy. Hãy gỡ bớt tệp đính kèm.', 507);
  }
  return failure('Không truy cập được dữ liệu trải nghiệm trong trình duyệt. Vui lòng kiểm tra cài đặt lưu trữ.', 503);
}

function database() {
  if (opened) return opened;
  opened = new Promise((resolve, reject) => {
    const backend = globalThis.indexedDB;
    if (!backend) {
      reject(storageFailure());
      return;
    }
    const request = backend.open(namespace, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('workspace');
      request.result.createObjectStore('files');
    };
    request.onerror = () => reject(storageFailure(request.error));
    request.onblocked = () => reject(failure('Hãy đóng các tab Nhịp Việc khác và thử lại.', 409));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        opened = undefined;
      };
      db.onclose = () => { opened = undefined; };
      resolve(db);
    };
  }).catch(error => {
    opened = undefined;
    throw error.status ? error : storageFailure(error);
  });
  return opened;
}

function actorOf(state) {
  let id = currentPersona;
  if (!id) {
    try { id = globalThis.sessionStorage.getItem(personKey); } catch {}
  }
  return state.people.find(person => person.id === id) || state.people.find(person => person.role === 'admin');
}

function choosePersona(id) {
  currentPersona = id;
  try { globalThis.sessionStorage.setItem(personKey, id); } catch {}
}

function session(state, actor = actorOf(state)) {
  return { mode: 'demo', actor, needsSetup: false, personas: state.people };
}

async function withWorkspace(operation) {
  const db = await database();
  return new Promise((resolve, reject) => {
    let transaction;
    try {
      transaction = db.transaction(['workspace', 'files'], 'readwrite');
    } catch (error) {
      reject(storageFailure(error));
      return;
    }
    const workspace = transaction.objectStore('workspace');
    const files = transaction.objectStore('files');
    const read = workspace.get('current');
    let result;
    let error;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(error || storageFailure(transaction.error));
    read.onsuccess = () => {
      try {
        const stored = read.result;
        const now = new Date();
        const state = stored || seed(now);
        const reply = operation(state, files, now);
        const next = reply.state || state;
        if (next !== stored) workspace.put(next, 'current');
        if (reply.request) {
          reply.request.onsuccess = () => { result = reply.request.result; };
        } else {
          result = reply.result;
        }
      } catch (caught) {
        error = caught.status ? caught : storageFailure(caught);
        transaction.abort();
      }
    };
  });
}

function attachmentSource(files) {
  const file = files?.get('file');
  if (!(file instanceof Blob) || file.size === 0) {
    throw failure('Vui lòng chọn tệp có nội dung.');
  }
  if (file.size > fileLimit) throw failure('Mỗi tệp đính kèm tối đa 8 MB.', 413);
  const cleaned = String(file.name || '').replace(/[\p{Cc}\\/]/gu, '_');
  const name = Array.from(cleaned).slice(0, 160).join('') || 'tep-dinh-kem';
  return {
    file,
    metadata: { id: crypto.randomUUID(), name, size: file.size, type: file.type || 'application/octet-stream' },
  };
}

export async function demoApi(path, { method = 'GET', payload, files } = {}) {
  const attachmentPath = path.match(/^tasks\/([\w-]+)\/attachments(?:\/([\w-]+))?$/);
  if (attachmentPath?.[2] && method === 'GET') return demoAttachment(attachmentPath[1], attachmentPath[2]);
  const upload = attachmentPath && !attachmentPath[2] && method === 'POST' ? attachmentSource(files) : null;
  const result = await withWorkspace((state, blobs, now) => {
    if (path === 'session' && method === 'GET') return { result: session(state) };
    if (path === 'persona' && method === 'POST') {
      const selected = state.people.find(person => person.id === payload?.id);
      if (!selected) throw failure('Không tìm thấy tài khoản trải nghiệm.', 404);
      return { result: session(state, selected) };
    }

    const actorId = actorOf(state)?.id;
    if (!actorId) throw failure('Không tìm thấy tài khoản trải nghiệm.', 401);
    const current = tick(state, now);
    if (path === 'state' && method === 'GET') return { state: current, result: view(current, actorId) };
    if (path === 'command' && method === 'POST') {
      if (!payload || typeof payload !== 'object') throw failure('Dữ liệu không hợp lệ.');
      if (payload.type === 'task.attach' || payload.type === 'task.detach') {
        throw failure('Vui lòng dùng chức năng tải tệp trong công việc.');
      }
      const next = apply(current, actorId, payload, now);
      return { state: next, result: view(next, actorId) };
    }

    const [, id, attachmentId] = attachmentPath || [];
    if (upload) {
      const next = apply(current, actorId, { type: 'task.attach', id, attachment: upload.metadata }, now);
      blobs.add(upload.file, upload.metadata.id);
      return { state: next, result: view(next, actorId) };
    }
    if (attachmentId && method === 'DELETE') {
      const next = apply(current, actorId, { type: 'task.detach', id, attachmentId }, now);
      blobs.delete(attachmentId);
      return { state: next, result: view(next, actorId) };
    }
    throw failure('Không tìm thấy chức năng này.', 404);
  });
  if (path === 'persona' && method === 'POST') choosePersona(result.actor.id);
  return result;
}

export async function demoAttachment(taskId, attachmentId) {
  const blob = await withWorkspace((state, blobs) => {
    const person = actorOf(state);
    if (!person) throw failure('Không tìm thấy tài khoản trải nghiệm.', 401);
    const task = view(state, person.id).tasks.find(item => item.id === taskId);
    if (!task?.attachments.some(item => item.id === attachmentId)) {
      throw failure('Không tìm thấy tệp đính kèm.', 404);
    }
    return { request: blobs.get(attachmentId) };
  });
  if (!blob) throw failure('Tệp đính kèm không còn trong bộ nhớ trình duyệt.', 404);
  return blob;
}
