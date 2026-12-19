import test from 'node:test';
import assert from 'node:assert/strict';
import { SHARE_CONFIG } from '../public/js/config.js';

class FakeClassList {
  constructor(node) {
    this.node = node;
  }
}

class FakeNode {
  constructor(tagName = 'div') {
    this.tagName = String(tagName).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attributes = {};
    this.listeners = {};
    this.style = {};
    this.hidden = false;
    this.className = '';
    this.id = '';
    this.value = '';
    this.href = '';
    this.textContent = '';
    this.isConnected = true;
    this.onclick = null;
    this._html = '';
    this.dataset = {};
    this.selected = false;
  }

  set innerHTML(html) {
    this._html = String(html ?? '');
    this.children = [];
    if (this._html) parseInto(this, this._html);
  }

  get innerHTML() {
    return this._html;
  }

  setAttribute(name, value) {
    const key = String(name);
    const val = String(value);
    this.attributes[key] = val;
    if (key === 'id') this.id = val;
    if (key === 'class') this.className = val;
    if (key === 'href') this.href = val;
    if (key === 'value') this.value = val;
    if (key.startsWith('data-')) {
      const dataKey = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[dataKey] = val;
    }
  }

  getAttribute(name) {
    if (name === 'id') return this.id || null;
    if (name === 'href') return this.href || this.attributes.href || null;
    return this.attributes[name] ?? null;
  }

  appendChild(child) {
    child.parentNode = this;
    child.isConnected = true;
    this.children.push(child);
    return child;
  }

  remove() {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter((item) => item !== this);
    this.parentNode = null;
    this.isConnected = false;
  }

  addEventListener(type, handler) {
    (this.listeners[type] ||= []).push(handler);
  }

  removeEventListener(type, handler) {
    this.listeners[type] = (this.listeners[type] || []).filter((item) => item !== handler);
  }

  dispatch(type, event = {}) {
    const payload = { type, target: this, preventDefault() {}, ...event };
    if (type === 'click' && typeof this.onclick === 'function') this.onclick(payload);
    for (const handler of this.listeners[type] || []) handler(payload);
    return payload;
  }

  click() {
    this.dispatch('click');
  }

  focus() {
    this.focused = true;
    this.dispatch('focus');
  }

  select() {
    this.selected = true;
  }

  setSelectionRange() {
    this.selected = true;
  }

  matches(selector) {
    return matchSelector(this, selector);
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const found = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (matchSelector(child, selector)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }
}

function matchSelector(node, selector) {
  if (selector.startsWith('#')) return node.id === selector.slice(1);
  if (selector.startsWith('.')) {
    return String(node.className).split(/\s+/).includes(selector.slice(1));
  }
  const data = selector.match(/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/);
  if (data) {
    const attr = data[1];
    const expected = data[2];
    const actual = node.getAttribute(attr);
    if (expected == null) return actual != null || Boolean(node.dataset[attr.replace(/^data-/, '').replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())]);
    return actual === expected;
  }
  return node.tagName === selector.toUpperCase();
}

function parseAttrs(source, node) {
  const attrRe = /([:@A-Za-z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let match;
  while ((match = attrRe.exec(source))) {
    const name = match[1];
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    node.setAttribute(name, value);
    if (name === 'readonly') node.readOnly = true;
  }
}

function parseInto(root, html) {
  const tokens = String(html).split(/(<[^>]+>)/g).filter((part) => part !== '');
  const stack = [root];
  for (const token of tokens) {
    if (token.startsWith('</')) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    if (token.startsWith('<')) {
      const selfClosing = /\/>$/.test(token) || /^<(input|img|br|meta|link)\b/i.test(token);
      const inner = token.replace(/^<\/?/, '').replace(/\/?>$/, '');
      const space = inner.search(/\s/);
      const tag = (space === -1 ? inner : inner.slice(0, space)).replace(/\/$/, '');
      const node = new FakeNode(tag);
      if (space !== -1) parseAttrs(inner.slice(space), node);
      if (node.attributes.value != null) node.value = node.attributes.value;
      stack[stack.length - 1].appendChild(node);
      if (!selfClosing) stack.push(node);
      continue;
    }
    const text = token.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const parent = stack[stack.length - 1];
    parent.textContent = `${parent.textContent || ''}${text}`;
  }
}

function installDom({ origin = 'https://laosha.test' } = {}) {
  const body = new FakeNode('body');
  const sheet = new FakeNode('div');
  sheet.id = 'sheet';
  sheet.hidden = true;
  const toasts = new FakeNode('div');
  toasts.id = 'toasts';
  body.appendChild(sheet);
  body.appendChild(toasts);

  const documentListeners = {};
  const document = {
    body,
    hidden: false,
    getElementById(id) {
      if (id === 'sheet') return sheet;
      if (id === 'toasts') return toasts;
      return body.querySelector(`#${id}`);
    },
    createElement(tag) {
      return new FakeNode(tag);
    },
    execCommand() {
      return document._copyOk !== false;
    },
    addEventListener(type, handler) {
      (documentListeners[type] ||= []).push(handler);
    },
    removeEventListener(type, handler) {
      documentListeners[type] = (documentListeners[type] || []).filter((item) => item !== handler);
    },
    dispatch(type, event) {
      for (const handler of documentListeners[type] || []) handler(event);
    },
    _copyOk: true,
  };

  const windowObj = {
    location: { origin },
    Telegram: undefined,
    setTimeout,
    clearTimeout,
  };

  const define = (name, value) => {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value,
    });
  };
  define('window', windowObj);
  define('document', document);
  define('navigator', {
    share: undefined,
    canShare: undefined,
    clipboard: undefined,
  });

  return { document, window: windowObj, sheet, toasts, body };
}

async function loadShare() {
  return import(`../public/js/share.js?test=${Date.now()}-${Math.random()}`);
}

test('resolveShareUrl prefers SHARE_CONFIG.url and otherwise uses origin', async () => {
  installDom({ origin: 'https://laosha.test' });
  const share = await loadShare();
  const previous = SHARE_CONFIG.url;
  try {
    SHARE_CONFIG.url = '';
    assert.equal(share.resolveShareUrl(), 'https://laosha.test');
    SHARE_CONFIG.url = '  https://t.me/laosha_bot/app  ';
    assert.equal(share.resolveShareUrl(), 'https://t.me/laosha_bot/app');
  } finally {
    SHARE_CONFIG.url = previous;
  }
});

test('shareLinks encode Telegram, WhatsApp and VK destinations', async () => {
  installDom();
  const share = await loadShare();
  const links = share.shareLinks('https://laosha.test/', 'Привет друг');
  assert.equal(
    links.telegram,
    'https://t.me/share/url?url=https%3A%2F%2Flaosha.test%2F&text=%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82%20%D0%B4%D1%80%D1%83%D0%B3',
  );
  assert.match(links.whatsapp, /^https:\/\/wa\.me\/\?text=/);
  assert.match(decodeURIComponent(links.whatsapp), /Привет друг https:\/\/laosha.test\//);
  assert.match(links.vk, /^https:\/\/vk\.com\/share\.php\?url=/);
  assert.match(links.vk, /title=/);
});

test('share sheet fallback shows URL, copy control and messenger links', async () => {
  const env = installDom({ origin: 'https://laosha.test' });
  const share = await loadShare();
  const opened = share.openShareSheet({
    title: 'Поделиться «Лаошей»',
    text: SHARE_CONFIG.text,
    url: 'https://laosha.test',
    selectUrl: true,
  });
  assert.equal(opened, true);
  assert.equal(env.sheet.hidden, false);
  assert.match(env.sheet.innerHTML, /Поделиться «Лаошей»/);
  assert.match(env.sheet.innerHTML, /type="text"/);
  assert.match(env.sheet.innerHTML, /readonly/);
  const input = env.sheet.querySelector('#share-url');
  assert.equal(input.value, 'https://laosha.test');
  assert.equal(input.selected, true);
  const telegram = env.sheet.querySelector('[data-share-telegram]');
  const whatsapp = env.sheet.querySelector('[data-share-whatsapp]');
  const vk = env.sheet.querySelector('[data-share-vk]');
  assert.equal(telegram.getAttribute('target'), '_blank');
  assert.equal(telegram.getAttribute('rel'), 'noopener noreferrer');
  assert.match(telegram.href, /^https:\/\/t\.me\/share\/url\?/);
  assert.match(whatsapp.href, /^https:\/\/wa\.me\/\?text=/);
  assert.match(vk.href, /^https:\/\/vk\.com\/share\.php\?/);
  assert.equal(env.sheet.querySelector('[data-share-copy]').textContent.includes('Скопировать ссылку') || env.sheet.innerHTML.includes('Скопировать ссылку'), true);

  env.sheet.onclick({ target: env.sheet });
  assert.equal(env.sheet.hidden, true);

  share.openShareSheet({ url: 'https://laosha.test' });
  env.sheet.querySelector('[data-share-close]').click();
  assert.equal(env.sheet.hidden, true);

  share.openShareSheet({ url: 'https://laosha.test' });
  env.document.dispatch('keydown', { key: 'Escape', preventDefault() {} });
  assert.equal(env.sheet.hidden, true);
});

test('shareApp opens the sheet when native share is missing or rejected', async () => {
  const env = installDom({ origin: 'https://laosha.test' });
  const share = await loadShare();

  const missing = await share.shareApp();
  assert.equal(missing.method, 'sheet');
  assert.equal(env.sheet.hidden, false);
  assert.equal(env.sheet.querySelector('#share-url').value, 'https://laosha.test');
  share.closeShareSheet();

  navigator.share = async () => {
    const error = new Error('denied');
    error.name = 'NotAllowedError';
    throw error;
  };
  const denied = await share.shareApp();
  assert.equal(denied.method, 'sheet');
  assert.equal(env.sheet.hidden, false);
  share.closeShareSheet();

  navigator.canShare = () => false;
  let shareCalls = 0;
  navigator.share = async () => {
    shareCalls += 1;
  };
  const blocked = await share.shareApp();
  assert.equal(blocked.method, 'sheet');
  assert.equal(shareCalls, 0);
  share.closeShareSheet();

  navigator.canShare = undefined;
  navigator.share = async () => {
    const error = new Error('cancel');
    error.name = 'AbortError';
    throw error;
  };
  const cancelled = await share.shareApp();
  assert.equal(cancelled.method, 'cancel');
  assert.equal(env.sheet.hidden, true);
});

test('shareApp ignores a second tap while native share is in flight', async () => {
  installDom({ origin: 'https://laosha.test' });
  const share = await loadShare();
  let release;
  let calls = 0;
  navigator.share = () => {
    calls += 1;
    return new Promise((resolve) => {
      release = resolve;
    });
  };

  const first = share.shareApp();
  assert.equal(share.isShareInFlight(), true);
  const second = await share.shareApp();
  assert.equal(second.method, 'busy');
  assert.equal(calls, 1);
  release();
  const done = await first;
  assert.equal(done.method, 'share');
  assert.equal(share.isShareInFlight(), false);
});

test('Telegram Mini App prefers openTelegramLink and otherwise opens the sheet', async () => {
  const env = installDom({ origin: 'https://laosha.test' });
  const opened = [];
  window.Telegram = {
    WebApp: {
      initData: 'query_id=1',
      platform: 'ios',
      openTelegramLink(url) {
        opened.push(url);
      },
    },
  };
  const share = await loadShare();
  const telegram = await share.shareApp();
  assert.equal(telegram.method, 'telegram');
  assert.equal(opened.length, 1);
  assert.match(opened[0], /^https:\/\/t\.me\/share\/url\?/);
  assert.equal(env.sheet.hidden, true);

  window.Telegram.WebApp.openTelegramLink = () => {
    throw new Error('bridge failed');
  };
  const fallback = await share.shareApp();
  assert.equal(fallback.method, 'sheet');
  assert.equal(env.sheet.hidden, false);
  const link = env.sheet.querySelector('[data-share-telegram]');
  let intercepted = false;
  link.dispatch('click', {
    preventDefault() {
      intercepted = true;
    },
  });
  assert.equal(intercepted, true);
});

test('copyAppLink copies immediately and opens the sheet if both copy paths fail', async () => {
  const env = installDom({ origin: 'https://laosha.test' });
  const share = await loadShare();
  let clipboardValue = '';
  navigator.clipboard = {
    async writeText(value) {
      clipboardValue = value;
    },
  };
  const copied = await share.copyAppLink();
  assert.equal(copied.method, 'copy');
  assert.equal(copied.ok, true);
  assert.equal(clipboardValue, 'https://laosha.test');
  assert.equal(env.toasts.children.length > 0, true);

  env.document._copyOk = false;
  navigator.clipboard = {
    async writeText() {
      throw new Error('denied');
    },
  };
  const failed = await share.copyAppLink();
  assert.equal(failed.method, 'sheet');
  assert.equal(failed.ok, false);
  assert.equal(env.sheet.hidden, false);
  assert.equal(env.sheet.querySelector('#share-url').selected, true);
});

test('score share uses the score preview as the sheet title', async () => {
  const env = installDom({ origin: 'https://laosha.test' });
  const share = await loadShare();
  const text = share.scoreShareText(12);
  const result = await share.shareApp(text);
  assert.equal(result.method, 'sheet');
  assert.match(env.sheet.innerHTML, /Набрал 12 очков/);
});
