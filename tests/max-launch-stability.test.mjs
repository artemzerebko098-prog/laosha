import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';

import { createApp } from '../server/index.js';
import { introSentences } from '../shared/lesson-flow.js';

const ROOT = process.cwd();

function listJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listJs(full));
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('no public/js or shared JS file uses regex lookbehind (iOS < 16.4 Safari compatibility)', () => {
  const files = [...listJs(path.join(ROOT, 'public/js')), ...listJs(path.join(ROOT, 'shared'))];
  assert.ok(files.length >= 40, 'expected >= 40 JS files');
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(!/\(\?<[=!]/.test(src), `lookbehind regex found in ${path.relative(ROOT, file)}`);
  }
});

test('introSentences splits sentences cleanly without regex lookbehind', () => {
  const parts = introSentences({
    sections: [{ type: 'lead', text: 'Привет! Как дела? Всё хорошо. Идём дальше.' }],
  });
  assert.deepEqual(parts, ['Привет!', 'Как дела?', 'Всё хорошо.']);
});

test('every static and dynamic import from public/js/app.js resolves to an existing file', () => {
  const importRe = /import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynRe = /import\(\s*['"]([^'"]+)['"]\s*\)/g;
  const visited = new Set();

  function resolve(fromRel, spec) {
    if (spec === '/vendor/hanzi-writer.js') {
      return path.join(ROOT, 'node_modules/hanzi-writer/dist/index.esm.js');
    }
    if (spec.startsWith('/shared/')) return path.join(ROOT, spec.slice(1));
    if (spec.startsWith('/js/')) return path.join(ROOT, 'public', spec.slice(1));
    if (spec.startsWith('.')) return path.resolve(path.dirname(fromRel), spec);
    return null;
  }

  function walk(absPath) {
    if (visited.has(absPath)) return;
    visited.add(absPath);
    assert.ok(fs.existsSync(absPath), `missing imported module: ${absPath}`);
    if (absPath.includes('node_modules')) return;
    const src = fs.readFileSync(absPath, 'utf8');
    for (const re of [importRe, dynRe]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(src)) !== null) {
        const next = resolve(absPath, m[1]);
        if (next) walk(next);
      }
    }
  }

  walk(path.join(ROOT, 'public/js/app.js'));
  assert.ok(visited.size >= 40, `expected >= 40 modules in graph, got ${visited.size}`);
});

test('sw.js uses laosha-shell-v24, cache:reload precache, and avoids 3.5s mixed-version fallback for JS modules', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /const CACHE = 'laosha-shell-v24'/);
  assert.match(sw, /cache:\s*'reload'/);
  assert.match(sw, /function isJsModule/);
  assert.match(sw, /networkFirstModule/);
  const shellBlock = sw.match(/const SHELL = \[([\s\S]*?)\];/)?.[1] || '';
  const shellUrls = [...shellBlock.matchAll(/'(\/[^']+)'/g)].map((m) => m[1]);
  assert.ok(shellUrls.length >= 60, `expected >= 60 SHELL entries, got ${shellUrls.length}`);
  for (const u of shellUrls) {
    const abs = u === '/'
      ? path.join(ROOT, 'public/index.html')
      : u.startsWith('/shared/')
        ? path.join(ROOT, u.slice(1))
        : path.join(ROOT, 'public', u.slice(1));
    assert.ok(fs.existsSync(abs), `SHELL entry missing on disk: ${u}`);
  }
});

test('index.html fallback preserves hash on retry and exposes __laoshaBoot diagnostics', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.ok(html.includes('__laoshaBoot'), 'index.html defines __laoshaBoot');
  assert.ok(html.includes('__laoshaRetry'), 'index.html defines __laoshaRetry');
  assert.ok(html.includes('location.reload()'), 'retry uses location.reload() to preserve #WebAppData');
  assert.ok(!html.includes('<a href="/"'), 'fallback must not use bare <a href="/"> that strips #WebAppData');
});

test('server serves /sw.js as no-store and /js/*, /shared/*, /css/* as no-cache with ETag/304', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-cache-'));
  const app = await createApp({ dataPath: path.join(dir, 'laosha.sqlite') });
  const server = http.createServer(app.handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const sw = await fetch(`http://127.0.0.1:${port}/sw.js`);
    assert.equal(sw.status, 200);
    assert.equal(sw.headers.get('cache-control'), 'no-store');

    for (const p of ['/js/app.js', '/shared/games-setup.js', '/css/app.css', '/index.html']) {
      const r1 = await fetch(`http://127.0.0.1:${port}${p}`);
      assert.equal(r1.status, 200, p);
      assert.equal(r1.headers.get('cache-control'), 'no-cache', p);
      const etag = r1.headers.get('etag');
      assert.ok(etag, `ETag expected for ${p}`);

      const r2 = await fetch(`http://127.0.0.1:${port}${p}`, { headers: { 'If-None-Match': etag } });
      assert.equal(r2.status, 304, `304 expected for ${p}`);
    }
  } finally {
    server.closeAllConnections?.();
    server.close();
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
