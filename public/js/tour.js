import { TOUR_KEY } from './config.js';

const STEPS = [
  {
    title: 'Привет, я Лаоша',
    text: 'Это спокойное приложение для китайского. Внизу четыре раздела: Учить, Мои слова, Уроки и Профиль. Можно нажимать карточки, кнопки и вкладки — ничего страшного не случится.',
  },
  {
    title: 'Карточка открывается касанием',
    text: 'Нажмите на карточку, чтобы перевернуть её. Переключатель сверху прячет или показывает пиньинь. Динамик читает слово, а после переворота можно оценить: снова, трудно, хорошо или легко.',
  },
  {
    title: 'Есть разные виды практики',
    text: 'На экране «Учить» живут квиз, сборка предложений, прописи и игра «Лаоша ловит иероглифы». Это короткие упражнения, не экзамен.',
  },
  {
    title: 'Уроки и свои слова',
    text: 'В «Уроках» короткие объяснения и слова, которые можно добавить в колоду. В «Мои слова» можно найти запись или добавить новую — пиньинь можно набрать без тонов.',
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
