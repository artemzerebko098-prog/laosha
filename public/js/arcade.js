import { readHighScore } from '/shared/arcade.js';
import { isMuted } from './sfx.js';
import { mascotImg } from './mascot.js';

export const GAMES = [
  {
    id: 'catcher',
    action: 'open-catcher',
    title: 'Лаоша ловит иероглифы',
    blurb: 'Журавль с корзинкой ловит нужный знак среди фонариков.',
    cover: '/img/game-catch.jpg',
    tone: 'catcher',
  },
  {
    id: 'lanterns',
    action: 'open-lanterns',
    title: 'Лопай фонарики',
    blurb: 'Одной рукой лопайте фонарик, который подходит к подсказке.',
    cover: '/img/game-lanterns.jpg',
    tone: 'lanterns',
  },
  {
    id: 'mahjong',
    action: 'open-mahjong',
    title: 'Маджонг-блиц',
    blurb: 'За 60 секунд собирайте пары: иероглиф и перевод или пиньинь.',
    cover: '/img/game-mahjong.jpg',
    tone: 'mahjong',
  },
];

export function renderArcadeSummary(state, { esc, replay = 'Сыграть ещё раз', back = 'go-games' } = {}) {
  const missed = [];
  const seen = new Set();
  for (const word of state.missedWords || []) {
    if (!word?.hanzi || seen.has(word.hanzi)) continue;
    seen.add(word.hanzi);
    missed.push(word);
  }
  const record = (state.score || 0) > 0 && (state.score || 0) >= (state.best || 0);
  return `
    <button class="back-link" type="button" data-action="go-games">← К играм</button>
    <div class="summary">
      <p class="eyebrow">итог раунда</p>
      <h2>${state.score} ${state.score === 1 ? 'очко' : 'очков'}</h2>
      ${record ? '<p class="record-badge">Новый рекорд</p>' : `<p class="lede">Рекорд: ${state.best || 0}</p>`}
    </div>
    <div class="stats">
      <div class="stat"><b>${state.hits || 0}</b><span>верных ответов</span></div>
      <div class="stat"><b>${state.misses || 0}</b><span>ошибок</span></div>
    </div>
    <div class="callout">
      <strong>Слова к повторению</strong>
      <p>${missed.length ? 'Эти слова лучше спокойно повторить в карточках.' : 'Ошибок в этом раунде нет. Можно сыграть ещё или вернуться к плану дня.'}</p>
    </div>
    <div class="stack">
      ${missed.map((item) => `<div class="word"><span class="hanzi-sm">${esc(item.hanzi)}</span><strong>${esc(item.translation || '')}</strong><em>${esc(item.pinyin || '')}</em></div>`).join('')}
      ${missed.length ? '<button class="primary" type="button" data-action="review-game-misses">Повторить ошибки</button>' : ''}
      <button class="${missed.length ? 'ghost' : 'primary'}" type="button" data-action="game-start">${esc(replay)}</button>
      <button class="ghost" type="button" data-action="share-score">Поделиться с другом</button>
      <button class="ghost" type="button" data-action="${esc(back)}">К началу игры</button>
    </div>`;
}

export function renderGamesLobby() {
  const muted = isMuted();
  return `
    <section class="hello arcade-hello">
      ${mascotImg('tea', 'hero-avatar', 'Лаоша')}
      <div>
        <p class="eyebrow">игры</p>
        <h2>Праздничная аркада</h2>
        <p>Три короткие игры на изученных словах. Свободную практику можно включить отдельно.</p>
      </div>
    </section>
    <div class="row arcade-tools">
      <p class="lede grow">Выберите игру</p>
      <button class="chip mute-btn" type="button" data-action="toggle-mute">${muted ? 'Звук выкл.' : 'Звук вкл.'}</button>
    </div>
    <div class="game-cards">
      ${GAMES.map((game) => `
        <button class="game-card ${game.tone}" type="button" data-action="${game.action}">
          <img class="game-cover" src="${game.cover}" alt="">
          <span class="game-card-body">
            <strong>${game.title}</strong>
            <span>${game.blurb}</span>
            <em>Рекорд: ${readHighScore(game.id)}</em>
          </span>
        </button>`).join('')}
    </div>`;
}
