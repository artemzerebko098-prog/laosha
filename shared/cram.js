const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeTargetDate(raw) {
  if (raw == null) return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (!DATE_RE.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y
    || dt.getUTCMonth() !== m - 1
    || dt.getUTCDate() !== d
  ) {
    return null;
  }
  return value;
}

export function localDateIso(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function tomorrowDateIso(now = new Date()) {
  const d = now instanceof Date ? new Date(now.getTime()) : new Date(now);
  d.setDate(d.getDate() + 1);
  return localDateIso(d);
}

export function daysUntilTarget(targetDate, now = new Date()) {
  const norm = normalizeTargetDate(targetDate);
  if (!norm) return null;
  const todayStr = localDateIso(now);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [gy, gm, gd] = norm.split('-').map(Number);
  const start = Date.UTC(ty, tm - 1, td);
  const goal = Date.UTC(gy, gm - 1, gd);
  return Math.round((goal - start) / 86400000);
}

export function formatTargetDateBadge(targetDate, now = new Date()) {
  const diff = daysUntilTarget(targetDate, now);
  if (diff === null) return '';
  if (diff < 0) return 'Срок прошёл';
  if (diff === 0) return 'К сегодня';
  if (diff === 1) return 'К завтра';
  return `Через ${diff} дн.`;
}

function cardUrgency(card, nowMs) {
  const reps = Number(card?.repetitions ?? 0);
  const lapses = Number(card?.lapses ?? 0);
  const interval = Number(card?.intervalDays ?? card?.interval_days ?? 0);
  const ease = Number(card?.ease ?? 2.5);
  const dueMs = card?.dueAt || card?.due_at ? new Date(card.dueAt || card.due_at).getTime() : 0;
  const isDue = !Number.isNaN(dueMs) && dueMs <= nowMs;
  const isNew = reps === 0;
  // Lower score = higher priority in cram mode
  let tier = 3;
  if (lapses > 0 && isDue) tier = 0;
  else if (isNew) tier = 1;
  else if (isDue || reps < 2) tier = 2;
  return { tier, lapses, reps, interval, ease };
}

export function prioritizeCramCards(cards = [], { now = Date.now(), limit = 25 } = {}) {
  if (!Array.isArray(cards) || !cards.length) return [];
  const scored = cards.map((card, index) => ({
    card,
    index,
    u: cardUrgency(card, now),
  }));
  scored.sort((a, b) => {
    if (a.u.tier !== b.u.tier) return a.u.tier - b.u.tier;
    if (a.u.lapses !== b.u.lapses) return b.u.lapses - a.u.lapses;
    if (a.u.reps !== b.u.reps) return a.u.reps - b.u.reps;
    if (a.u.interval !== b.u.interval) return a.u.interval - b.u.interval;
    if (a.u.ease !== b.u.ease) return a.u.ease - b.u.ease;
    return a.index - b.index;
  });
  return scored.slice(0, Math.max(1, Number(limit) || 25)).map((item) => item.card);
}

export function cramSummary({ total = 0, reviewed = 0, hardCount = 0 } = {}) {
  if (reviewed <= 0) {
    return {
      title: 'Интенсив не начат',
      text: 'Открой любую карточку набора, чтобы пройти быстрый прогон перед сроком.',
    };
  }
  if (hardCount > 0) {
    return {
      title: `Пройдено ${reviewed} из ${Math.max(total, reviewed)}`,
      text: `Есть ${hardCount} сложн. — лучше прогнать их ещё раз прямо сейчас, пока свежо.`,
    };
  }
  return {
    title: 'Набор уверенно прогнан',
    text: `Все ${reviewed} карточек дались без запинок. Можно спокойно передохнуть.`,
  };
}
