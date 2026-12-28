import { readHighScore } from '/shared/arcade.js';
import { currentWarriorStage, getMarathonLevel, loadMarathonProgress } from '/shared/marathon.js';
import { isMuted } from './sfx.js';
import { mascotImg } from './mascot.js';

export const GAMES = [
  {
    id: 'tones',
    action: 'open-tones',
    title: 'Тоновые горки',
    blurb: 'Послушай и угадай один из 4 тонов · тренирует слух.',
    cover: '/img/game-tones.svg',
    tone: 'tones',
  },
  {
    id: 'lanterns',
    action: 'open-lanterns',
    title: 'Лопай фонарики',
    blurb: 'Одной рукой лопай фонарик, который подходит к подсказке.',
    cover: '/img/game-lanterns.jpg',
    tone: 'lanterns',
  },
  {
    id: 'mahjong',
    action: 'open-mahjong',
    title: 'Маджонг-блиц',
    blurb: 'За 60 секунд собирай пары: иероглиф и перевод или пиньинь.',
    cover: '/img/game-mahjong.jpg',
    tone: 'mahjong',
  },
  {
    id: 'marathon',
    action: 'open-marathon',
    title: 'Марафон воина',
    badge: 'Продвинутая',
    blurb: '10 уровней на время: прокачай Лаошу от новичка до легендарного воина.',
    cover: '/img/warrior-10.webp',
    tone: 'marathon',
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
      <p>${missed.length ? 'Эти слова лучше повторить в карточках.' : 'Ошибок в этом раунде нет. Можно сыграть ещё или вернуться к плану дня.'}</p>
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
        <h2>Игры с Лаошей</h2>
        <p>Три быстрые игры на изученных словах и продвинутый марафон на 10 уровней.</p>
      </div>
    </section>
    <div class="row arcade-tools">
      <p class="lede grow">Выбери игру</p>
      <button class="chip mute-btn" type="button" data-action="toggle-mute">${muted ? 'Звук выкл.' : 'Звук вкл.'}</button>
    </div>
    <div class="game-cards">
      ${GAMES.map((game) => `
        <button class="game-card ${game.tone}" type="button" data-action="${game.action}">
          <img class="game-cover" src="${game.cover}" alt="">
          <span class="game-card-body">
            <span class="game-card-title-row">
              <strong>${game.title}</strong>
              ${game.badge ? `<span class="game-badge">${game.badge}</span>` : ''}
            </span>
            <span>${game.blurb}</span>
            <em>${game.id === 'marathon' ? (() => {
              const p = loadMarathonProgress();
              const stage = currentWarriorStage(p);
              return `Уровень ${stage}/10 · ${getMarathonLevel(stage).shortRank}`;
            })() : `Рекорд: ${readHighScore(game.id)}`}</em>
          </span>
        </button>`).join('')}
    </div>`;
}
