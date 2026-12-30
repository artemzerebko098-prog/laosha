import fs from 'node:fs';
import path from 'node:path';
import { isSafeMediaName, mediaKindFromName, tokensEqual } from './util.js';
import { PHOTO_MAX_BYTES, VIDEO_MAX_BYTES } from './validate.js';

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function bearer(req) {
  const header = String(req.headers.authorization || '');
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return String(req.headers['x-autopost-token'] || '').trim();
}

function readJson(req, limit = 2_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('Invalid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function saveUpload(req, dest, limit) {
  return new Promise((resolve, reject) => {
    const tmp = dest + '.uploading';
    const out = fs.createWriteStream(tmp);
    let size = 0;
    let failed = false;
    function fail(error) {
      if (failed) return;
      failed = true;
      out.destroy();
      fs.unlink(tmp, () => reject(error));
    }
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        fail(Object.assign(new Error('Media file is too large'), { status: 413 }));
        req.destroy();
      }
    });
    req.pipe(out);
    out.on('finish', () => {
      if (failed) return;
      if (size <= 0) {
        fs.unlink(tmp, () => reject(Object.assign(new Error('Empty media upload'), { status: 400 })));
        return;
      }
      fs.rename(tmp, dest, (error) => (error ? reject(error) : resolve({ size })));
    });
    out.on('error', fail);
    req.on('error', fail);
  });
}

export function createAutopostHttp(engine) {
  return async function handle(req, res, url) {
    try {
      if (!engine?.apiEnabled()) {
        return send(res, 404, { error: 'Not found' });
      }
      if (!engine.store) {
        return send(res, 503, { error: 'Autopost storage is unavailable' });
      }
      if (!tokensEqual(bearer(req), String(engine.config.adminToken).trim())) {
        return send(res, 401, { error: 'Unauthorized' });
      }

      const method = req.method || 'GET';
      const pathname = url.pathname;

      if (method === 'GET' && pathname === '/api/autopost/status') {
        return send(res, 200, engine.status());
      }
      if (method === 'GET' && pathname === '/api/autopost/queue') {
        return send(res, 200, { posts: engine.listQueue(), ...engine.status() });
      }
      if (method === 'GET' && pathname === '/api/autopost/log') {
        const limit = Number(url.searchParams.get('limit') || 200);
        return send(res, 200, { entries: engine.listLog(limit) });
      }
      if (method === 'POST' && pathname === '/api/autopost/pause') {
        engine.setPaused(true);
        return send(res, 200, engine.status());
      }
      if (method === 'POST' && pathname === '/api/autopost/resume') {
        engine.setPaused(false);
        return send(res, 200, engine.status());
      }
      if (method === 'POST' && pathname === '/api/autopost/enable') {
        engine.setEnabled(true);
        return send(res, 200, engine.status());
      }
      if (method === 'POST' && pathname === '/api/autopost/disable') {
        engine.setEnabled(false);
        return send(res, 200, engine.status());
      }
      if (method === 'POST' && pathname === '/api/autopost/preflight') {
        const result = await engine.preflight();
        return send(res, result.ok ? 200 : 502, result);
      }
      if (method === 'POST' && pathname === '/api/autopost/batch') {
        const body = await readJson(req);
        const result = engine.upsertBatch(body);
        return send(res, result.ok ? 200 : 400, result);
      }
      if (method === 'PUT' && pathname.startsWith('/api/autopost/posts/')) {
        const id = decodeURIComponent(pathname.slice('/api/autopost/posts/'.length));
        const body = await readJson(req);
        if (!body.id) body.id = id;
        if (body.id !== id) return send(res, 400, { error: 'post id mismatch' });
        const result = engine.upsertOne(body);
        return send(res, result.ok ? 200 : 400, result);
      }
      if (method === 'DELETE' && pathname.startsWith('/api/autopost/posts/')) {
        const id = decodeURIComponent(pathname.slice('/api/autopost/posts/'.length));
        const result = engine.cancelPost(id);
        return send(res, result.ok ? 200 : 400, result);
      }
      if ((method === 'PUT' || method === 'POST') && pathname.startsWith('/api/autopost/media/')) {
        const name = decodeURIComponent(pathname.slice('/api/autopost/media/'.length));
        if (!isSafeMediaName(name) || name.includes('/') || name.includes('\\')) {
          return send(res, 400, { error: 'Invalid media filename' });
        }
        const kind = mediaKindFromName(name);
        if (!kind) return send(res, 400, { error: 'Media must be .jpg, .jpeg, .png or .mp4' });
        const dest = engine.store.mediaPath(name);
        const resolved = path.resolve(dest);
        if (!resolved.startsWith(path.resolve(engine.store.mediaDir) + path.sep)) {
          return send(res, 400, { error: 'Invalid media filename' });
        }
        const limit = kind === 'video' ? VIDEO_MAX_BYTES : PHOTO_MAX_BYTES;
        const saved = await saveUpload(req, resolved, limit);
        return send(res, 200, { ok: true, name, bytes: saved.size });
      }
      if (method === 'GET' && pathname.startsWith('/api/autopost/media/')) {
        return send(res, 404, { error: 'Media is not publicly served' });
      }

      return send(res, 404, { error: 'Not found' });
    } catch (error) {
      const status = error.status || 500;
      return send(res, status, { error: error.message || 'Autopost error' });
    }
  };
}
