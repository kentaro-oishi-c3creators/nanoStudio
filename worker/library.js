const origin = 'https://kentaro-oishi-c3creators.github.io';
const limit = 1500000;

async function boundedText(request) {
  if (!request.body || Number(request.headers.get('Content-Length')) > limit) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0, contents = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return contents + decoder.decode();
    size += value.length;
    if (size > limit) { await reader.cancel(); return null; }
    contents += decoder.decode(value, { stream: true });
  }
}

export default {
  async fetch(request, env) {
    const caller = request.headers.get('Origin');
    if (caller && caller !== origin && !/^http:\/\/(localhost|127\.0\.0\.1):[0-9]+$/.test(caller)) return new Response(null, { status: 403 });
    const headers = {
      'Access-Control-Allow-Origin': caller || origin,
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Revision',
      'Access-Control-Expose-Headers': 'X-Revision',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
    };
    const respond = (body, status, revision) => new Response(body, {
      status, headers: revision === undefined ? headers : { ...headers, 'X-Revision': String(revision) },
    });
    if (request.method === 'OPTIONS') return respond(null, 204);
    if (new URL(request.url).pathname !== '/shelf') return respond(null, 404);
    const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization') || '')?.[1];
    if (!token) return respond(null, 401);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
    const id = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
    if (request.method === 'GET') {
      const shelf = await env.LIBRARY.prepare('SELECT revision, payload FROM shelves WHERE id = ?').bind(id).first();
      return shelf ? respond(shelf.payload, 200, shelf.revision) : respond(null, 204, 0);
    }
    if (request.method !== 'PUT') return respond(null, 405);
    const revision = Number(request.headers.get('X-Revision') ?? NaN);
    if (!Number.isSafeInteger(revision) || revision < 0) return respond(null, 400);
    const payload = await boundedText(request);
    if (!payload) return respond(null, 413);
    if (!/^[A-Za-z0-9+/]+=*$/.test(payload)) return respond(null, 400);
    const result = await (revision === 0
      ? env.LIBRARY.prepare('INSERT OR IGNORE INTO shelves (id, revision, payload) VALUES (?, 1, ?)').bind(id, payload)
      : env.LIBRARY.prepare('UPDATE shelves SET revision = revision + 1, payload = ? WHERE id = ? AND revision = ?').bind(payload, id, revision)
    ).run();
    return result.meta.changes === 1 ? respond(null, 204, revision + 1) : respond(null, 409);
  },
};
