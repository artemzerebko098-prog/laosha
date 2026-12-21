const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isLocalDate(value) {
  return DATE_RE.test(String(value || ''));
}

export function utcDate(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function localDateFromOffset(now = new Date(), offsetMinutes = 0) {
  const offset = Number(offsetMinutes);
  const safe = Number.isFinite(offset) ? offset : 0;
  return new Date(now.getTime() - safe * 60000).toISOString().slice(0, 10);
}

export function resolveLocalDate({ localDate, tzOffset, now = new Date() } = {}) {
  if (isLocalDate(localDate)) return localDate;
  if (tzOffset != null && tzOffset !== '') return localDateFromOffset(now, tzOffset);
  return utcDate(now);
}

export function daysBetween(fromDate, toDate) {
  if (!isLocalDate(fromDate) || !isLocalDate(toDate)) return null;
  const from = Date.parse(`${fromDate}T00:00:00Z`);
  const to = Date.parse(`${toDate}T00:00:00Z`);
  return Math.round((to - from) / 86400000);
}

export function addDays(date, days) {
  const stamp = Date.parse(`${date}T00:00:00Z`) + days * 86400000;
  return new Date(stamp).toISOString().slice(0, 10);
}

export function startOfLocalDayIso(localDate, tzOffset = 0) {
  if (!isLocalDate(localDate)) return new Date(0).toISOString();
  const offset = Number(tzOffset);
  const safe = Number.isFinite(offset) ? offset : 0;
  const utcMidnight = Date.parse(`${localDate}T00:00:00Z`);
  return new Date(utcMidnight + safe * 60000).toISOString();
}

export function readClientClock(source = {}, now = new Date()) {
  const localDate = source.localDate || source['x-local-date'] || '';
  const tzOffset = source.tzOffset ?? source['x-timezone-offset'];
  return {
    localDate: resolveLocalDate({ localDate, tzOffset, now }),
    tzOffset: Number.isFinite(Number(tzOffset)) ? Number(tzOffset) : 0,
  };
}
