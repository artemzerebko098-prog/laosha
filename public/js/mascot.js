export const MASCOT = {
  tea: '/img/laosha-tea.png',
  happy: '/img/laosha-happy.png',
  support: '/img/laosha-support.png',
  write: '/img/laosha-write.png',
  teach: '/img/laosha-teach.png',
};

export function mascotSrc(emotion = 'tea') {
  return MASCOT[emotion] || MASCOT.tea;
}

export function mascotImg(emotion, className, alt = 'Лаоша') {
  return `<img class="${className}" src="${mascotSrc(emotion)}" alt="${alt}">`;
}

const LINES = {
  streak: ['Молодец!', 'Отлично!', 'Так держать, давай вперёд!', 'Здорово, тоны на месте!', 'Хороший темп!'],
  session: ['Отличная сессия.', 'Так держать, давай вперёд!', 'Хороший темп!'],
  quiz: ['Отлично!', 'Молодец!', 'Хороший темп!'],
  sentence: ['Здорово, тоны на месте!', 'Отлично!', 'Молодец!'],
  lesson: ['Так держать, давай вперёд!', 'Отлично!', 'Молодец!'],
  write: ['Черты на месте!', 'Красиво написано.', 'Молодец!', 'Так держать!'],
  game: ['Ловко поймал!', 'Отлично!', 'Хороший темп!', 'Молодец!', 'Фонарик твой!'],
  tea: ['Чай заварился. Можно выдохнуть.', 'Тёплый глоток за сегодняшнюю практику.', 'Лаоша уже налил чай.'],
};

let timer = 0;
let lastIndex = -1;

function pick(kind) {
  const list = LINES[kind] || LINES.streak;
  let index = Math.floor(Math.random() * list.length);
  if (list.length > 1 && index === lastIndex) index = (index + 1) % list.length;
  lastIndex = index;
  return list[index];
}

export function praise(kind = 'streak') {
  const peek = document.getElementById('peek');
  const text = document.getElementById('peek-text');
  const figure = peek?.querySelector('.peek-figure');
  if (!peek || !text) return;
  if (figure) figure.src = kind === 'tea' ? MASCOT.tea : MASCOT.happy;
  text.textContent = pick(kind);
  peek.classList.add('show');
  window.clearTimeout(timer);
  timer = window.setTimeout(() => peek.classList.remove('show'), 2800);
}

export function dismissPraise() {
  document.getElementById('peek')?.classList.remove('show');
  window.clearTimeout(timer);
}

export function bindPraise() {
  document.getElementById('peek')?.addEventListener('click', dismissPraise);
}
