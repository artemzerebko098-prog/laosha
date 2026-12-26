export const DEFAULT_REMINDER_PREFS = Object.freeze({
  reminderEnabled: false,
  reminderTime: '19:00',
  reminderTz: 'Europe/Moscow',
});

export const REMINDER_TIME_OPTIONS = Object.freeze([
  '08:00',
  '09:00',
  '12:00',
  '15:00',
  '18:00',
  '19:00',
  '20:00',
  '21:00',
]);

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const TZ_RE = /^[A-Za-z0-9_/+:-]{2,40}$/;

export function isValidReminderTime(value) {
  return typeof value === 'string' && TIME_RE.test(value.trim());
}

export function isValidReminderTz(value) {
  return typeof value === 'string' && TZ_RE.test(value.trim());
}

export function normalizeReminderPrefs(input = {}, current = {}) {
  const base = {
    reminderEnabled: typeof current.reminderEnabled === 'boolean'
      ? current.reminderEnabled
      : DEFAULT_REMINDER_PREFS.reminderEnabled,
    reminderTime: isValidReminderTime(current.reminderTime)
      ? current.reminderTime.trim()
      : DEFAULT_REMINDER_PREFS.reminderTime,
    reminderTz: isValidReminderTz(current.reminderTz)
      ? current.reminderTz.trim()
      : DEFAULT_REMINDER_PREFS.reminderTz,
  };
  if (!input || typeof input !== 'object') return base;
  const next = { ...base };
  if (typeof input.reminderEnabled === 'boolean') {
    next.reminderEnabled = input.reminderEnabled;
  }
  if (input.reminderTime !== undefined) {
    if (isValidReminderTime(input.reminderTime)) {
      next.reminderTime = input.reminderTime.trim();
    }
  }
  if (input.reminderTz !== undefined) {
    if (isValidReminderTz(input.reminderTz)) {
      next.reminderTz = input.reminderTz.trim();
    }
  }
  return next;
}
