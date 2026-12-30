#!/usr/bin/env node
/**
 * Dependency-free Laosha autopost CLI.
 *
 *   AUTOPOST_ADMIN_TOKEN=... node scripts/autopost-cli.mjs status
 *   AUTOPOST_ADMIN_TOKEN=... node scripts/autopost-cli.mjs upload-media ./card.jpg
 *   AUTOPOST_ADMIN_TOKEN=... node scripts/autopost-cli.mjs upload-batch ./posts.json --media-dir ./media
 *   AUTOPOST_ADMIN_TOKEN=... node scripts/autopost-cli.mjs preflight
 *
 * Base URL defaults to https://app.laosha-cn.ru
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.AUTOPOST_BASE_URL || 'https://app.laosha-cn.ru').replace(/\/$/, '');
const TOKEN = process.env.AUTOPOST_ADMIN_TOKEN || '';

function usage() {
  console.log(`Usage:
  node scripts/autopost-cli.mjs status
  node scripts/autopost-cli.mjs queue
  node scripts/autopost-cli.mjs log
  node scripts/autopost-cli.mjs pause|resume|enable|disable|preflight
  node scripts/autopost-cli.mjs upload-media <file>
  node scripts/autopost-cli.mjs upload-batch <posts.json> [--media-dir <dir>]
  node scripts/autopost-cli.mjs cancel <post-id>
`);
}

async function api(pathname, { method = 'GET', body, headers = {}, raw = false } = {}) {
  if (!TOKEN) {
    console.error('AUTOPOST_ADMIN_TOKEN is not set');
    process.exit(1);
  }
  const res = await fetch(BASE + pathname, {
    method,
    headers: {
      Authorization: 'Bearer ' + TOKEN,
      ...(raw ? {} : body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: raw ? body : body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* keep text */ }
  if (!res.ok) {
    console.error(JSON.stringify({ status: res.status, data }, null, 2));
    process.exit(1);
  }
  console.log(typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  return data;
}

async function uploadMedia(file) {
  const name = path.basename(file);
  if (!TOKEN) {
    console.error('AUTOPOST_ADMIN_TOKEN is not set');
    process.exit(1);
  }
  const stat = fs.statSync(file);
  const res = await fetch(BASE + '/api/autopost/media/' + encodeURIComponent(name), {
    method: 'PUT',
    headers: {
      Authorization: 'Bearer ' + TOKEN,
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(stat.size),
    },
    body: fs.createReadStream(file),
    duplex: 'half',
  });
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* keep text */ }
  if (!res.ok) {
    console.error(JSON.stringify({ status: res.status, data }, null, 2));
    process.exit(1);
  }
  console.log(typeof data === 'string' ? data : JSON.stringify(data, null, 2));
}

async function uploadBatch(file, mediaDir) {
  const batch = JSON.parse(fs.readFileSync(file, 'utf8'));
  const posts = Array.isArray(batch.posts) ? batch.posts : [];
  const names = new Set(posts.map((post) => post.media).filter(Boolean));
  if (mediaDir) {
    for (const name of names) {
      const full = path.join(mediaDir, name);
      if (!fs.existsSync(full)) {
        console.error('Missing media file: ' + full);
        process.exit(1);
      }
      await uploadMedia(full);
    }
  }
  await api('/api/autopost/batch', { method: 'POST', body: batch.posts ? batch : { posts: batch } });
}

const [cmd, ...args] = process.argv.slice(2);
if (!cmd || cmd === '-h' || cmd === '--help') {
  usage();
  process.exit(cmd ? 0 : 1);
}

if (cmd === 'status') await api('/api/autopost/status');
else if (cmd === 'queue') await api('/api/autopost/queue');
else if (cmd === 'log') await api('/api/autopost/log');
else if (cmd === 'pause') await api('/api/autopost/pause', { method: 'POST', body: {} });
else if (cmd === 'resume') await api('/api/autopost/resume', { method: 'POST', body: {} });
else if (cmd === 'enable') await api('/api/autopost/enable', { method: 'POST', body: {} });
else if (cmd === 'disable') await api('/api/autopost/disable', { method: 'POST', body: {} });
else if (cmd === 'preflight') await api('/api/autopost/preflight', { method: 'POST', body: {} });
else if (cmd === 'upload-media') {
  if (!args[0]) { usage(); process.exit(1); }
  await uploadMedia(args[0]);
} else if (cmd === 'upload-batch') {
  if (!args[0]) { usage(); process.exit(1); }
  const dirFlag = args.indexOf('--media-dir');
  const mediaDir = dirFlag >= 0 ? args[dirFlag + 1] : '';
  await uploadBatch(args[0], mediaDir);
} else if (cmd === 'cancel') {
  if (!args[0]) { usage(); process.exit(1); }
  await api('/api/autopost/posts/' + encodeURIComponent(args[0]), { method: 'DELETE' });
} else {
  usage();
  process.exit(1);
}
