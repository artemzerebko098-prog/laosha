import fs from 'node:fs';
import path from 'node:path';
import { APP_BUTTON_TEXT, TG_APP_URL, markSendError, safeErrorMessage } from './util.js';

function apiUrl(base, token, method) {
  return String(base).replace(/\/$/, '') + '/bot' + token + '/' + method;
}

async function parseTelegram(res) {
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok || data?.ok === false) {
    const error = new Error(data?.description || ('Telegram HTTP ' + res.status));
    error.status = res.status;
    error.code = data?.error_code ? String(data.error_code) : undefined;
    error.retryAfter = data?.parameters?.retry_after;
    throw error;
  }
  return data.result;
}

export function telegramButtons(post) {
  const rows = [];
  if (post.app_button) rows.push([{ text: APP_BUTTON_TEXT, url: TG_APP_URL }]);
  if (post.button) rows.push([{ text: post.button.text, url: post.button.url }]);
  return rows.length ? { inline_keyboard: rows } : undefined;
}

export function createTelegramClient({
  token,
  apiBase = 'https://api.telegram.org',
  chatId,
  fetchImpl = fetch,
  timeoutMs = 30_000,
  uploadTimeoutMs = 180_000,
} = {}) {
  async function call(method, { body, form, timeout = timeoutMs, phase = 'send' } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetchImpl(apiUrl(apiBase, token, method), {
        method: 'POST',
        headers: form ? undefined : { 'Content-Type': 'application/json' },
        body: form || JSON.stringify(body || {}),
        signal: controller.signal,
      });
      return await parseTelegram(res);
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw markSendError(Object.assign(new Error('Telegram timeout'), { code: 'ETIMEDOUT', ambiguous: true }), { phase });
      }
      throw markSendError(error, { phase });
    } finally {
      clearTimeout(timer);
    }
  }

  async function sendMedia(method, field, filePath, caption, replyMarkup) {
    const form = new FormData();
    form.set('chat_id', String(chatId));
    form.set('caption', caption);
    form.set('parse_mode', 'HTML');
    if (replyMarkup) form.set('reply_markup', JSON.stringify(replyMarkup));
    const blob = await fs.openAsBlob(filePath);
    form.set(field, blob, path.basename(filePath));
    return call(method, { form, timeout: uploadTimeoutMs });
  }

  return {
    async preflight() {
      const me = await call('getMe', { body: {}, phase: 'preflight' });
      const chat = await call('getChat', { body: { chat_id: chatId }, phase: 'preflight' });
      const member = await call('getChatMember', {
        body: { chat_id: chatId, user_id: me?.id },
        phase: 'preflight',
      });
      const status = member?.status || '';
      const canPost = status === 'creator'
        || (status === 'administrator' && member?.can_post_messages !== false);
      if (!canPost) {
        throw Object.assign(new Error('Telegram bot cannot post in the channel'), {
          certainNotSent: true,
          status: 403,
        });
      }
      return {
        ok: true,
        bot: me?.username || me?.id || null,
        chat: chat?.username || chat?.title || chat?.id || null,
        chatType: chat?.type || null,
        memberStatus: status,
        canPost: true,
      };
    },
    async publish(post, mediaPath) {
      const replyMarkup = telegramButtons(post);
      if (post.kind === 'quiz') {
        const result = await call('sendPoll', {
          body: {
            chat_id: chatId,
            question: post.quiz.question,
            options: post.quiz.options.map((text) => ({ text })),
            type: 'quiz',
            is_anonymous: true,
            correct_option_id: post.quiz.correct,
            explanation: post.quiz.explanation || undefined,
            reply_markup: replyMarkup,
          },
        });
        return {
          messageId: result.message_id,
          pollId: result.poll?.id || null,
          url: telegramMessageUrl(result),
        };
      }
      if (post.kind === 'photo') {
        const result = await sendMedia('sendPhoto', 'photo', mediaPath, post.text, replyMarkup);
        return { messageId: result.message_id, url: telegramMessageUrl(result) };
      }
      if (post.kind === 'video') {
        const result = await sendMedia('sendVideo', 'video', mediaPath, post.text, replyMarkup);
        return { messageId: result.message_id, url: telegramMessageUrl(result) };
      }
      const result = await call('sendMessage', {
        body: {
          chat_id: chatId,
          text: post.text,
          parse_mode: 'HTML',
          reply_markup: replyMarkup,
        },
      });
      return { messageId: result.message_id, url: telegramMessageUrl(result) };
    },
    describeError(error) {
      return safeErrorMessage(error, [token]);
    },
  };
}

function telegramMessageUrl(result) {
  const username = result?.chat?.username;
  if (username && result?.message_id) return 'https://t.me/' + username + '/' + result.message_id;
  if (result?.message_id) return 'https://t.me/laosha_cn/' + result.message_id;
  return null;
}
