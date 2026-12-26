import { TOUR_KEY } from './config.js';
import {
  FIRST_WORD,
  LEVEL_CHOICES,
  ONBOARDING_STEPS,
  STUDY_GOALS,
  isFirstWordCorrect,
  shuffledFirstWordOptions,
} from '/shared/onboarding.js';
import { PLACEMENT_QUESTIONS, recommendPlacement, scoreAssessment } from '/shared/assessments.js';
import { DAILY_GOALS } from '/shared/today.js';
import { mascotImg } from './mascot.js';
import { icon } from './icons.js';

function tourDone() {
  try { return localStorage.getItem(TOUR_KEY) === '1'; } catch { return false; }
}

function markTourDone() {
  try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* ignore */ }
}

export function shouldShowTour() {
  return !tourDone();
}

export function resetTourFlag() {
  try { localStorage.removeItem(TOUR_KEY); } catch { /* ignore */ }
}

export function closeTour() {
  const root = document.getElementById('tour');
  if (!root) return;
  root.hidden = true;
  root.innerHTML = '';
}

export function startTour({ force = false, speak, onComplete } = {}) {
  if (!force && tourDone()) return;
  const root = document.getElementById('tour');
  if (!root) return;

  const session = {
    step: 'hello',
    studyGoal: null,
    chineseLevel: 'zero',
    dailyGoal: 5,
    options: shuffledFirstWordOptions(),
    picked: null,
    wordReady: false,
    celebrated: false,
    placementIndex: 0,
    placementAnswers: [],
    placementPicked: null,
    placementDone: false,
  };

  const finish = async (skipped = false) => {
    markTourDone();
    closeTour();
    await onComplete?.({
      skipped,
      studyGoal: session.studyGoal,
      chineseLevel: session.chineseLevel,
      dailyGoal: session.dailyGoal,
      firstWordLearned: Boolean(session.celebrated || session.picked && isFirstWordCorrect(session.picked)),
    });
  };

  const steps = () => (session.studyGoal === 'custom'
    ? ONBOARDING_STEPS.filter((entry) => entry.id === 'hello' || entry.id === 'goal')
    : ONBOARDING_STEPS);

  const paint = () => {
    const list = steps();
    const stepIndex = Math.max(0, list.findIndex((entry) => entry.id === session.step));
    const item = list[stepIndex];
    const emotion = session.celebrated ? 'happy' : (session.picked && !session.celebrated ? 'support' : 'tea');
    root.hidden = false;
    root.innerHTML = `
      <div class="tour-card onboard-card" role="dialog" aria-modal="true" aria-label="Знакомство с Лаошей">
        <div class="tour-top">
          ${mascotImg(emotion, 'hero-avatar', 'Лаоша')}
          <div>
            <p class="eyebrow">шаг ${stepIndex + 1} из ${list.length}</p>
            <h3>${item.title}</h3>
          </div>
        </div>
        ${stepBody(session)}
        <div class="tour-steps" aria-hidden="true">
          ${list.map((_, index) => `<i class="${index <= stepIndex ? 'on' : ''}"></i>`).join('')}
        </div>
        <div class="tour-actions">
          <button class="ghost" type="button" data-tour="skip">Пропустить</button>
          ${primaryButton(session)}
        </div>
      </div>`;

    root.querySelector('[data-tour="skip"]').onclick = () => finish(true);
    root.querySelector('[data-tour="next"]')?.addEventListener('click', () => {
      if (session.step === 'word' && !session.celebrated) return;
      if (session.step === 'hello') session.step = 'goal';
      else if (session.step === 'goal') {
        if (session.studyGoal === 'custom') {
          finish(false);
          return;
        }
        session.studyGoal = 'course';
        session.step = 'level';
      } else if (session.step === 'level') session.step = 'rhythm';
      else if (session.step === 'rhythm') session.step = 'word';
      else {
        finish(false);
        return;
      }
      paint();
    });
    root.querySelectorAll('[data-study-goal]').forEach((button) => {
      button.onclick = () => {
        session.studyGoal = button.getAttribute('data-study-goal') === 'custom' ? 'custom' : 'course';
        if (session.studyGoal === 'custom') {
          finish(false);
          return;
        }
        session.step = 'level';
        paint();
      };
    });
    root.querySelectorAll('[data-level]').forEach((button) => {
      button.onclick = () => {
        session.chineseLevel = button.getAttribute('data-level');
        if (session.chineseLevel === 'placement') {
          session.step = 'level';
          session.placementIndex = 0;
          session.placementAnswers = [];
          session.placementPicked = null;
          session.placementDone = false;
        } else {
          session.step = 'rhythm';
        }
        paint();
      };
    });
    root.querySelectorAll('[data-place-option]').forEach((button) => {
      button.onclick = () => {
        if (session.placementPicked) return;
        session.placementPicked = button.getAttribute('data-place-option');
        session.placementAnswers[session.placementIndex] = session.placementPicked;
        paint();
        window.setTimeout(() => {
          if (session.placementIndex + 1 >= PLACEMENT_QUESTIONS.length) {
            session.placementDone = true;
          } else {
            session.placementIndex += 1;
            session.placementPicked = null;
          }
          paint();
        }, 450);
      };
    });
    root.querySelectorAll('[data-goal]').forEach((button) => {
      button.onclick = () => {
        session.dailyGoal = Number(button.getAttribute('data-goal')) || 5;
        session.step = 'word';
        session.options = shuffledFirstWordOptions();
        paint();
      };
    });
    root.querySelector('[data-speak-first]')?.addEventListener('click', () => {
      speak?.(FIRST_WORD.hanzi, 1);
    });
    root.querySelector('[data-word-ready]')?.addEventListener('click', () => {
      session.wordReady = true;
      paint();
    });
    root.querySelectorAll('[data-first-option]').forEach((button) => {
      button.onclick = () => {
        if (session.picked) return;
        session.picked = button.getAttribute('data-first-option');
        if (isFirstWordCorrect(session.picked)) session.celebrated = true;
        paint();
      };
    });
    root.querySelector('[data-word-retry]')?.addEventListener('click', () => {
      session.picked = null;
      session.options = shuffledFirstWordOptions();
      paint();
    });
  };

  paint();
}

function primaryButton(session) {
  if (session.step === 'hello') return '<button class="primary" type="button" data-tour="next">Давай начнём</button>';
  if (session.step === 'word' && session.celebrated) return '<button class="primary" type="button" data-tour="next">Войти в Лаошу</button>';
  if (session.step === 'level' && session.placementDone) return '<button class="primary" type="button" data-tour="next">Дальше</button>';
  return '';
}

function stepBody(session) {
  if (session.step === 'hello') {
    return `<p class="lede">Привет, я Лаоша. Помогу тебе разобраться в китайском языке шаг за шагом. Начнём с простого и будем двигаться в твоём темпе.</p>`;
  }
  if (session.step === 'goal') {
    return `
      <p class="lede">Выбери, с чего удобнее начать. Поменять можно потом в профиле.</p>
      <div class="stack goal-choices">
        ${STUDY_GOALS.map((goal) => `
          <button class="option goal-choice" type="button" data-study-goal="${goal.id}">
            <strong>${goal.label}</strong>
            <span>${goal.hint}</span>
          </button>`).join('')}
      </div>`;
  }
  if (session.step === 'level' && session.chineseLevel === 'placement' && !session.placementDone) {
    const question = PLACEMENT_QUESTIONS[session.placementIndex];
    return `
      <p class="lede">Короткий тест: ${session.placementIndex + 1} из ${PLACEMENT_QUESTIONS.length}</p>
      <p><strong>${question.q}</strong></p>
      <div class="stack">
        ${question.options.map((option) => {
          let cls = 'option';
          if (session.placementPicked) {
            if (option === question.correct) cls += ' correct';
            else if (option === session.placementPicked) cls += ' wrong';
          }
          return `<button class="${cls}" type="button" data-place-option="${option}" ${session.placementPicked ? 'disabled' : ''}>${option}</button>`;
        }).join('')}
      </div>`;
  }
  if (session.step === 'level' && session.placementDone) {
    const result = scoreAssessment(PLACEMENT_QUESTIONS, session.placementAnswers);
    const rec = recommendPlacement(result);
    return `<div class="callout"><strong>${rec.title}</strong><p>${rec.text}</p></div>`;
  }
  if (session.step === 'level') {
    return `
      <p class="lede">Какой у тебя уровень?</p>
      <div class="stack">
        ${LEVEL_CHOICES.map((item) => `<button class="option" type="button" data-level="${item.id}">${item.label}</button>`).join('')}
      </div>`;
  }
  if (session.step === 'rhythm') {
    return `
      <p class="lede">Сколько времени готов уделять занятиям?</p>
      <div class="stack">
        ${[5, 10, 15].map((goal) => `<button class="option" type="button" data-goal="${goal}">${DAILY_GOALS[goal].label}</button>`).join('')}
      </div>`;
  }
  if (!session.wordReady) {
    return `
      <p class="lede">Начнём с первого китайского слова</p>
      <div class="first-word-card">
        <div class="hanzi">${FIRST_WORD.hanzi}</div>
        <div class="pinyin">${FIRST_WORD.pinyin}</div>
        <p class="translation">${FIRST_WORD.translation}</p>
        <button class="primary speak-chip" type="button" data-speak-first>${icon('speaker')} Слушать</button>
      </div>
      <button class="ghost" type="button" data-word-ready style="margin-top:12px">Дальше</button>`;
  }
  if (session.celebrated) {
    return `
      <div class="summary">
        ${mascotImg('happy', 'mascot-figure', 'Лаоша радуется')}
        <p class="eyebrow">получилось</p>
        <h2>Ты познакомился с первым словом</h2>
        <p class="lede">${FIRST_WORD.hanzi} · ${FIRST_WORD.pinyin} — ${FIRST_WORD.translation}. Это слово поедет с тобой в первый урок.</p>
      </div>`;
  }
  return `
    <p class="lede">Что означает ${FIRST_WORD.hanzi}?</p>
    <div class="stack">
      ${session.options.map((option) => {
        let cls = 'option';
        if (session.picked) {
          if (option === FIRST_WORD.translation) cls += ' correct';
          else if (option === session.picked) cls += ' wrong';
        }
        return `<button class="${cls}" type="button" data-first-option="${option}" ${session.picked ? 'disabled' : ''}>${option}</button>`;
      }).join('')}
    </div>
    ${session.picked && !session.celebrated ? `
      <div class="feedback-card bad">
        ${mascotImg('support', 'mascot-figure', 'Лаоша поддерживает')}
        <div>
          <div class="feedback-head">${icon('alert')}<strong>Почти получилось</strong></div>
          <p>${FIRST_WORD.hanzi} значит «Привет». Послушай ещё раз и выбери верный ответ.</p>
        </div>
      </div>
      <button class="primary" type="button" data-word-retry style="margin-top:12px">Попробовать ещё раз</button>` : ''}`;
}
