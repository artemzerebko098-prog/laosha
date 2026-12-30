import fs from 'node:fs';
import path from 'node:path';
import {
  SLOTS,
  isSafeMediaName,
  mediaKindFromName,
  stripHtml,
  visibleLength,
} from './util.js';

const ALLOWED_TAGS = new Set([
  'b', 'strong', 'i', 'em', 'u', 'ins', 's', 'strike', 'del',
  'code', 'pre', 'a', 'blockquote',
]);

const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function err(id, message) {
  return { id: id || null, error: message };
}

export function validateHtml(html, { field = 'text' } = {}) {
  const source = String(html ?? '');
  if (!source.trim()) return `${field} is empty`;
  const stack = [];
  const tagRe = /<\/?([A-Za-z][A-Za-z0-9-]*)\b([^>]*)>/g;
  let last = 0;
  let match;
  while ((match = tagRe.exec(source))) {
    const before = source.slice(last, match.index);
    if (/[<>]/.test(before.replace(/&(?:lt|gt|amp|quot|#\d+|#x[0-9a-fA-F]+);/g, ''))) {
      return `${field}: unescaped < or >`;
    }
    last = match.index + match[0].length;
    const raw = match[0];
    const name = match[1].toLowerCase();
    const closing = raw.startsWith('</');
    if (!ALLOWED_TAGS.has(name)) return `${field}: unsupported HTML tag <${name}>`;
    if (closing) {
      if (!stack.length || stack[stack.length - 1] !== name) return `${field}: mismatched </${name}>`;
      stack.pop();
      continue;
    }
    if (name === 'a') {
      const href = match[2].match(/\bhref\s*=\s*("([^"]*)"|'([^']*)')/i);
      const url = href ? (href[2] ?? href[3] ?? '') : '';
      if (!url) return `${field}: <a> requires href`;
      if (!/^(https?:\/\/|tg:\/\/)/i.test(url)) return `${field}: <a href> must be http(s) or tg://`;
    } else if (name === 'blockquote') {
      if (match[2].trim() && !/^\s*expandable\s*$/i.test(match[2])) {
        return `${field}: unsupported <blockquote> attributes`;
      }
    } else if (name === 'code' && stack[stack.length - 1] === 'pre') {
      if (match[2].trim() && !/^\s*class\s*=\s*("language-[^"]+"|'language-[^']+')\s*$/i.test(match[2])) {
        return `${field}: unsupported <code> attributes`;
      }
    } else if (match[2].trim()) {
      return `${field}: unsupported attributes on <${name}>`;
    }
    if (!raw.endsWith('/>')) stack.push(name);
  }
  const tail = source.slice(last);
  if (/[<>]/.test(tail.replace(/&(?:lt|gt|amp|quot|#\d+|#x[0-9a-fA-F]+);/g, ''))) {
    return `${field}: unescaped < or >`;
  }
  if (stack.length) return `${field}: unclosed <${stack[stack.length - 1]}>`;
  if (/&(?!(?:lt|gt|amp|quot|#\d+|#x[0-9a-fA-F]+);)/.test(source)) {
    return `${field}: unescaped &`;
  }
  return null;
}

function validateButton(button, { channel }) {
  if (button == null) return null;
  if (typeof button !== 'object' || Array.isArray(button)) return 'button must be an object';
  const text = String(button.text ?? '').trim();
  const url = String(button.url ?? '').trim();
  if (!text || text.length > 64) return 'button.text must be 1-64 characters';
  if (!/^https:\/\//i.test(url)) return 'button.url must be an https URL';
  if (channel === 'max' && (/t\.me\//i.test(url) || /telegram/i.test(url))) {
    return 'Telegram links are not allowed in the MAX channel';
  }
  return null;
}

function validateQuiz(quiz) {
  if (!quiz || typeof quiz !== 'object') return 'quiz object is required';
  const question = String(quiz.question ?? '').trim();
  if (!question || [...question].length > 300) return 'quiz.question must be 1-300 characters';
  if (/[<>]/.test(question)) return 'quiz.question must be plain text';
  if (!Array.isArray(quiz.options) || quiz.options.length < 3 || quiz.options.length > 4) {
    return 'quiz.options must contain 3 or 4 strings';
  }
  for (const option of quiz.options) {
    const text = String(option ?? '').trim();
    if (!text || [...text].length > 100) return 'each quiz option must be 1-100 characters';
  }
  const correct = Number(quiz.correct);
  if (!Number.isInteger(correct) || correct < 0 || correct >= quiz.options.length) {
    return 'quiz.correct must be a 0-based index';
  }
  if (quiz.explanation != null) {
    const explanation = String(quiz.explanation);
    if ([...explanation].length > 200) return 'quiz.explanation must be at most 200 characters';
    if ((explanation.match(/\n/g) || []).length > 2) return 'quiz.explanation may contain at most 2 line feeds';
  }
  return null;
}

export function validatePost(raw, { mediaDir, requireMedia = true } = {}) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: [err(null, 'post must be an object')] };
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!ID_RE.test(id)) errors.push(err(id, 'id must be 1-80 chars: letters, digits, . _ : -'));
  const date = String(raw.date ?? '');
  if (!DATE_RE.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00+03:00'))) {
    errors.push(err(id, 'date must be YYYY-MM-DD'));
  }
  const slot = String(raw.slot ?? '');
  if (!SLOTS.includes(slot)) errors.push(err(id, 'slot must be 09:00, 13:00, 17:00 or 21:00'));
  const kind = String(raw.kind ?? '');
  if (!['text', 'photo', 'video', 'quiz'].includes(kind)) {
    errors.push(err(id, 'kind must be text, photo, video or quiz'));
  }

  if (kind !== 'quiz') {
    const htmlError = validateHtml(raw.text, { field: 'text' });
    if (htmlError) errors.push(err(id, htmlError));
    const vis = visibleLength(raw.text);
    if (kind === 'text' && vis > 4096) errors.push(err(id, 'text exceeds Telegram 4096 character limit'));
    if (kind === 'text' && vis > 4000) errors.push(err(id, 'text exceeds MAX 4000 character limit'));
    if ((kind === 'photo' || kind === 'video') && vis > 1024) {
      errors.push(err(id, 'caption exceeds 1024 character limit'));
    }
  }

  if (raw.text_max != null && raw.text_max !== '') {
    const htmlError = validateHtml(raw.text_max, { field: 'text_max' });
    if (htmlError) errors.push(err(id, htmlError));
    if (visibleLength(raw.text_max) > 4000) errors.push(err(id, 'text_max exceeds MAX 4000 character limit'));
    if ((kind === 'photo' || kind === 'video') && visibleLength(raw.text_max) > 1024) {
      errors.push(err(id, 'text_max caption exceeds 1024 character limit'));
    }
  }

  if (kind === 'quiz') {
    const quizError = validateQuiz(raw.quiz);
    if (quizError) errors.push(err(id, quizError));
    if (!raw.text_max) errors.push(err(id, 'text_max is required for quiz posts'));
    else {
      const htmlError = validateHtml(raw.text_max, { field: 'text_max' });
      if (htmlError) errors.push(err(id, htmlError));
      if (visibleLength(raw.text_max) > 4000) errors.push(err(id, 'text_max exceeds MAX 4000 character limit'));
    }
  }

  if (kind === 'photo' || kind === 'video') {
    const media = String(raw.media ?? '');
    if (!isSafeMediaName(media)) errors.push(err(id, 'media must be a plain filename without a path'));
    else {
      const expected = mediaKindFromName(media);
      if (kind === 'photo' && expected !== 'photo') errors.push(err(id, 'photo media must be .jpg, .jpeg or .png'));
      if (kind === 'video' && expected !== 'video') errors.push(err(id, 'video media must be .mp4'));
      if (requireMedia && mediaDir) {
        const file = path.join(mediaDir, media);
        if (!file.startsWith(mediaDir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
          errors.push(err(id, `media file is missing: ${media}`));
        } else {
          const size = fs.statSync(file).size;
          if (kind === 'photo' && size > PHOTO_MAX_BYTES) errors.push(err(id, 'photo exceeds 10 MB Telegram limit'));
          if (kind === 'video' && size > VIDEO_MAX_BYTES) errors.push(err(id, 'video exceeds 50 MB limit'));
          if (size <= 0) errors.push(err(id, `media file is empty: ${media}`));
        }
      }
    }
  } else if (raw.media) {
    errors.push(err(id, 'media is only allowed for photo and video posts'));
  }

  if (raw.app_button != null && typeof raw.app_button !== 'boolean') {
    errors.push(err(id, 'app_button must be a boolean'));
  }
  const tgButtonError = validateButton(raw.button, { channel: 'telegram' });
  if (tgButtonError) errors.push(err(id, tgButtonError));
  const maxButtonError = validateButton(raw.button, { channel: 'max' });
  if (maxButtonError) errors.push(err(id, maxButtonError));

  if (errors.length) return { ok: false, errors };

  const post = {
    id,
    date,
    slot,
    kind,
    rubric: raw.rubric != null ? String(raw.rubric) : '',
    topic: raw.topic != null ? String(raw.topic) : '',
    hanzi: raw.hanzi != null ? String(raw.hanzi) : '',
    pinyin: raw.pinyin != null ? String(raw.pinyin) : '',
    video_source: raw.video_source != null ? String(raw.video_source) : '',
    text: kind === 'quiz' ? '' : String(raw.text),
    text_max: raw.text_max != null && raw.text_max !== '' ? String(raw.text_max) : '',
    media: kind === 'photo' || kind === 'video' ? String(raw.media) : '',
    app_button: Boolean(raw.app_button),
    button: raw.button ? { text: String(raw.button.text).trim(), url: String(raw.button.url).trim() } : null,
    quiz: kind === 'quiz' ? {
      question: String(raw.quiz.question).trim(),
      options: raw.quiz.options.map((option) => String(option).trim()),
      correct: Number(raw.quiz.correct),
      explanation: raw.quiz.explanation != null ? String(raw.quiz.explanation) : '',
    } : null,
  };
  return { ok: true, post, errors: [] };
}

export function validateBatch(body, options) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.posts)) {
    return { ok: false, errors: [err(null, 'batch must be {"posts": [...]}')], posts: [] };
  }
  if (!body.posts.length) return { ok: false, errors: [err(null, 'posts array is empty')], posts: [] };
  if (body.posts.length > 500) return { ok: false, errors: [err(null, 'batch is limited to 500 posts')], posts: [] };
  const errors = [];
  const posts = [];
  const seen = new Set();
  const slots = new Map();
  for (const raw of body.posts) {
    const result = validatePost(raw, options);
    if (!result.ok) errors.push(...result.errors);
    else if (seen.has(result.post.id)) errors.push(err(result.post.id, 'duplicate id in batch'));
    else {
      const slotKey = result.post.date + ' ' + result.post.slot;
      if (slots.has(slotKey)) {
        errors.push(err(result.post.id, 'duplicate active slot ' + slotKey + ' in batch (already used by ' + slots.get(slotKey) + ')'));
      } else {
        seen.add(result.post.id);
        slots.set(slotKey, result.post.id);
        posts.push(result.post);
      }
    }
  }
  return { ok: errors.length === 0, errors, posts };
}

export function telegramCaptionLimit() {
  return 1024;
}

export { PHOTO_MAX_BYTES, VIDEO_MAX_BYTES, stripHtml };
