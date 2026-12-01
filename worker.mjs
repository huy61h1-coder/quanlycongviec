import { seed } from './dist/domain.mjs';
import { assetResponse, createService, emailKey, json, newAdmin, updateState } from './service.mjs';

export function createHostedPlatform(env) {
  const db = env.DB?.withSession?.('first-primary') || env.DB;
  const write = (sql, ...args) => db.prepare(sql).bind(...args).run();

  const store = {
    async load() {
      const query = db.prepare('SELECT revision, body FROM workspace WHERE id = 1');
      let row = await query.first();
      if (!row) {
        await write('INSERT OR IGNORE INTO workspace (id, revision, body) VALUES (1, 0, ?)', JSON.stringify(seed(new Date(), false)));
        row = await query.first();
      }
      return { revision: row.revision, state: JSON.parse(row.body) };
    },
    async save(revision, state) {
      const response = await write('UPDATE workspace SET revision = revision + 1, body = ? WHERE id = 1 AND revision = ?', JSON.stringify(state), revision);
      return response.meta.changes === 1;
    },
    async putFile(id, body) {
      await env.BUCKET.put(id, body);
    },
    async getFile(id) {
      const file = await env.BUCKET.get(id);
      return file ? { body: file.body, size: file.size } : null;
    },
    async deleteFile(id) {
      await env.BUCKET.delete(id);
    },
  };

  return {
    store,
    async session(request) {
      const identity = request.headers.get('oai-authenticated-user-id');
      const email = emailKey(request.headers.get('oai-authenticated-user-email'));
      const base = { mode: 'sites', actor: null, needsSetup: false };
      if (!identity || !email) return { ...base, signInRequired: true };
      let name = request.headers.get('oai-authenticated-user-full-name') || email.split('@')[0];
      if (request.headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
        try { name = decodeURIComponent(name); } catch { name = email.split('@')[0]; }
      }

      // The owner-only Sites policy authorizes the first signed-in request to initialize the workspace.
      const state = await updateState(store, current => {
        if (!current.people.length) {
          const owner = newAdmin(name, email);
          return { ...current, people: [owner], hostedIdentities: { [owner.id]: identity } };
        }
        const person = current.people.find(item => emailKey(item.email) === email);
        if (!person || current.hostedIdentities?.[person.id]) return current;
        return { ...current, hostedIdentities: { ...current.hostedIdentities, [person.id]: identity } };
      });
      const actor = state.people.find(person => emailKey(person.email) === email && state.hostedIdentities?.[person.id] === identity) || null;
      return { ...base, actor, inviteRequired: !actor };
    },
  };
}

export function createHostedWorker(bundledAssets) {
  function assets(request, pathname) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Phương thức không hợp lệ.' }, 405);
    const path = pathname === '/' ? '/index.html' : pathname;
    if (!Object.hasOwn(bundledAssets, path)) return json({ error: 'Không tìm thấy trang.' }, 404);
    const [kind, data] = bundledAssets[path];
    const body = kind === 'text' ? data : Uint8Array.from(atob(data), char => char.charCodeAt(0));
    return assetResponse(body, path, request);
  }

  return {
    fetch(request, env) {
      const path = new URL(request.url).pathname;
      if (!path.startsWith('/api/')) return assets(request, path);
      if (!env.DB) return json({ error: 'Chưa kết nối kho dữ liệu.' }, 503);
      return createService(createHostedPlatform(env), assets)(request);
    },
  };
}
