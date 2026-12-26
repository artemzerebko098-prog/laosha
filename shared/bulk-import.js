import { numberedToMarked, plainPinyin } from './pinyin.js';

export const MAX_BULK_IMPORT_LINES = 150;

const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;
const CYRILLIC_RE = /[\u0400-\u04ff]/;
const PINYIN_TOKEN_RE = /^[a-zA-ZüÜǖǘǚǜāáǎàēéěèīíǐìōóǒòūúǔùńňêếềệ'0-5-]+$/;

function stripListPrefix(line) {
  return String(line || '')
    .trim()
    .replace(/^\d+[.)\-]\s+/, '')
    .replace(/^[-•*·]+\s+/, '')
    .trim();
}

function normalizePinyinField(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  return numberedToMarked(clean);
}

function looksLikePinyin(text) {
  const clean = String(text || '').trim();
  if (!clean || CJK_RE.test(clean) || CYRILLIC_RE.test(clean)) return false;
  const tokens = clean.split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((tok) => PINYIN_TOKEN_RE.test(tok));
}

function parseSingleLine(rawLine) {
  const line = stripListPrefix(rawLine);
  if (!line) return null;

  // 1. Tab-separated: hanzi\tpinyin\ttranslation or hanzi\ttranslation
  if (line.includes('\t')) {
    const parts = line.split('\t').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 3) {
      return { hanzi: parts[0], pinyin: normalizePinyinField(parts[1]), translation: parts.slice(2).join(' ') };
    }
    if (parts.length === 2) {
      return { hanzi: parts[0], pinyin: '', translation: parts[1] };
    }
  }

  // 2. Dash/colon separated: hanzi — translation, hanzi (pinyin) — translation, hanzi — pinyin — translation
  const dashParts = line.split(/\s+[—–-]\s+|\s*—\s*|\s*–\s*|\s*:\s*/).map((s) => s.trim()).filter(Boolean);
  if (dashParts.length >= 2 && CJK_RE.test(dashParts[0])) {
    if (dashParts.length >= 3 && looksLikePinyin(dashParts[1])) {
      return { hanzi: dashParts[0], pinyin: normalizePinyinField(dashParts[1]), translation: dashParts.slice(2).join(' — ') };
    }
    // Check for "hanzi (pinyin)" or "hanzi pinyin" in first segment
    const paren = dashParts[0].match(/^([^()]+?)\s*\(([^()]+)\)\s*$/);
    if (paren && CJK_RE.test(paren[1])) {
      return {
        hanzi: paren[1].trim(),
        pinyin: normalizePinyinField(paren[2]),
        translation: dashParts.slice(1).join(' — '),
      };
    }
    const leftTokens = dashParts[0].split(/\s+/).filter(Boolean);
    if (leftTokens.length >= 2 && CJK_RE.test(leftTokens[0]) && looksLikePinyin(leftTokens.slice(1).join(' '))) {
      return {
        hanzi: leftTokens[0],
        pinyin: normalizePinyinField(leftTokens.slice(1).join(' ')),
        translation: dashParts.slice(1).join(' — '),
      };
    }
    return { hanzi: dashParts[0], pinyin: '', translation: dashParts.slice(1).join(' — ') };
  }

  // 3. Comma or semicolon separated: hanzi, pinyin, translation or hanzi, translation
  const commaParts = line.split(/\s*[,;]\s*/).map((s) => s.trim()).filter(Boolean);
  if (commaParts.length >= 2 && CJK_RE.test(commaParts[0])) {
    if (commaParts.length >= 3 && looksLikePinyin(commaParts[1])) {
      return { hanzi: commaParts[0], pinyin: normalizePinyinField(commaParts[1]), translation: commaParts.slice(2).join(', ') };
    }
    return { hanzi: commaParts[0], pinyin: '', translation: commaParts.slice(1).join(', ') };
  }

  // 4. Space-separated: hanzi pinyin translation OR hanzi translation
  const tokens = line.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2 && CJK_RE.test(tokens[0])) {
    let split = 1;
    while (split < tokens.length && looksLikePinyin(tokens[split])) split += 1;
    if (split > 1 && split < tokens.length) {
      return {
        hanzi: tokens[0],
        pinyin: normalizePinyinField(tokens.slice(1, split).join(' ')),
        translation: tokens.slice(split).join(' '),
      };
    }
    if (split === 1) {
      return { hanzi: tokens[0], pinyin: '', translation: tokens.slice(1).join(' ') };
    }
    return { hanzi: tokens[0], pinyin: normalizePinyinField(tokens.slice(1).join(' ')), translation: '' };
  }

  // 5. Bare hanzi
  if (CJK_RE.test(line)) {
    return { hanzi: line, pinyin: '', translation: '' };
  }

  return null;
}

export function parseBulkLines(text, { dictionary = [], existingHanzi = new Set(), maxLines = MAX_BULK_IMPORT_LINES } = {}) {
  const dictByHanzi = new Map();
  for (const word of dictionary || []) {
    if (word?.hanzi && !dictByHanzi.has(word.hanzi)) dictByHanzi.set(word.hanzi, word);
  }
  const existing = existingHanzi instanceof Set ? existingHanzi : new Set(existingHanzi || []);
  const rawLines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const totalLines = rawLines.length;
  const truncated = totalLines > maxLines;
  const slice = rawLines.slice(0, maxLines);
  const seenInBatch = new Set();
  const rows = [];

  for (let i = 0; i < slice.length; i += 1) {
    const parsed = parseSingleLine(slice[i]);
    if (!parsed || !parsed.hanzi) continue;
    const hanzi = parsed.hanzi.trim();
    const match = dictByHanzi.get(hanzi) || null;
    const pinyin = parsed.pinyin || (match ? match.pinyin : '');
    const translation = parsed.translation || (match ? (match.ru || match.translation || '') : '');
    const duplicate = existing.has(hanzi) || seenInBatch.has(hanzi);
    seenInBatch.add(hanzi);
    rows.push({
      id: `bulk-${i}`,
      raw: slice[i],
      hanzi,
      pinyin,
      translation,
      dictId: match?.id || null,
      duplicate,
      selected: !duplicate && Boolean(hanzi && translation),
      plain: plainPinyin(pinyin),
    });
  }

  return { rows, truncated, totalLines, limit: maxLines };
}
