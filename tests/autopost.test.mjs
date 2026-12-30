import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../server/index.js';
import { slotInstantMs } from '../server/autopost/util.js';
import { validateHtml, validatePost } from '../server/autopost/validate.js';

const ADMIN = 'autopost-admin-secret-token';
const TG_TOKEN = '123456:TESTTOKENVALUE';
const MAX_TOKEN = 'max-test-token-value';

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function startTelegramMock(state) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    state.calls.push({ method: req.method, path: url.pathname, raw: raw.toString('utf8').slice(0, 200) });
    if (state.resetOnSend && /\/send(Message|Photo|Video|Poll)$/.test(url.pathname)) {
      req.socket.destroy();
      return;
    }
    if (state.failStatus && /\/send(Message|Photo|Video|Poll)$/.test(url.pathname)) {
      json(res, state.failStatus, { ok: false, error_code: state.failStatus, description: 'telegram fail ' + state.failStatus });
      return;
    }
    if (state.fail) {
      json(res, 500, { ok: false, description: 'telegram down' });
      return;
    }
    if (url.pathname.endsWith('/getMe')) return json(res, 200, { ok: true, result: { id: 1, username: 'laosha_bot' } });
    if (url.pathname.endsWith('/getChat')) return json(res, 200, { ok: true, result: { id: -1005802599331, username: 'laosha_cn', type: 'channel' } });
    if (url.pathname.endsWith('/getChatMember')) {
      if (state.cannotPost) {
        return json(res, 200, { ok: true, result: { status: 'member', user: { id: 1, is_bot: true } } });
      }
      return json(res, 200, { ok: true, result: { status: 'administrator', can_post_messages: true, user: { id: 1, is_bot: true } } });
    }
    state.sent += 1;
    const messageId = 100 + state.sent;
    json(res, 200, {
      ok: true,
      result: {
        message_id: messageId,
        chat: { username: 'laosha_cn' },
        poll: url.pathname.endsWith('/sendPoll') ? { id: 'poll-' + messageId } : undefined,
      },
    });
  });
  const port = await listen(server);
  return { server, base: 'http://127.0.0.1:' + port };
}

async function startMaxMock(state) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    state.calls.push({ method: req.method, path: url.pathname + url.search });
    if (state.resetOnSend && req.method === 'POST' && url.pathname === '/messages') {
      req.socket.destroy();
      return;
    }
    if (state.failStatus) {
      json(res, state.failStatus, { code: 'fail', message: 'max fail ' + state.failStatus });
      return;
    }
    if (state.fail) {
      json(res, 500, { code: 'unavailable', message: 'max down' });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/me') return json(res, 200, { user_id: 1, username: 'id280123631588_bot' });
    if (req.method === 'GET' && url.pathname.startsWith('/chats/')) return json(res, 200, { chat_id: -82677652718851, title: 'Лаоша', status: 'active', type: 'channel' });
    if (req.method === 'GET' && url.pathname === '/messages') return json(res, 200, { messages: state.messages });
    if (req.method === 'POST' && url.pathname === '/uploads') {
      const type = url.searchParams.get('type');
      return json(res, 200, { url: 'http://127.0.0.1:' + server.address().port + '/upload-target/' + type });
    }
    if (req.method === 'POST' && url.pathname.startsWith('/upload-target/')) {
      return json(res, 200, { token: 'media-token' });
    }
    if (req.method === 'POST' && url.pathname === '/messages') {
      if (state.notReadyOnce) {
        state.notReadyOnce = false;
        return json(res, 400, { code: 'attachment.not.ready', message: 'not ready' });
      }
      state.sent += 1;
      const body = JSON.parse(raw.toString('utf8') || '{}');
      const mid = 'mid.' + state.sent;
      const message = { body: { mid, text: body.text }, url: 'https://max.ru/channel_Laosha_cn/' + mid, timestamp: Date.now() };
      state.messages.unshift(message);
      state.lastBody = body;
      return json(res, 200, { message });
    }
    json(res, 404, { message: 'no route' });
  });
  const port = await listen(server);
  return { server, base: 'http://127.0.0.1:' + port };
}

async function setup(t, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-autopost-'));
  const tgState = { calls: [], sent: 0, fail: false, failStatus: 0, resetOnSend: false, cannotPost: false };
  const maxState = { calls: [], sent: 0, fail: false, failStatus: 0, resetOnSend: false, messages: [], lastBody: null, notReadyOnce: false };
  const tg = extra.telegramMock === false ? null : await startTelegramMock(tgState);
  const mx = extra.maxMock === false ? null : await startMaxMock(maxState);
  const clock = { now: extra.now ?? slotInstantMs('2026-12-31', '09:00') };
  const app = await createApp({
    dataPath: path.join(dir, 'test.sqlite'),
    botToken: TG_TOKEN,
    maxBotToken: MAX_TOKEN,
    autopost: {
      dataDir: path.join(dir, 'autopost'),
      adminToken: extra.adminToken === undefined ? ADMIN : extra.adminToken,
      telegramApiBase: extra.telegramApiBase || tg?.base,
      maxApiBase: extra.maxApiBase || mx?.base,
      envEnabled: extra.envEnabled ?? false,
      now: () => clock.now,
      lateWindowMs: extra.lateWindowMs ?? 2 * 60 * 60 * 1000,
      imagePauseMs: 0,
      videoPauseMs: 0,
      retryDelays: [0, 0, 0, 0, 0, 0],
      tickMs: 60_000,
      logger: { log() {}, warn() {}, error() {} },
    },
  });
  const server = http.createServer(app.handle);
  const port = await listen(server);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    tg?.server.close();
    mx?.server.close();
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  async function api(pathname, { method = 'GET', token = ADMIN, body, raw, headers = {} } = {}) {
    const res = await fetch('http://127.0.0.1:' + port + pathname, {
      method,
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body && !raw ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: raw ? body : body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch { /* keep */ }
    return { status: res.status, data, text };
  }

  return { app, dir, api, clock, tgState, maxState, port };
}

function textPost(overrides = {}) {
  return {
    id: '2026-12-31-0900',
    date: '2026-12-31',
    slot: '09:00',
    kind: 'text',
    rubric: 'Иероглиф дня',
    topic: '家',
    text: '<b>В китайском «дом» — это крыша</b>\n\n<code>家 · jiā</code>',
    ...overrides,
  };
}

test('HTML validator accepts the channel subset and rejects unsafe markup', () => {
  assert.equal(validateHtml('<b>ok</b> <code>家</code> <a href="https://example.com">x</a>'), null);
  assert.match(validateHtml('<script>x</script>'), /unsupported/);
  assert.match(validateHtml('<b>oops'), /unclosed/);
  assert.match(validateHtml('1 < 2'), /unescaped/);
});

test('autopost API is disabled when AUTOPOST_ADMIN_TOKEN is unset', async (t) => {
  const x = await setup(t, { adminToken: '' });
  const res = await x.api('/api/autopost/status', { token: ADMIN });
  assert.equal(res.status, 404);
  const health = await fetch('http://127.0.0.1:' + x.port + '/api/health');
  assert.equal(health.status, 200);
});

test('autopost API rejects missing and wrong tokens', async (t) => {
  const x = await setup(t);
  assert.equal((await x.api('/api/autopost/status', { token: '' })).status, 401);
  assert.equal((await x.api('/api/autopost/status', { token: 'wrong-token' })).status, 401);
  const ok = await x.api('/api/autopost/status');
  assert.equal(ok.status, 200);
  assert.equal(ok.data.sending, false);
  assert.equal(ok.text.includes(ADMIN), false);
  assert.equal(ok.text.includes(TG_TOKEN), false);
});

test('batch validation rejects missing media, long captions, bad polls and HTML', async (t) => {
  const x = await setup(t);
  const missing = await x.api('/api/autopost/batch', {
    method: 'POST',
    body: { posts: [textPost({ kind: 'photo', media: 'card.jpg', text: '<b>caption</b>' })] },
  });
  assert.equal(missing.status, 400);
  assert.match(JSON.stringify(missing.data), /missing/);

  const longCaption = '<b>' + 'я'.repeat(1100) + '</b>';
  const caption = await x.api('/api/autopost/batch', {
    method: 'POST',
    body: { posts: [textPost({ kind: 'photo', media: 'card.jpg', text: longCaption })] },
  });
  assert.equal(caption.status, 400);

  const quiz = await x.api('/api/autopost/batch', {
    method: 'POST',
    body: {
      posts: [textPost({
        kind: 'quiz',
        text: '',
        text_max: '<b>quiz</b>',
        quiz: { question: 'Q?', options: ['only-one'], correct: 0 },
      })],
    },
  });
  assert.equal(quiz.status, 400);

  const html = await x.api('/api/autopost/batch', {
    method: 'POST',
    body: { posts: [textPost({ text: '<div>nope</div>' })] },
  });
  assert.equal(html.status, 400);
});

test('media upload rejects path traversal and does not serve files publicly', async (t) => {
  const x = await setup(t);
  const traversal = await x.api('/api/autopost/media/' + encodeURIComponent('../secret.jpg'), {
    method: 'PUT',
    raw: true,
    body: Buffer.from('abc'),
  });
  assert.equal(traversal.status, 400);
  const uploaded = await x.api('/api/autopost/media/card.jpg', {
    method: 'PUT',
    raw: true,
    body: Buffer.from('jpeg-bytes'),
  });
  assert.equal(uploaded.status, 200);
  const publicGet = await fetch('http://127.0.0.1:' + x.port + '/api/autopost/media/card.jpg');
  assert.equal(publicGet.status, 401);
  const site = await fetch('http://127.0.0.1:' + x.port + '/autopost/media/card.jpg');
  assert.notEqual(site.headers.get('content-type'), 'image/jpeg');
});

test('publisher stays off by default and preflight does not post', async (t) => {
  const x = await setup(t);
  await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost()] } });
  await x.app.autopost.tick();
  assert.equal(x.tgState.sent, 0);
  assert.equal(x.maxState.sent, 0);
  const pre = await x.api('/api/autopost/preflight', { method: 'POST', body: {} });
  assert.equal(pre.status, 200);
  assert.equal(pre.data.ok, true);
  assert.equal(x.tgState.sent, 0);
  assert.equal(x.maxState.sent, 0);
});

test('enabled publisher sends a due post to both channels and records ids', async (t) => {
  const x = await setup(t);
  await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost({ app_button: true })] } });
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  await x.app.autopost.tick();
  assert.equal(x.tgState.sent, 1);
  assert.equal(x.maxState.sent, 1);
  const queue = await x.api('/api/autopost/queue');
  const post = queue.data.posts.find((row) => row.id === '2026-12-31-0900');
  assert.equal(post.status, 'published');
  assert.equal(post.channels.telegram.messageId, 101);
  assert.match(post.channels.telegram.url, /t\.me\/laosha_cn\/101/);
  assert.equal(post.channels.max.mid, 'mid.1');
  assert.equal(x.maxState.lastBody.attachments[0].payload.buttons[0][0].type, 'open_app');
});

test('re-uploading the same batch is idempotent and never republishes', async (t) => {
  const x = await setup(t);
  const batch = { posts: [textPost()] };
  await x.api('/api/autopost/batch', { method: 'POST', body: batch });
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  await x.app.autopost.tick();
  const again = await x.api('/api/autopost/batch', { method: 'POST', body: batch });
  assert.equal(again.status, 200);
  await x.app.autopost.tick();
  assert.equal(x.tgState.sent, 1);
  assert.equal(x.maxState.sent, 1);
});

test('partial channel failure retries only the failed channel', async (t) => {
  const x = await setup(t);
  await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost()] } });
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  x.maxState.failStatus = 429;
  await x.app.autopost.tick();
  assert.equal(x.tgState.sent, 1);
  assert.equal(x.maxState.sent, 0);
  x.maxState.failStatus = 0;
  x.clock.now += 31_000;
  await x.app.autopost.tick();
  assert.equal(x.tgState.sent, 1);
  assert.equal(x.maxState.sent, 1);
});

test('restart recovers a sending MAX post by listing recent channel messages', async (t) => {
  const x = await setup(t);
  await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost()] } });
  const record = x.app.autopost.engine.store.getPost('2026-12-31-0900');
  record.channels.max.status = 'sending';
  record.channels.max.sendingAt = x.clock.now;
  record.channels.telegram.status = 'sent';
  record.channels.telegram.messageId = 7;
  x.app.autopost.engine.store.savePost(record);
  x.maxState.messages = [{
    body: { mid: 'mid.recovered', text: textPost().text },
    url: 'https://max.ru/channel_Laosha_cn/recovered',
    timestamp: x.clock.now,
  }];
  await x.app.autopost.engine.recoverAll();
  const recovered = x.app.autopost.engine.store.getPost('2026-12-31-0900');
  assert.equal(recovered.channels.max.status, 'sent');
  assert.equal(recovered.channels.max.mid, 'mid.recovered');
});

test('ambiguous Telegram send after restart is marked for review, not resent', async (t) => {
  const x = await setup(t);
  await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost()] } });
  const record = x.app.autopost.engine.store.getPost('2026-12-31-0900');
  record.channels.telegram.status = 'sending';
  record.channels.telegram.sendingAt = x.clock.now;
  x.app.autopost.engine.store.savePost(record);
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  await x.app.autopost.tick();
  const after = x.app.autopost.engine.store.getPost('2026-12-31-0900');
  assert.equal(after.channels.telegram.status, 'review');
  assert.equal(x.tgState.sent, 0);
});

test('posts older than the late window are marked missed instead of flooding', async (t) => {
  const x = await setup(t, { now: slotInstantMs('2026-12-31', '09:00') + 3 * 60 * 60 * 1000 });
  await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost()] } });
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  await x.app.autopost.tick();
  assert.equal(x.tgState.sent, 0);
  const post = x.app.autopost.engine.store.getPost('2026-12-31-0900');
  assert.equal(post.channels.telegram.status, 'missed');
  assert.equal(post.channels.max.status, 'missed');
});

test('photo, video, quiz and MAX not-ready retry follow the working publisher', async (t) => {
  const x = await setup(t);
  await x.api('/api/autopost/media/card.jpg', { method: 'PUT', raw: true, body: Buffer.from('jpeg') });
  await x.api('/api/autopost/media/clip.mp4', { method: 'PUT', raw: true, body: Buffer.from('mp4-bytes') });
  x.maxState.notReadyOnce = true;
  const posts = [
    textPost({ id: 'p-photo', kind: 'photo', media: 'card.jpg', text: '<b>Фото</b>' }),
    textPost({ id: 'p-video', slot: '13:00', kind: 'video', media: 'clip.mp4', text: '<b>Видео</b>' }),
    textPost({
      id: 'p-quiz',
      slot: '21:00',
      kind: 'quiz',
      text: '',
      text_max: '<b>Вечерний квиз</b>',
      quiz: {
        question: 'Что значит мамахуху?',
        options: ['Быстро', 'Так себе', 'Смело'],
        correct: 1,
        explanation: 'Верно',
      },
    }),
  ];
  const loaded = await x.api('/api/autopost/batch', { method: 'POST', body: { posts } });
  assert.equal(loaded.status, 200, JSON.stringify(loaded.data));
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  await x.app.autopost.tick();
  x.clock.now = slotInstantMs('2026-12-31', '13:00');
  await x.app.autopost.tick();
  x.clock.now = slotInstantMs('2026-12-31', '21:00');
  await x.app.autopost.tick();
  assert.equal(x.tgState.sent, 3);
  assert.equal(x.maxState.sent, 3);
  const quiz = x.app.autopost.engine.store.getPost('p-quiz');
  assert.equal(quiz.channels.telegram.pollId, 'poll-103');
});

test('pause stops sending and stock reports remaining days', async (t) => {
  const x = await setup(t, { now: slotInstantMs('2026-12-30', '08:00') });
  await x.api('/api/autopost/batch', {
    method: 'POST',
    body: {
      posts: [
        textPost({ id: 'a', date: '2026-12-31', slot: '09:00' }),
        textPost({ id: 'b', date: '2026-12-31', slot: '13:00' }),
        textPost({ id: 'c', date: '2026-12-31', slot: '17:00' }),
        textPost({ id: 'd', date: '2026-12-31', slot: '21:00' }),
      ],
    },
  });
  const status = await x.api('/api/autopost/status');
  assert.equal(status.data.queuedPosts, 4);
  assert.equal(status.data.stockDays, 1);
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  await x.api('/api/autopost/pause', { method: 'POST', body: {} });
  x.clock.now = slotInstantMs('2026-12-31', '09:00');
  await x.app.autopost.tick();
  assert.equal(x.tgState.sent, 0);
});

test('validatePost accepts extra metadata fields from FORMAT.md', () => {
  const result = validatePost(textPost({ extra_note: 'ok', hanzi: '家' }), { requireMedia: false });
  assert.equal(result.ok, true);
});

test('connection reset during Telegram send is ambiguous and is not retried', async (t) => {
  const x = await setup(t);
  await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost()] } });
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  x.tgState.resetOnSend = true;
  await x.app.autopost.tick();
  const post = x.app.autopost.engine.store.getPost('2026-12-31-0900');
  assert.equal(post.channels.telegram.status, 'review');
  x.tgState.resetOnSend = false;
  x.clock.now += 31_000;
  await x.app.autopost.tick();
  assert.equal(x.tgState.sent, 0);
  assert.equal(x.app.autopost.engine.store.getPost('2026-12-31-0900').channels.telegram.status, 'review');
});

test('Telegram gateway 502 is treated as ambiguous, 429 is retried', async (t) => {
  const x = await setup(t);
  await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost()] } });
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  x.tgState.failStatus = 502;
  await x.app.autopost.tick();
  assert.equal(x.app.autopost.engine.store.getPost('2026-12-31-0900').channels.telegram.status, 'review');
  assert.equal(x.tgState.sent, 0);

  const y = await setup(t);
  await y.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost({ id: 'retry-429' })] } });
  await y.api('/api/autopost/enable', { method: 'POST', body: {} });
  y.tgState.failStatus = 429;
  await y.app.autopost.tick();
  assert.equal(y.app.autopost.engine.store.getPost('retry-429').channels.telegram.status, 'failed');
  y.tgState.failStatus = 0;
  y.clock.now += 31_000;
  await y.app.autopost.tick();
  assert.equal(y.tgState.sent, 1);
});

test('connection refused before Telegram send is retried', async (t) => {
  const x = await setup(t, { telegramApiBase: 'http://127.0.0.1:59999' });
  await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost()] } });
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  await x.app.autopost.tick();
  const post = x.app.autopost.engine.store.getPost('2026-12-31-0900');
  assert.equal(post.channels.telegram.status, 'failed');
});

test('MAX gateway 502 reconciles or goes to review instead of retrying blindly', async (t) => {
  const x = await setup(t);
  await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost()] } });
  await x.api('/api/autopost/enable', { method: 'POST', body: {} });
  x.maxState.failStatus = 502;
  await x.app.autopost.tick();
  const post = x.app.autopost.engine.store.getPost('2026-12-31-0900');
  assert.equal(post.channels.telegram.status, 'sent');
  assert.equal(post.channels.max.status, 'review');
  x.maxState.failStatus = 0;
  x.clock.now += 31_000;
  await x.app.autopost.tick();
  assert.equal(x.maxState.sent, 0);
});

test('Telegram preflight fails when the bot cannot post in the channel', async (t) => {
  const x = await setup(t);
  x.tgState.cannotPost = true;
  const pre = await x.api('/api/autopost/preflight', { method: 'POST', body: {} });
  assert.equal(pre.status, 502);
  assert.equal(pre.data.ok, false);
  assert.match(pre.data.telegram.error, /cannot post/);
  assert.equal(x.tgState.sent, 0);
});

test('a second active post for the same date and slot is rejected', async (t) => {
  const x = await setup(t);
  const first = await x.api('/api/autopost/batch', { method: 'POST', body: { posts: [textPost()] } });
  assert.equal(first.status, 200);
  const second = await x.api('/api/autopost/batch', {
    method: 'POST',
    body: { posts: [textPost({ id: 'other-id-same-slot' })] },
  });
  assert.equal(second.status, 400);
  assert.match(JSON.stringify(second.data), /already has active post/);

  const batchDup = await x.api('/api/autopost/batch', {
    method: 'POST',
    body: {
      posts: [
        textPost({ id: 'slot-a', date: '2027-01-01', slot: '13:00' }),
        textPost({ id: 'slot-b', date: '2027-01-01', slot: '13:00' }),
      ],
    },
  });
  assert.equal(batchDup.status, 400);

  await x.api('/api/autopost/posts/2026-12-31-0900', { method: 'DELETE' });
  const reused = await x.api('/api/autopost/batch', {
    method: 'POST',
    body: { posts: [textPost({ id: 'other-id-same-slot' })] },
  });
  assert.equal(reused.status, 200);
});

test('existing stored queue without slot uniqueness still loads', async (t) => {
  const x = await setup(t);
  const queueFile = x.app.autopost.engine.store.queueFile;
  const post = {
    ...textPost(),
    contentHash: 'abc',
    status: 'queued',
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
    channels: {
      telegram: { status: 'pending', attempts: 0, nextRetryAt: 0, sendingAt: 0, messageId: null, pollId: null, mid: null, url: null, error: null, fingerprint: null },
      max: { status: 'pending', attempts: 0, nextRetryAt: 0, sendingAt: 0, messageId: null, pollId: null, mid: null, url: null, error: null, fingerprint: null },
    },
  };
  fs.writeFileSync(queueFile, JSON.stringify({
    posts: {
      'legacy-a': { ...post, id: 'legacy-a' },
      'legacy-b': { ...post, id: 'legacy-b' },
    },
  }));
  x.app.autopost.engine.store.reload();
  const queue = await x.api('/api/autopost/queue');
  assert.equal(queue.status, 200);
  assert.equal(queue.data.posts.length, 2);
});
