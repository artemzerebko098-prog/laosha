const PATHS = {
  flame: '<path d="M12 20.6c3.5 0 6-2.3 6-5.9 0-3.1-2-5-3.3-7.1-.3 1.7-1.3 2.7-2.4 3.3.3-2.3-.5-4.4-2.2-6.3C8.5 6.6 6.2 9.3 6.2 13.1c0 4.3 2.4 7.5 5.8 7.5Z"/><path d="M12 20.6c-1.5 0-2.6-1.2-2.6-2.8 0-1.5 1-2.4 1.7-3.5.8 1.1 1.8 1.8 2.6 2.2.3-.6.5-1.3.5-2"/>',
  cup: '<path d="M6.8 8.2h8.4v5.6A3.4 3.4 0 0 1 11.8 17.2h-1.6A3.4 3.4 0 0 1 6.8 13.8V8.2Z"/><path d="M15.2 9.6h1.5a2.1 2.1 0 0 1 0 4.2h-1.5"/><path d="M9.2 5.4c.35.7.35 1.35 0 2.05M12.1 5.2c.35.75.35 1.45 0 2.2"/>',
  repeat: '<path d="M7.2 7.2h8.2A3.4 3.4 0 0 1 18.8 10.6v.6"/><path d="m16.2 5.2 2.6 2.6-2.6 2.6"/><path d="M16.8 16.8H8.6A3.4 3.4 0 0 1 5.2 13.4v-.6"/><path d="m7.8 18.8-2.6-2.6 2.6-2.6"/>',
  cards: '<rect x="7.2" y="5.2" width="11.2" height="14.2" rx="2.2"/><path d="M5.4 8.2v9.4A2.2 2.2 0 0 0 7.6 19.8"/><path d="M10.2 10.2h5.2M10.2 13.4h3.6"/>',
  book: '<path d="M5.2 6.2h8.4A3 3 0 0 1 16.6 9.2V19H8.2A3 3 0 0 0 5.2 22V6.2Z"/><path d="M5.2 6.2A3 3 0 0 1 8.2 3.2H16.6v6"/>',
  pen: '<path d="M14.6 5.4 18.6 9.4 9.2 18.8H5.2v-4Z"/><path d="m13.2 6.8 4 4"/>',
  puzzle: '<path d="M8.2 5.4h3.1a1.8 1.8 0 1 1 3.4 0H18a1.6 1.6 0 0 1 1.6 1.6v3.1a1.8 1.8 0 1 1 0 3.4V18A1.6 1.6 0 0 1 18 19.6h-3.3a1.8 1.8 0 1 0-3.4 0H8.2A1.6 1.6 0 0 1 6.6 18v-3.3a1.8 1.8 0 1 0 0-3.4V7A1.6 1.6 0 0 1 8.2 5.4Z"/>',
  bolt: '<path d="M13.2 3.6 6.8 13.2h4.4L10.4 20.4 17.2 10.6h-4.4Z"/>',
  wrench: '<path d="M14.8 6.2a3.4 3.4 0 0 0-4.6 4.2L5.4 15.2a1.8 1.8 0 0 0 2.5 2.5l4.8-4.8a3.4 3.4 0 0 0 4.2-4.6l-2.1 2.1-1.8-1.8Z"/>',
  check: '<path d="m5.6 12.4 4.1 4.1 8.7-9"/>',
  speaker: '<path d="M4.4 10v4h3.1l4.1 3.1V6.9L7.5 10H4.4Z"/><path d="M16.1 9.4a3.6 3.6 0 0 1 0 5.2"/>',
  star: '<path d="m12 4.4 2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L4.8 9.6l5-.7Z"/>',
  heart: '<path d="M12 19.2s-6.6-4-6.6-8.3A3.5 3.5 0 0 1 12 8.2a3.5 3.5 0 0 1 6.6 2.7c0 4.3-6.6 8.3-6.6 8.3Z"/>',
  heartEmpty: '<path d="M12 19.2s-6.6-4-6.6-8.3A3.5 3.5 0 0 1 12 8.2a3.5 3.5 0 0 1 6.6 2.7c0 4.3-6.6 8.3-6.6 8.3Z"/>',
  alert: '<circle cx="12" cy="12" r="8.2"/><path d="M12 8.2v4.4"/><path d="M12 15.8h.01"/>',
  chevron: '<path d="m9.2 6.6 5.6 5.4-5.6 5.4"/>',
  back: '<path d="M14.8 6.6 9.2 12l5.6 5.4"/>',
  close: '<path d="M6.4 6.4 17.6 17.6M17.6 6.4 6.4 17.6"/>',
  share: '<circle cx="7.2" cy="12" r="2.1"/><circle cx="16.6" cy="7.2" r="2.1"/><circle cx="16.6" cy="16.8" r="2.1"/><path d="m9.1 11.1 5.4-2.8M9.1 12.9l5.4 2.8"/>',
  target: '<circle cx="12" cy="12" r="7.6"/><circle cx="12" cy="12" r="3.4"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12h2.2M19 12h2.2"/>',
  spark: '<path d="M12 4.2v3.2M12 16.6v3.2M4.2 12h3.2M16.6 12h3.2M6.6 6.6l2.2 2.2M15.2 15.2l2.2 2.2M17.4 6.6l-2.2 2.2M8.8 15.2l-2.2 2.2"/>',
};

export function icon(name, className = 'icon') {
  const body = PATHS[name] || PATHS.spark;
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}

export function heartsHtml(count, max = 3) {
  const filled = Math.max(0, Math.min(max, Number(count) || 0));
  const items = [];
  for (let i = 0; i < max; i += 1) {
    items.push(icon(i < filled ? 'heart' : 'heartEmpty', i < filled ? 'icon heart-on' : 'icon heart-off'));
  }
  return `<span class="hearts" aria-label="Жизни">${items.join('')}</span>`;
}
