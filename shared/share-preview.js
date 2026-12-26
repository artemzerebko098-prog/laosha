/* Тексты для ссылок «Поделиться»: короткое превью, которое видно в чате перед открытием. */

export function pluralRu(n, one, few, many) {
  const value = Math.abs(Number(n) || 0);
  const n10 = value % 10;
  const n100 = value % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

export function wordsCountLabel(n) {
  const count = Math.max(0, Number(n) || 0);
  return `${count} ${pluralRu(count, 'слово', 'слова', 'слов')}`;
}

export function defaultListTitle(n) {
  return `Подборка · ${wordsCountLabel(n)}`;
}

export function sharePreviewText({ kind = 'deck', title = '', cards = [] } = {}) {
  const list = Array.isArray(cards) ? cards : [];
  if (kind === 'word') {
    const card = list[0] || {};
    const hanzi = String(card.hanzi || title || '').trim();
    const pinyin = String(card.pinyin || '').trim();
    const translation = String(card.translation || '').trim();
    const py = pinyin && pinyin !== '—' ? ` · ${pinyin}` : '';
    const tr = translation ? ` — ${translation}` : '';
    return `${hanzi}${py}${tr} (в Лаоше)`;
  }
  const name = String(title || '').trim();
  const label = kind === 'list' ? 'Подборка' : 'Набор';
  const head = name ? `${label} «${name}»` : label;
  return `${head} · ${wordsCountLabel(list.length)} в Лаоше`;
}
