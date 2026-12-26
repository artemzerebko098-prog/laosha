import { MUTE_KEY } from './config.js';

let ctx = null;

export function isMuted() {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

export function setMuted(muted) {
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
  if (muted) {
    // mute silences speech too
    try { globalThis.speechSynthesis?.cancel(); } catch { /* ignore */ }
  }
  return isMuted();
}

export function toggleMuted() {
  return setMuted(!isMuted());
}

function audio() {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone({ freq = 440, dur = 0.12, type = 'sine', gain = 0.06, slide = 0, delay = 0 }) {
  if (isMuted()) return;
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp);
  amp.connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Call inside a user gesture: resumes the context and plays a silent buffer (iOS/WebView). */
export function unlockAudio() {
  const ac = audio();
  if (!ac) return;
  try {
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const buffer = ac.createBuffer(1, 1, 22050);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.connect(ac.destination);
    src.start(0);
  } catch { /* ignore */ }
}

export const sfx = {
  catch() {
    tone({ freq: 660, dur: 0.1, type: 'triangle', gain: 0.119, slide: 180 });
    tone({ freq: 990, dur: 0.12, type: 'sine', gain: 0.068, delay: 0.04 });
  },
  pop() {
    tone({ freq: 520, dur: 0.08, type: 'square', gain: 0.06, slide: 240 });
    tone({ freq: 880, dur: 0.14, type: 'triangle', gain: 0.085, delay: 0.03 });
  },
  match() {
    tone({ freq: 587, dur: 0.1, type: 'sine', gain: 0.102 });
    tone({ freq: 784, dur: 0.14, type: 'triangle', gain: 0.085, delay: 0.06 });
  },
  combo() {
    tone({ freq: 740, dur: 0.08, type: 'triangle', gain: 0.085 });
    tone({ freq: 988, dur: 0.1, type: 'triangle', gain: 0.085, delay: 0.07 });
    tone({ freq: 1174, dur: 0.12, type: 'sine', gain: 0.068, delay: 0.14 });
  },
  wrong() {
    tone({ freq: 180, dur: 0.16, type: 'sawtooth', gain: 0.068, slide: -60 });
  },
  miss() {
    tone({ freq: 240, dur: 0.18, type: 'triangle', gain: 0.076, slide: -80 });
  },
  clear() {
    tone({ freq: 523, dur: 0.1, type: 'sine', gain: 0.085 });
    tone({ freq: 659, dur: 0.1, type: 'sine', gain: 0.085, delay: 0.08 });
    tone({ freq: 784, dur: 0.16, type: 'triangle', gain: 0.085, delay: 0.16 });
  },
  over() {
    tone({ freq: 330, dur: 0.18, type: 'triangle', gain: 0.085, slide: -90 });
  },
};
