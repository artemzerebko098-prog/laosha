import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';
import { chromium } from 'playwright';

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
];
const THEMES = ['light', 'dark'];

function listen(app) {
  const server = http.createServer(app.handle);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function overflowProblems(page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const problems = [];
    if (document.documentElement.scrollWidth > width + 2) {
      problems.push(`document ${document.documentElement.scrollWidth}>${width}`);
    }
    for (const el of document.querySelectorAll('#view, .view, .practice-card, .error-row, .lesson-step, .tabbar')) {
      if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
        problems.push(`${el.className || el.id} ${el.scrollWidth}>${el.clientWidth}`);
      }
    }
    return problems;
  });
}

async function clickText(page, text) {
  await page.getByRole('button', { name: text, exact: true }).click();
}

async function walkToQuiz(page) {
  for (let step = 0; step < 24; step += 1) {
    if (await page.locator('[data-lesson-option]').count()) return;
    const checkButtons = page.locator('[data-lesson-check]');
    if (await checkButtons.count() && !(await page.locator('[data-action="lesson-next"]').count())) {
      await clickText(page, 'ровно и высоко');
    }
    const next = page.locator('[data-action="lesson-next"]');
    if (await next.count()) {
      await next.click();
      await page.waitForTimeout(80);
      continue;
    }
    break;
  }
  await page.locator('[data-lesson-option]').first().waitFor({ timeout: 8000 });
}

async function answerQuiz(page, missQuestion) {
  const answers = {
    'Как звучит слог mā?': 'ровно и высоко',
    'Чем q отличается от j?': missQuestion === 'q' ? 'q всегда звонкий' : 'q произносят с сильным придыханием',
    'Как обычно звучит nǐ hǎo в живой речи?': 'ní hǎo',
    'Что происходит в паре hěn hǎo?': 'первый третий тон становится вторым',
    'Какая пара отличается выдохом?': 'j и q',
  };
  for (let i = 0; i < 5; i += 1) {
    const title = (await page.locator('h2').first().innerText()).trim();
    const answer = answers[title];
    if (!answer) throw new Error(`unknown quiz question: ${title}`);
    await clickText(page, answer);
    await page.locator('[data-action="lesson-quiz-next"]').click();
    await page.waitForTimeout(80);
  }
  await page.getByText('Ты познакомился с 9 новыми словами').waitFor({ timeout: 8000 });
}

async function runScenario(browser, base, viewport, theme) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('pageerror', (error) => consoleErrors.push(String(error)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  await page.addInitScript((themeName) => {
    localStorage.setItem('laosha.tour.done', '1');
    localStorage.setItem('laosha.theme', themeName);
  }, theme);
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.getByText('Начать первый урок').click();
  await page.locator('[data-action="lesson-next"]').waitFor();

  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/lessons/tones/progress') && response.request().method() === 'POST'),
    page.locator('[data-action="lesson-next"]').click(),
  ]);
  await page.getByText('Пять мелодий слога ma').waitFor();
  await page.locator('[data-action="go-lessons"]').click();
  await page.locator('[data-lesson="tones"]').first().click();
  await page.getByText('Пять мелодий слога ma').waitFor();

  await walkToQuiz(page);
  const vocabCounts = [];
  // The walker already passed vocab; confirm the quiz is the mandatory check.
  await answerQuiz(page, 'q');

  await page.locator('[data-nav="practice"]').click();
  await page.getByText('1 ошибка на разбор').waitFor({ timeout: 8000 });
  const practiceOverflow = await overflowProblems(page);
  await page.locator('[data-action="start-errors"]').click();
  await page.getByText('Чем q отличается от j?').waitFor();
  await page.getByText('Буква q произносится с сильным выдохом').waitFor();
  await page.locator('[data-open-error]').click();
  await clickText(page, 'q произносят с сильным придыханием');
  await page.getByText('Сейчас ошибок нет.').waitFor({ timeout: 8000 });

  await page.locator('[data-nav="profile"]').click();
  await page.getByText('изучаю').waitFor();
  await page.getByText('выучено').waitFor();
  const profileOverflow = await overflowProblems(page);
  await page.locator('[data-nav="practice"]').click();
  const again = await overflowProblems(page);

  await context.close();
  const fontNoise = consoleErrors.filter((text) => !/fonts\.googleapis|fonts\.gstatic|Failed to load resource/.test(text));
  return {
    viewport: `${viewport.width}x${viewport.height}`,
    theme,
    vocabCounts,
    overflow: [...practiceOverflow, ...profileOverflow, ...again],
    consoleErrors: fontNoise,
  };
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-e2e-'));
const app = await createApp({ dataPath: path.join(dir, 'e2e.sqlite') });
const { server, port } = await listen(app);
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const results = [];
try {
  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      results.push(await runScenario(browser, `http://127.0.0.1:${port}`, viewport, theme));
    }
  }
} finally {
  await browser.close();
  server.close();
  await app.close();
}

const failed = results.filter((item) => item.overflow.length || item.consoleErrors.length);
console.log(JSON.stringify(results, null, 2));
if (failed.length) {
  console.error('E2E failed');
  process.exit(1);
}
console.log('E2E ok');
