let hinted = false;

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
  return voices.find((voice) => /zh[-_]cn|chinese|中文|普通话|tingting|meijia|sinji/i.test(`${voice.lang} ${voice.name}`)) || null;
}

export function speak(text, rate = 1) {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      resolve({ ok: false, reason: 'no-api' });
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
    utter.onerror = () => finish(false, 'error');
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
  if (result.ok && result.hadVoice) return null;
  if (!result.ok || (result.voicesKnown && !result.hadVoice)) {
    hinted = true;
    return 'В этом браузере нет китайского голоса. На iPhone добавьте Ting-Ting или Meijia — Лаоша всё равно попробует прочитать.';
  }
  return null;
}
