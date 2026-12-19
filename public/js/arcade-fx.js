export function createFx() {
  return { particles: [], pops: [], shake: 0, bounce: 0 };
}

export function burst(fx, x, y, color = '#f0c36a', count = 16) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const speed = 40 + Math.random() * 90;
    fx.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 20,
      life: 0.45 + Math.random() * 0.25,
      max: 0.7,
      color,
      size: 2 + Math.random() * 3,
    });
  }
}

export function popup(fx, x, y, text, color = '#f6d889') {
  fx.pops.push({ x, y, text, color, life: 0.9, max: 0.9 });
}

export function stepFx(fx, dt) {
  fx.shake = Math.max(0, fx.shake - dt * 4);
  fx.bounce = Math.max(0, fx.bounce - dt * 3.2);
  fx.particles = fx.particles.filter((p) => {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 80 * dt;
    return p.life > 0;
  });
  fx.pops = fx.pops.filter((p) => {
    p.life -= dt;
    p.y -= 28 * dt;
    return p.life > 0;
  });
}

export function drawFx(ctx, fx) {
  for (const p of fx.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of fx.pops) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.font = '700 18px Manrope, sans-serif';
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
}

export function themeStage() {
  const light = document.documentElement.getAttribute('data-theme') === 'light';
  return {
    light,
    skyTop: light ? '#f3c98a' : '#1a1424',
    skyBot: light ? '#f7efe0' : '#0f1724',
    cloud: light ? 'rgba(255,255,255,0.55)' : 'rgba(255,236,210,0.08)',
    lantern: light ? '#d6453a' : '#e24b3c',
    lanternDark: light ? '#a3322c' : '#9d2d28',
    gold: light ? '#c4923a' : '#e0b45a',
    ink: light ? '#2a241e' : '#fff6e8',
    muted: light ? '#6d645b' : '#cbbba6',
    glow: light ? 'rgba(214, 90, 48, 0.28)' : 'rgba(255, 176, 72, 0.28)',
    basket: light ? '#b8863d' : '#d4b483',
    line: light ? 'rgba(42,36,30,0.22)' : 'rgba(243,239,231,0.2)',
  };
}

export function drawSky(ctx, width, height, paint, t = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, paint.skyTop);
  g.addColorStop(1, paint.skyBot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = paint.cloud;
  const clouds = [
    [width * 0.18, 36 + Math.sin(t / 1400) * 4, 46],
    [width * 0.62, 58 + Math.cos(t / 1600) * 5, 58],
    [width * 0.84, 28 + Math.sin(t / 1200) * 3, 34],
  ];
  for (const [x, y, r] of clouds) {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = paint.glow;
  ctx.beginPath();
  ctx.arc(width * 0.82, 42, 28, 0, Math.PI * 2);
  ctx.fill();
}

export function drawLanternBody(ctx, x, y, hanzi, paint, { scale = 1, glow = true } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (glow) {
    ctx.fillStyle = paint.glow;
    ctx.beginPath();
    ctx.ellipse(0, 4, 34, 40, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = paint.gold;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(0, -24);
  ctx.stroke();
  ctx.fillStyle = paint.gold;
  ctx.fillRect(-8, -26, 16, 5);
  const body = ctx.createLinearGradient(0, -22, 0, 26);
  body.addColorStop(0, '#f06a4a');
  body.addColorStop(0.5, paint.lantern);
  body.addColorStop(1, paint.lanternDark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 2, 24, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 214, 140, 0.7)';
  ctx.stroke();
  ctx.fillStyle = paint.gold;
  ctx.fillRect(-8, 26, 16, 5);
  ctx.beginPath();
  ctx.moveTo(0, 31);
  ctx.lineTo(0, 40);
  ctx.strokeStyle = paint.gold;
  ctx.stroke();
  ctx.fillStyle = '#fff6e4';
  ctx.font = `700 ${hanzi.length > 2 ? 13 : hanzi.length > 1 ? 16 : 20}px "Noto Serif SC", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(hanzi, 0, 3);
  ctx.restore();
}
