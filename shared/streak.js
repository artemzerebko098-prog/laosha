import { daysBetween } from './clock.js';

export const STARTING_FREEZES = 1;
export const FREEZE_EVERY_DAYS = 5;

export function displayStreak({ lastOn, streak = 0, freezes = 0, today }) {
  const stored = Number(streak) || 0;
  const cups = Number(freezes) || 0;
  if (!lastOn || !today) {
    return { streak: 0, stored, active: false, protected: false, welcomeBack: false, gap: null };
  }
  const gap = daysBetween(lastOn, today);
  if (gap == null) {
    return { streak: 0, stored, active: false, protected: false, welcomeBack: false, gap: null };
  }
  if (gap <= 0) {
    return { streak: stored, stored, active: stored > 0, protected: false, welcomeBack: false, gap };
  }
  if (gap === 1) {
    return { streak: stored, stored, active: stored > 0, protected: false, welcomeBack: false, gap };
  }
  if (gap === 2 && cups > 0) {
    return { streak: stored, stored, active: stored > 0, protected: true, welcomeBack: false, gap };
  }
  return {
    streak: 0,
    stored,
    active: false,
    protected: false,
    welcomeBack: gap >= 3,
    gap,
  };
}

export function applyActivity({ lastOn, streak = 0, freezes = STARTING_FREEZES, today }) {
  const cups = Math.max(0, Number(freezes) || 0);
  const current = Math.max(0, Number(streak) || 0);
  if (!today) {
    return {
      lastOn: lastOn || null,
      streak: current,
      freezes: cups,
      usedFreeze: false,
      welcomeBack: false,
      awardedFreeze: false,
    };
  }
  if (!lastOn) {
    return {
      lastOn: today,
      streak: 1,
      freezes: cups,
      usedFreeze: false,
      welcomeBack: false,
      awardedFreeze: false,
    };
  }
  if (lastOn === today) {
    return {
      lastOn,
      streak: current,
      freezes: cups,
      usedFreeze: false,
      welcomeBack: false,
      awardedFreeze: false,
    };
  }

  const gap = daysBetween(lastOn, today);
  let nextStreak = 1;
  let nextFreezes = cups;
  let usedFreeze = false;
  let welcomeBack = false;

  if (gap === 1) {
    nextStreak = current + 1;
  } else if (gap === 2 && cups > 0) {
    nextStreak = current + 1;
    nextFreezes = cups - 1;
    usedFreeze = true;
  } else {
    nextStreak = 1;
    welcomeBack = gap >= 3;
  }

  let awardedFreeze = false;
  if (nextStreak > 0 && nextStreak % FREEZE_EVERY_DAYS === 0 && nextStreak !== current) {
    nextFreezes += 1;
    awardedFreeze = true;
  }

  return {
    lastOn: today,
    streak: nextStreak,
    freezes: nextFreezes,
    usedFreeze,
    welcomeBack,
    awardedFreeze,
  };
}
