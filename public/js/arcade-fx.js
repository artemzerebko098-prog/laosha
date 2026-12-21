export function createFx() {
  return { particles: [], pops: [], shake: 0, bounce: 0 };
}

export function burst(fx, x, y, color = '#D4A553', count = 16) {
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

export function popup(fx, x, y, text, color = '#D4A553') {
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
    skyTop: light ? '#F8F6F0' : '#111318',
    skyBot: light ? '#F1EFE9' : '#1C1F26',
    cloud: light ? 'rgba(255,255,255,0.7)' : 'rgba(246,244,238,0.06)',
    lantern: light ? '#C83F32' : '#EF6250',
    lanternDark: light ? '#A33228' : '#C44A3C',
    gold: light ? '#C99A45' : '#E5BA66',
    ink: light ? '#202124' : '#F6F4EE',
    muted: light ? '#63666D' : '#B2B7C1',
    glow: 'transparent',
    basket: light ? '#C99A45' : '#E5BA66',
    line: light ? 'rgba(32,33,36,0.18)' : 'rgba(246,244,238,0.18)',
  };
}

export function drawSky(ctx, width, height, paint, t = 0) {
  ctx.fillStyle = paint.skyTop;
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

}

export function drawLanternBody(ctx, x, y, hanzi, paint, { scale = 1, glow = false } = {}) {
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
  ctx.fillStyle = paint.lantern;
  ctx.beginPath();
  ctx.ellipse(0, 2, 24, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = paint.lanternDark;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = paint.gold;
  ctx.fillRect(-8, 26, 16, 5);
  ctx.beginPath();
  ctx.moveTo(0, 31);
  ctx.lineTo(0, 40);
  ctx.strokeStyle = paint.gold;
  ctx.stroke();
  ctx.fillStyle = '#fff6e4';
  ctx.font = `700 ${hanzi.length > 2 ? 13 : hanzi.length > 1 ? 16 : 20}px "Noto Sans SC", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(hanzi, 0, 3);
  ctx.restore();
}
