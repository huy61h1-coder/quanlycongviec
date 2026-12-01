import { createHash } from 'node:crypto';

const maxAttempts = 5;
const retryDelays = [15_000, 60_000, 4 * 60_000, 15 * 60_000];

export function createWebhook(db, { url, token, send = fetch }) {
  if (!url) return null;
  let endpoint;
  const headers = new Headers({ 'content-type': 'application/json' });
  try {
    endpoint = new URL(url);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.hash) throw new Error();
    if (token) headers.set('authorization', `Bearer ${token}`);
  } catch {
    console.warn('Webhook chưa bật. Hãy kiểm tra URL HTTPS và token.');
    return null;
  }

  db.exec(`CREATE TABLE IF NOT EXISTS webhook_events (
    id TEXT PRIMARY KEY, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS webhook_pending ON webhook_events (status, next_at)');
  const enqueue = db.prepare('INSERT OR IGNORE INTO webhook_events (id, body, next_at) VALUES (?, ?, ?)');
  const pending = db.prepare('SELECT id, body, attempts FROM webhook_events WHERE status = \'pending\' AND next_at <= ? AND attempts < ? ORDER BY next_at LIMIT 10');
  const claim = db.prepare('UPDATE webhook_events SET attempts = attempts + 1, next_at = ? WHERE id = ? AND status = \'pending\' AND attempts = ? AND next_at <= ?');
  const finish = db.prepare(`UPDATE webhook_events SET status = ?, next_at = ?,
    body = CASE WHEN ? = 'pending' THEN body ELSE '' END WHERE id = ? AND attempts = ?`);
  const cleanup = db.prepare('UPDATE webhook_events SET status = \'failed\', body = \'\' WHERE status = \'pending\' AND next_at <= ? AND attempts >= ?');
  let flushing = false;

  function add(type, key, task, state, now) {
    const eventId = createHash('sha256').update(JSON.stringify([type, task.id, key])).digest('hex');
    const department = state.departments.find(item => item.id === task.departmentId);
    const event = {
      eventId, type, occurredAt: new Date(now).toISOString(),
      task: { id: task.id, title: task.title, status: task.status, deadline: task.dueAt || null,
        department: department ? { id: department.id, name: department.name } : null,
        assigneeId: task.assigneeId || null },
    };
    enqueue.run(eventId, JSON.stringify(event), now);
  }

  return {
    assignments(previous, state, now = Date.now()) {
      const original = new Map(previous.tasks.map(task => [task.id, task]));
      for (const task of state.tasks) {
        const old = original.get(task.id);
        if (task.assigneeId && old?.assigneeId !== task.assigneeId) {
          add('task.assigned', [task.assigneeId, task.history?.at(-1)?.id || task.updatedAt], task, state, now);
        }
      }
    },
    overdue(state, now = Date.now()) {
      for (const task of state.tasks) {
        if (task.status !== 'done' && task.dueAt && Date.parse(task.dueAt) < now) {
          add('task.overdue', task.dueAt, task, state, now);
        }
      }
    },
    async flush() {
      if (flushing) return;
      flushing = true;
      try {
        const now = Date.now();
        cleanup.run(now, maxAttempts);
        for (const event of pending.all(now, maxAttempts)) {
          const started = Date.now();
          const attempt = event.attempts + 1;
          if (!claim.run(started + 60_000, event.id, event.attempts, started).changes) continue;
          const eventHeaders = new Headers(headers);
          eventHeaders.set('idempotency-key', event.id);
          let response;
          try {
            response = await send(endpoint, { method: 'POST', headers: eventHeaders, body: event.body,
              redirect: 'error', signal: AbortSignal.timeout(5_000) });
          } catch {
            // Leave the event eligible for retry after its backoff interval.
          }
          await response?.body?.cancel().catch(() => {});
          const status = response?.ok ? 'sent' : attempt >= maxAttempts ? 'failed' : 'pending';
          const retryAt = status === 'pending' ? Date.now() + retryDelays[attempt - 1] : 0;
          finish.run(status, retryAt, status, event.id, attempt);
        }
      } finally {
        flushing = false;
      }
    },
  };
}
