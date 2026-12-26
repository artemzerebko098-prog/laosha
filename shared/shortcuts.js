const RATING_BY_KEY = Object.freeze({
  '1': 'again',
  '2': 'hard',
  '3': 'good',
  '4': 'easy',
});

export function isEditableTarget(target) {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = String(target.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function resolveShortcut(event, context = {}) {
  if (!event) return null;
  const key = String(event.key || '');
  const code = String(event.code || '');
  const mod = Boolean(event.ctrlKey || event.metaKey);
  const editable = typeof event.targetIsEditable === 'boolean'
    ? event.targetIsEditable
    : isEditableTarget(event.target);

  if (key === 'Escape') {
    return { action: 'close-overlay' };
  }

  if (mod && !event.altKey && (key.toLowerCase() === 'k' || code === 'KeyK')) {
    return { action: 'focus-search' };
  }

  if (mod && !event.altKey && key === 'Enter' && context.sheetOpen) {
    return { action: 'submit-sheet' };
  }

  if (editable || context.sheetOpen || event.altKey || mod) {
    return null;
  }

  const view = context.view || '';
  if (['catcher', 'lanterns', 'mahjong'].includes(view)) {
    return null;
  }

  if (view === 'review' && context.hasQueue) {
    if (code === 'Space' || key === 'Enter') {
      if (!context.reviewFlipped) return { action: 'flip-card' };
      if (key === 'Enter') return { action: 'rate', rating: 'good' };
      return { action: 'flip-card' };
    }
    if (context.reviewFlipped && RATING_BY_KEY[key]) {
      return { action: 'rate', rating: RATING_BY_KEY[key] };
    }
    return null;
  }

  if (['quiz', 'listening', 'deckTest'].includes(view)) {
    if (key === 'Enter' && context.answered) {
      return { action: 'next-question' };
    }
    if (!context.answered && ['1', '2', '3', '4'].includes(key)) {
      return { action: 'pick-option', index: Number(key) - 1 };
    }
  }

  return null;
}
