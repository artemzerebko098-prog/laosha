import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_DECKS, parseStartParam, parseWordPrefill, resolveDeepLink } from '../shared/deeplinks.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Site Audit #2: word deep links parse hanzi, pinyin, translation, and slug', () => {
  const dl = resolveDeepLink('word_nihao');
  assert.deepEqual(dl, { kind: 'word', slug: 'nihao' });

  const pre = parseWordPrefill({
    location: {
      search: '?startapp=word_nihao&word=%E4%BD%A0%E5%A5%BD&pinyin=n%C7%90%20h%C7%8Eo&ru=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82&slug=nihao',
    },
  });
  assert.equal(pre.hanzi, '你好');
  assert.equal(pre.pinyin, 'nǐ hǎo');
  assert.equal(pre.translation, 'привет');
  assert.equal(pre.slug, 'nihao');

  const appCode = fs.readFileSync(path.join(ROOT, 'public/js/app.js'), 'utf8');
  assert.ok(appCode.includes('resolveWordPrefillForSheet'), 'app.js resolves word prefill');
  assert.ok(appCode.includes('card?.hanzi || hanzi'), 'wordSheet prefills hanzi');
  assert.ok(appCode.includes('card?.pinyin || pinyin'), 'wordSheet prefills pinyin');
  assert.ok(appCode.includes('card?.translation || translation'), 'wordSheet prefills translation');
});

test('Site Audit #3: all 4 thematic site decks resolve with exact titles and word lists', () => {
  assert.equal(SITE_DECKS['first-trip-china'].words.length, 12);
  assert.equal(SITE_DECKS['cdrama-phrases'].words.length, 12);
  assert.equal(SITE_DECKS['chinese-cafe'].words.length, 13);
  assert.equal(SITE_DECKS['hsk1-starter'].words.length, 12);

  const cafeHanzi = SITE_DECKS['chinese-cafe'].words.map((w) => w.hanzi);
  assert.ok(cafeHanzi.includes('面条'), 'cafe deck has 面条');
  assert.ok(cafeHanzi.includes('买单'), 'cafe deck has 买单');

  for (const slug of ['first-trip-china', 'cdrama-phrases', 'chinese-cafe', 'hsk1-starter']) {
    const resolved = resolveDeepLink(`deck_${slug}`);
    assert.equal(resolved?.kind, 'deck');
    assert.equal(resolved?.slug, slug);
    assert.equal(resolved?.deck?.title, SITE_DECKS[slug].title);
  }

  // Legacy ?startapp=tones&deck=first-trip-china still routes to the exact deck
  const param = parseStartParam({ location: { search: '?startapp=tones&deck=first-trip-china' } });
  assert.equal(param, 'deck_first-trip-china');
});

test('Site Audit #7: index.html auto-retries app.js load failure and sw.js is v26', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.ok(html.includes('window.__laoshaBoot.retried'), 'index.html retries app.js once on load error');
  assert.ok(html.includes('id="laosha-app-script"'), 'index.html tags app.js script');

  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /const CACHE = 'laosha-shell-v27'/);
  assert.ok(sw.includes('for (let attempt = 0; attempt < 2; attempt += 1)'), 'sw.js retries transient module fetch');
});
