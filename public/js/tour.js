import { TOUR_KEY } from './config.js';

const STEPS = [
  {
    title: 'Привет, я Лаоша',
    text: 'Это спокойное приложение для китайского. Внизу четыре раздела: Учить, Игры, Уроки и Профиль. Можно нажимать карточки, кнопки и вкладки — ничего страшного не случится.',
  },
  {
    title: 'Карточка открывается касанием',
    text: 'Нажмите на карточку, чтобы перевернуть её. Переключатель сверху прячет или показывает пиньинь. Динамик читает слово, а после переворота можно оценить: снова, трудно, хорошо или легко.',
  },
  {
    title: 'Учить — классика и свои слова',
    text: 'На экране «Учить» живут карточки, квиз, сборка предложений и прописи. Рядом вкладка «Мои слова»: там можно найти запись или добавить новую — пиньинь набирается без тонов.',
  },
  {
    title: 'Игры, уроки и профиль',
    text: 'Во вкладке «Игры» три мини-игры: ловля иероглифов, фонарики и маджонг-блиц. В «Уроках» короткие объяснения. В «Профиле» тема, обучение, справка и синхронизация.',
  },
];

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

export function startTour({ force = false } = {}) {
  if (!force && tourDone()) return;
  const root = document.getElementById('tour');
  if (!root) return;
  let step = 0;

  const paint = () => {
    const item = STEPS[step];
    const last = step === STEPS.length - 1;
    root.hidden = false;
    root.innerHTML = `
      <div class="tour-card" role="dialog" aria-modal="true" aria-label="Мини-обучение">
        <div class="tour-top">
          <img class="hero-avatar" src="/images/laosha-avatar.jpg" alt="Лаоша">
          <div>
            <p class="eyebrow">мини-обучение · ${step + 1} из ${STEPS.length}</p>
            <h3>${item.title}</h3>
          </div>
        </div>
        <p class="lede">${item.text}</p>
        <div class="tour-steps" aria-hidden="true">
          ${STEPS.map((_, index) => `<i class="${index <= step ? 'on' : ''}"></i>`).join('')}
        </div>
        <div class="tour-actions">
          <button class="ghost" type="button" data-tour="skip">Пропустить</button>
          <button class="primary" type="button" data-tour="next">${last ? 'Понятно' : 'Дальше'}</button>
        </div>
      </div>`;
    root.querySelector('[data-tour="skip"]').onclick = () => {
      markTourDone();
      closeTour();
    };
    root.querySelector('[data-tour="next"]').onclick = () => {
      if (last) {
        markTourDone();
        closeTour();
        return;
      }
      step += 1;
      paint();
    };
  };

  paint();
}
