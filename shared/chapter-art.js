const INK = 'currentColor';

function svg(body) {
  return `<svg class="chapter-art" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

export const CHAPTER_ART = {
  'first-steps': svg('<path d="M18 46c4-10 8-16 14-16s10 6 14 16"/><circle cx="32" cy="22" r="7"/><path d="M22 50h20"/><path d="M40 28h10v12H40z"/><path d="M43 32h4"/>'),
  intro: svg('<circle cx="24" cy="24" r="6"/><circle cx="40" cy="24" r="6"/><path d="M14 46c2-8 6-12 10-12s8 4 10 12"/><path d="M30 46c2-8 6-12 10-12s8 4 10 12"/>'),
  everyday: svg('<path d="M16 40h32v6H16z"/><path d="M22 40c0-8 4-14 10-14s10 6 10 14"/><path d="M42 28c4 0 7 3 7 7"/><path d="M20 50h24"/>'),
  city: svg('<path d="M12 50V28l10-8 10 8v22"/><path d="M32 50V24l10-8 10 8v26"/><path d="M18 36h6M40 34h6M18 44h6M40 42h6"/>'),
  places: svg('<path d="M14 46h36"/><path d="M20 46V30l12-10 12 10v16"/><path d="M28 46v-8h8v8"/>'),
  about: svg('<circle cx="32" cy="22" r="7"/><path d="M18 48c3-10 8-14 14-14s11 4 14 14"/><path d="M44 18h8v10h-8z"/>'),
  'hsk2-grammar': svg('<path d="M16 44 32 16l16 28H16z"/><path d="M32 28v8"/><circle cx="32" cy="40" r="1.2" fill="currentColor"/>'),
  'hsk2-links': svg('<path d="M18 24h12v8H18z"/><path d="M34 32h12v8H34z"/><path d="M30 28h4M30 36h4"/>'),
  'hsk2-travel': svg('<rect x="14" y="28" width="22" height="16" rx="2"/><path d="M36 34h10l6 6v4H36"/><circle cx="22" cy="46" r="3"/><circle cx="44" cy="46" r="3"/><path d="M18 22h16l4 6"/>'),
  'hsk2-life': svg('<path d="M14 48V26l18-12 18 12v22"/><path d="M26 48V34h12v14"/><path d="M20 30h6M38 30h6"/>'),
  'hsk2-day': svg('<path d="M12 46c6-4 10-4 16 0s10 4 16 0 8-3 8-3"/><circle cx="46" cy="20" r="6"/><path d="M18 34h20v12H18z"/>'),
};

export function chapterArt(chapterId) {
  return CHAPTER_ART[chapterId] || CHAPTER_ART['first-steps'];
}
