import { readHighScore } from '/shared/arcade.js';
import { isMuted } from './sfx.js';

export const GAMES = [
  {
    id: 'catcher',
    action: 'open-catcher',
    title: 'Лаоша ловит иероглифы',
    blurb: 'Журавль с корзинкой ловит нужный знак среди фонариков.',
    icon: '🏮',
    tone: 'catcher',
  },
  {
    id: 'lanterns',
    action: 'open-lanterns',
    title: 'Лопай фонарики',
    blurb: 'Одной рукой лопайте фонарик, который подходит к подсказке.',
    icon: '✨',
    tone: 'lanterns',
  },
  {
    id: 'mahjong',
    action: 'open-mahjong',
    title: 'Маджонг-блиц',
    blurb: 'За 60 секунд собирайте пары: иероглиф и перевод или пиньинь.',
    icon: '🀄',
    tone: 'mahjong',
  },
];

export function renderGamesLobby() {
  const muted = isMuted();
  return `
    <section class="hello arcade-hello">
      <img class="hero-avatar" src="/images/laosha-avatar.jpg" alt="Лаоша">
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
          <span class="game-card-icon" aria-hidden="true">${game.icon}</span>
          <span class="game-card-body">
            <strong>${game.title}</strong>
            <span>${game.blurb}</span>
            <em>Рекорд: ${readHighScore(game.id)}</em>
          </span>
        </button>`).join('')}
    </div>`;
}
