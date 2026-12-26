export const ALLOWED_ANALYTICS_EVENTS = new Set([
  'app_open',
  'onboarding_goal_picked',
  'word_added',
  'bulk_import_done',
  'deck_created',
  'deck_shared',
  'deck_cloned',
  'first_review_done',
  'workout_completed',
  'deeplink_completed',
  'd7_return',
]);

const ALLOWED_SLUGS = new Set([
  'direct',
  'tones',
  'quiz',
  'hanzi',
  'restaurant',
  'drama',
  'custom',
  'import',
  'share',
]);

export function bulkCountBucket(count) {
  const n = Number(count) || 0;
  if (n <= 5) return '1-5';
  if (n <= 20) return '6-20';
  if (n <= 50) return '21-50';
  return '51+';
}

export function sanitizeAnalyticsEvent(event, prop = '') {
  const ev = String(event || '').trim();
  if (!ALLOWED_ANALYTICS_EVENTS.has(ev)) return null;
  const rawProp = String(prop || '').trim().toLowerCase();

  if (ev === 'app_open' || ev === 'deeplink_completed') {
    return { event: ev, prop: ALLOWED_SLUGS.has(rawProp) ? rawProp : (ev === 'app_open' ? 'direct' : 'other') };
  }
  if (ev === 'onboarding_goal_picked') {
    return { event: ev, prop: rawProp === 'custom' ? 'custom' : 'course' };
  }
  if (ev === 'word_added') {
    return { event: ev, prop: rawProp === 'suggest' ? 'suggest' : 'manual' };
  }
  if (ev === 'bulk_import_done') {
    if (['1-5', '6-20', '21-50', '51+'].includes(rawProp)) return { event: ev, prop: rawProp };
    return { event: ev, prop: bulkCountBucket(Number(rawProp)) };
  }
  if (ev === 'workout_completed') {
    const allowedKinds = new Set(['review', 'quiz', 'builder', 'write', 'game', 'deck', 'listening', 'cram', 'deck_test']);
    return { event: ev, prop: allowedKinds.has(rawProp) ? rawProp : 'review' };
  }
  return { event: ev, prop: '' };
}
