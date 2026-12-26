export const DEFAULT_FEATURES = Object.freeze({
  decks: true,
  bulkImport: true,
  shareDecks: true,
  listening: true,
  cramMode: true,
  deckTestPrep: true,
  reminders: true,
  achievementCard: true,
  desktopShortcuts: true,
  pinyinCheck: true,
});

export function parseFeatureOverrides(raw) {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out = {};
    for (const key of Object.keys(DEFAULT_FEATURES)) {
      if (typeof parsed[key] === 'boolean') out[key] = parsed[key];
    }
    return out;
  } catch {
    return {};
  }
}

export function getEntitlements(_user = null, env = {}) {
  const overrides = parseFeatureOverrides(env?.LAOSHA_FEATURE_OVERRIDES || '');
  return {
    plan: 'free',
    features: {
      ...DEFAULT_FEATURES,
      ...overrides,
    },
  };
}
