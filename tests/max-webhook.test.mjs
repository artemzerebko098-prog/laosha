import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { X509Certificate } from 'node:crypto';
import { createApp } from '../server/index.js';
import { maxWebhookSecret, WELCOME_TEXT } from '../server/max-webhook.js';
import { MAX_TRUSTED_CA } from './../server/max-ca.js';

const TOKEN = 'test-max-webhook-token';

async function setup(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-max-webhook-'));
  const calls = [];
  const logs = [];
  const state = { time: 1_000_000 };
  const transport = async (token, userId, body) => {
    calls.push({ token, userId, body });
    if (options.transport) return options.transport(calls.length, body);
    return { message: {} };
  };
  const token = options.disabled ? '' : TOKEN;
  const secret = maxWebhookSecret(TOKEN, '');
  const app = await createApp({
    dataPath: path.join(dir, 'test.db'),
    botToken: '',
    maxBotToken: token,
    maxWebhook: {
      secret: options.disabled ? '' : secret,
      transport,
      now: () => state.time,
      paceMs: 0,
      logger: { log: (...a) => logs.push(a.join(' ')), warn: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push(a.join(' ')) },
    },
  });
  // Disabled test must still exercise the production disabled configuration.
  const server = http.createServer(app.handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await app.maxWebhookIdle();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  async function post(body, { key = secret, method = 'POST', raw = false } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (key !== null) headers['X-Max-Bot-Api-Secret'] = key;
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/max/webhook', {
      method,
      headers,
      ...method === 'GET' ? {} : { body: raw ? body : JSON.stringify(body) },
    });
    return { status: res.status, data: await res.json() };
  }
  return { app, calls, logs, state, post, secret };
}

function started(userId = 101, overrides = {}) {
  return {
    update_type: 'bot_started',
    timestamp: 1000,
    chat_id: 9001,
    user: { user_id: userId, first_name: 'Иван', is_bot: false },
    ...overrides,
  };
}

function message(userId = 101, chatType = 'dialog', mid = 'mid-1') {
  return {
    update_type: 'message_created',
    timestamp: 1001,
    message: {
      sender: { user_id: userId, is_bot: false },
      recipient: { chat_type: chatType, chat_id: 9001, user_id: 673468390 },
      body: { mid, text: 'Привет' },
    },
  };
}

function buttons(call) {
  assert.equal(call.body.attachments[0].type, 'inline_keyboard');
  return call.body.attachments[0].payload.buttons.flat();
}

test('MAX webhook secret is derived separately and matches MAX format', () => {
  const secret = maxWebhookSecret(TOKEN, '');
  assert.match(secret, /^[A-Za-z0-9-]{5,256}$/);
  assert.notEqual(secret, TOKEN);
  assert.equal(secret, crypto.createHmac('sha256', TOKEN).update('laosha-max-webhook-v1').digest('hex'));
  assert.equal(maxWebhookSecret(TOKEN, 'custom-secret'), 'custom-secret');
  assert.equal(maxWebhookSecret('', 'custom-secret'), '');
  for (const cert of MAX_TRUSTED_CA) assert.ok(new X509Certificate(cert).ca);
});

test('MAX webhook rejects unauthorized, malformed and unsupported requests', async (t) => {
  const x = await setup(t);
  assert.equal((await x.post(started(), { key: null })).status, 403);
  assert.equal((await x.post(started(), { key: 'wrong' })).status, 403);
  assert.equal((await x.post('{', { raw: true })).status, 400);
  assert.equal((await x.post([])).status, 400);
  assert.equal((await x.post(null)).status, 400);
  assert.equal((await x.post(null, { method: 'GET' })).status, 405);
  await x.app.maxWebhookIdle();
  assert.equal(x.calls.length, 0);
});

test('MAX webhook fails closed when the bot is not configured', async (t) => {
  const x = await setup(t, { disabled: true });
  assert.equal((await x.post(started())).status, 503);
  assert.equal((await x.post(started(), { key: null })).status, 503);
  await x.app.maxWebhookIdle();
  assert.equal(x.calls.length, 0);
});

test('bot_started sends a welcome with an open_app button and passes payload', async (t) => {
  const x = await setup(t);
  assert.equal((await x.post(started(101))).status, 200);
  assert.equal((await x.post(started(102, { payload: 'deck_cafe' }))).status, 200);
  assert.equal((await x.post(started(103, { payload: 'bad payload!' }))).status, 200);
  await x.app.maxWebhookIdle();
  assert.equal(x.calls.length, 3);
  assert.equal(x.calls[0].token, TOKEN);
  assert.deepEqual(x.calls.map((c) => c.userId), ['101', '102', '103']);
  assert.equal(x.calls[0].body.text, WELCOME_TEXT);
  assert.deepEqual(buttons(x.calls[0]), [{ type: 'open_app', text: 'Открыть Лаошу', web_app: 'id280123631588_bot' }]);
  assert.equal(buttons(x.calls[1])[0].payload, 'deck_cafe');
  assert.equal('payload' in buttons(x.calls[2])[0], false);
  assert.ok(x.logs.every((line) => !line.includes(TOKEN) && !line.includes('Привет')));
});

test('private messages reply to the sender; channels, groups, bots and other events are ignored', async (t) => {
  const x = await setup(t);
  const bot = message(201, 'dialog', 'bot');
  bot.message.sender.is_bot = true;
  for (const update of [
    message(202, 'channel'),
    message(203, 'chat'),
    message(204, null),
    bot,
    started(205, { user: { user_id: 205, is_bot: true } }),
    { update_type: 'user_added', user: { user_id: 206 } },
    { update_type: 'message_created' },
    { update_type: 'bot_started' },
    message(207),
  ]) {
    assert.equal((await x.post(update)).status, 200);
  }
  await x.app.maxWebhookIdle();
  assert.deepEqual(x.calls.map((c) => c.userId), ['207']);
  assert.equal(buttons(x.calls[0])[0].type, 'open_app');
});

test('webhook throttles each user for three minutes and deduplicates retries', async (t) => {
  const x = await setup(t);
  const first = started(301);
  await Promise.all([
    x.post(first),
    x.post(first),
    x.post(message(301)),
    x.post(message(302, 'dialog', 'other')),
  ]);
  await x.app.maxWebhookIdle();
  assert.deepEqual(x.calls.map((c) => c.userId).sort(), ['301', '302']);

  x.state.time += 3 * 60 * 1000 - 1;
  await x.post(message(301, 'dialog', 'mid-2'));
  await x.app.maxWebhookIdle();
  assert.equal(x.calls.length, 2);

  x.state.time += 1;
  await x.post(first);
  await x.app.maxWebhookIdle();
  assert.equal(x.calls.length, 2, 'redelivered event is ignored');

  await x.post(message(301, 'dialog', 'mid-3'));
  await x.app.maxWebhookIdle();
  assert.equal(x.calls.length, 3);
});

test('webhook acknowledges before the outgoing MAX request completes', async (t) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const x = await setup(t, { transport: () => gate });
  try {
    const response = await x.post(started(401));
    assert.equal(response.status, 200);
  } finally {
    release({ message: {} });
  }
  await x.app.maxWebhookIdle();
  assert.equal(x.calls.length, 1);
});

test('failed open_app falls back to link buttons and preserves payload', async (t) => {
  const x = await setup(t, {
    transport: async (_n, body) => {
      if (body.attachments[0].payload.buttons[0][0].type === 'open_app') {
        throw Object.assign(new Error('rejected'), { status: 400, code: 'proto.payload' });
      }
      return { message: {} };
    },
  });
  await x.post(started(501));
  await x.post(started(502, { payload: 'lesson-1' }));
  await x.app.maxWebhookIdle();
  assert.equal(x.calls.length, 4);
  assert.deepEqual(buttons(x.calls[1])[0], {
    type: 'link', text: 'Открыть Лаошу', url: 'https://max.ru/id280123631588_bot?startapp',
  });
  assert.equal(buttons(x.calls[1])[1].url, 'https://app.laosha-cn.ru/');
  assert.equal(buttons(x.calls[3])[0].url, 'https://max.ru/id280123631588_bot?startapp=lesson-1');
});

test('total delivery failure allows the user to retry with a new message', async (t) => {
  const x = await setup(t, {
    transport: async (n) => {
      if (n <= 2) throw Object.assign(new Error('unavailable'), { status: 500 });
      return { message: {} };
    },
  });
  assert.equal((await x.post(started(601))).status, 200);
  await x.app.maxWebhookIdle();
  assert.equal(x.calls.length, 2);
  await x.post(message(601, 'dialog', 'retry'));
  await x.app.maxWebhookIdle();
  assert.equal(x.calls.length, 3);
});
