export const RATINGS = ['again', 'hard', 'good', 'easy'];

function pluralDays(n) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'день';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'дня';
  return 'дней';
}

export function formatInterval(days) {
  if (days <= 0) return '10 мин';
  if (days < 1) {
    const hours = Math.max(1, Math.round(days * 24));
    if (hours === 1) return '1 час';
    if (hours >= 2 && hours <= 4) return `${hours} часа`;
    return `${hours} ч`;
  }
  const n = Math.round(days);
  return `${n} ${pluralDays(n)}`;
}

function pack(ease, repetitions, interval, lapses, due) {
  return {
    ease,
    repetitions,
    interval_days: interval,
    lapses,
    due_at: due.toISOString(),
    label: formatInterval(interval),
  };
}

export function schedule(card, rating, now = new Date()) {
  let ease = Number(card.ease ?? 2.5);
  let repetitions = Number(card.repetitions ?? 0);
  let interval = Number(card.interval_days ?? 0);
  let lapses = Number(card.lapses ?? 0);

  if (rating === 'again') {
    lapses += 1;
    repetitions = 0;
    ease = Math.max(1.3, ease - 0.2);
    interval = 0;
    return pack(
      Math.round(ease * 100) / 100,
      repetitions,
      interval,
      lapses,
      new Date(now.getTime() + 10 * 60 * 1000),
    );
  }

  if (rating === 'hard') {
    ease = Math.max(1.3, ease - 0.15);
    if (repetitions === 0 || interval < 1) {
      interval = 0.5;
      repetitions = 1;
      ease = Math.round(Math.max(1.3, ease) * 100) / 100;
      return pack(ease, repetitions, interval, lapses, new Date(now.getTime() + 12 * 60 * 60 * 1000));
    }
    interval = Math.max(1, Math.round(interval * 1.2 * 10) / 10);
    repetitions = Math.max(1, repetitions);
  } else if (rating === 'good' || rating === 'easy') {
    const quality = rating === 'easy' ? 5 : 4;
    ease += 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
    if (rating === 'easy') {
      if (repetitions === 0) interval = 4;
      else if (repetitions === 1) interval = 7;
      else interval = Math.max(1, Math.round(interval * ease * 1.3));
    } else if (repetitions === 0) interval = 1;
    else if (repetitions === 1) interval = 3;
    else interval = Math.max(1, Math.round(interval * ease));
    repetitions += 1;
  } else {
    throw new Error('Неизвестная оценка');
  }

  ease = Math.round(Math.max(1.3, ease) * 100) / 100;
  return pack(ease, repetitions, interval, lapses, new Date(now.getTime() + interval * 86400000));
}

export function previewLabels(card) {
  const now = new Date();
  return {
    again: schedule(card, 'again', now).label,
    hard: schedule(card, 'hard', now).label,
    good: schedule(card, 'good', now).label,
    easy: schedule(card, 'easy', now).label,
  };
}
