import { MUTE_KEY } from './config.js';

let hinted = false;
let sessionHintShown = false;

function synthMuted() {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

export function primeVoices() {
  const synth = window.speechSynthesis;
  if (!synth) return;
  synth.getVoices();
  synth.addEventListener?.('voiceschanged', () => synth.getVoices());
}

function chineseVoice() {
  const synth = window.speechSynthesis;
  if (!synth) return null;
  const voices = synth.getVoices();
  return voices.find((voice) => /^zh/i.test(voice.lang || '') || /chinese|中文|普通话|国语|粤语|tingting|ting-ting|meijia|sinji/i.test((voice.lang || '') + ' ' + (voice.name || ''))) || null;
}

/** true / false when voices are known, null while the list is still loading or unsupported. */
export function hasChineseVoice() {
  const synth = window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return false;
  const voices = synth.getVoices();
  if (!voices.length) return null;
  return Boolean(chineseVoice());
}

export function cancelSpeech() {
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
}

/**
 * Call inside a user gesture (tap on «Начать»). iOS/Telegram WebView only allow
 * speechSynthesis after an utterance was first started from a gesture, so we
 * start a silent utterance there.
 */
export function unlockSpeech() {
  const synth = window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
  try {
    synth.getVoices();
    const warm = new SpeechSynthesisUtterance(' ');
    warm.volume = 0;
    warm.lang = 'zh-CN';
    synth.speak(warm);
  } catch { /* ignore */ }
}

export function speak(text, rate = 1) {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      resolve({ ok: false, reason: 'no-api' });
      return;
    }
    if (synthMuted()) {
      resolve({ ok: false, reason: 'muted', muted: true });
      return;
    }
    const voices = synth.getVoices();
    const voice = chineseVoice();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'zh-CN';
    utter.rate = rate;
    if (voice) utter.voice = voice;
    let done = false;
    const finish = (ok, reason) => {
      if (done) return;
      done = true;
      resolve({
        ok,
        reason,
        hadVoice: Boolean(voice),
        voicesKnown: voices.length > 0,
      });
    };
    utter.onend = () => finish(true);
    utter.onerror = (event) => finish(false, event?.error || 'error');
    // cancel anything queued so fast play never lags several words behind
    synth.cancel();
    try {
      synth.speak(utter);
    } catch {
      finish(false, 'error');
      return;
    }
    window.setTimeout(() => {
      if (!done && !synth.speaking && !synth.pending) finish(false, 'silent');
    }, 1400);
  });
}

export function voiceHint(result) {
  if (hinted || !result) return null;
  if (result.muted || result.reason === 'muted') return null;
  if (result.ok && result.hadVoice) return null;
  if (!result.ok || (result.voicesKnown && !result.hadVoice)) {
    hinted = true;
    return 'В этом браузере нет китайского голоса. На iPhone добавьте Ting-Ting или Meijia — Лаоша всё равно попробует прочитать.';
  }
  return null;
}

export const GAME_VOICE_HINT = 'На этом устройстве нет китайского голоса для озвучки';

/** One subtle line per session inside the game UI, only when voices are known and none is Chinese. */
export function gameVoiceHintOnce({ assumeLoaded = false } = {}) {
  if (sessionHintShown) return '';
  const has = hasChineseVoice();
  // an empty voice list means "still loading" at first, but "no voices at all" once loading had time
  if (has === null && !assumeLoaded) return '';
  if (has === true) return '';
  sessionHintShown = true;
  return GAME_VOICE_HINT;
}
