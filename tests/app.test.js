const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const trackHtml = fs.readFileSync(path.join(root, 'track.html'), 'utf8');
const DAY = 24 * 60 * 60 * 1000;
const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const addDaysToKey = (value, days) => { const date = new Date(`${value}T12:00:00`); date.setDate(date.getDate() + days); return dayKey(date); };

function adminApp({ directory = { version: 1, shops: [] }, offline = false, githubMock = false } = {}) {
  const adminHtml = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  const copied = [], githubCalls = [];
  const dom = new JSDOM(adminHtml, { url: 'https://laundry.test/admin.html', runScripts: 'dangerously', pretendToBeVisual: true, beforeParse(window) {
    Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async text => copied.push(text) } });
    window.TextEncoder = require('node:util').TextEncoder;
    window.DhobiQR = { toSvg: text => `<svg data-value="${text}"></svg>` };
    window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    window.confirm = () => true;
    window.fetch = async (url, options) => {
      if (String(url) === './shops.json') {
        if (offline) throw new Error('offline');
        return { ok: true, status: 200, json: async () => directory };
      }
      if (githubMock && String(url).includes('api.github.com')) {
        githubCalls.push({ url: String(url), options });
        return options?.method === 'PUT' ? { ok: true, status: 201, json: async () => ({}) } : { ok: false, status: 404, json: async () => ({}) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    };
  } });
  return { dom, window: dom.window, document: dom.window.document, copied, githubCalls };
}

function app({ query = '', orders, language = 'en', rates, templates, shopName, area, sponsorConfigs, sponsorOffline = false, sponsorCaches, shopDirectory, shopOffline = false, shopCaches, githubConfig } = {}) {
  const errors = [], opened = [], fetchCalls = [], githubCalls = [], trackingCalls = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html, {
    url: `https://laundry.test/${query}`, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole,
    beforeParse(window) {
      if (orders !== undefined) window.localStorage.setItem('dhobi.orders.v1', JSON.stringify(orders));
      if (language !== 'en') window.localStorage.setItem('dhobi.language.v1', JSON.stringify(language));
      if (rates) window.localStorage.setItem('dhobi.rates.v1', JSON.stringify(rates));
      if (templates) window.localStorage.setItem('dhobi.templates.v1', JSON.stringify(templates));
      if (shopName !== undefined) window.localStorage.setItem('dhobi.shop.v1', JSON.stringify(shopName));
      if (area !== undefined) window.localStorage.setItem('dhobi_shop_area', JSON.stringify(area));
      if (sponsorCaches) for (const [key, value] of Object.entries(sponsorCaches)) window.localStorage.setItem(key, JSON.stringify(value));
      if (shopCaches) window.localStorage.setItem('dhobi.shops.cache.v1', JSON.stringify(shopCaches));
      if (githubConfig) window.localStorage.setItem('dhobi.admin.github.v1', JSON.stringify(githubConfig));
      window.TextEncoder = require('node:util').TextEncoder;
      window.DhobiQR = { toSvg: text => `<svg data-value="${text}"></svg>` };
      window.fetch = async (url, options) => {
        fetchCalls.push(String(url));
        if (String(url).includes('dhobidesk-tracking.hikmatwazir222.workers.dev/api/status/')) { trackingCalls.push({ url: String(url), options }); return { ok: true, status: 200, json: async () => ({ ok: true }) }; }
        if (String(url).includes('api.github.com')) {
          githubCalls.push({ url: String(url), options });
          return options?.method === 'PUT' ? { ok: true, status: 201, json: async () => ({}) } : { ok: false, status: 404, json: async () => ({}) };
        }
        if (String(url).endsWith('shops.json')) {
          if (shopOffline) throw new Error('offline');
          return shopDirectory ? { ok: true, status: 200, json: async () => shopDirectory } : { ok: false, status: 404, json: async () => ({}) };
        }
        if (sponsorOffline) throw new Error('offline');
        const filename = String(url).split('/').pop();
        const defaults = { 'national.json': { area: 'national', active: true, sponsorText: 'Test Sponsor', sponsorTextUr: 'ٹیسٹ اسپانسر', expiryDate: '2099-12-31', paymentRef: 'test' } };
        const config = sponsorConfigs ? sponsorConfigs[filename] : defaults[filename];
        return config ? { ok: true, status: 200, json: async () => config } : { ok: false, status: 404, json: async () => ({}) };
      };
      window.open = (...args) => { opened.push(args); return {}; };
      window.confirm = () => true;
      window.HTMLElement.prototype.scrollIntoView = function () {};
      window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
      window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    }
  });
  return { dom, window: dom.window, document: dom.window.document, opened, errors, fetchCalls, githubCalls, trackingCalls };
}

function trackApp({ shopId = 'al-madina', payload, sponsorConfigs = {} } = {}) {
  const errors = [], fetchCalls = [];
  const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(trackHtml, { url: `https://laundry.test/track.html?shopId=${encodeURIComponent(shopId)}`, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole, beforeParse(window) {
    window.fetch = async url => {
      fetchCalls.push(String(url)); const filename = String(url).split('/').pop();
      if (String(url).includes('dhobidesk-tracking.hikmatwazir222.workers.dev/api/status/')) return payload ? { ok: true, status: 200, json: async () => payload } : { ok: false, status: 404, json: async () => ({}) };
      if (filename === `${shopId}.json`) return payload ? { ok: true, status: 200, json: async () => payload } : { ok: false, status: 404, json: async () => ({}) };
      const config = sponsorConfigs[filename]; return config ? { ok: true, status: 200, json: async () => config } : { ok: false, status: 404, json: async () => ({}) };
    };
  } });
  return { dom, window: dom.window, document: dom.window.document, errors, fetchCalls };
}
const click = (document, selector) => document.querySelector(selector).click();
const setValue = (document, selector, value, event = 'input') => {
  const element = document.querySelector(selector); assert.ok(element, `Missing ${selector}`); element.value = value;
  element.dispatchEvent(new element.ownerDocument.defaultView.Event(event, { bubbles: true })); return element;
};

test('Pakistani phone normalization, pluralization, natural joins, and bill math', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const api = instance.window.LaundryApp;
  assert.equal(api.normalizePhone('0300 1234567'), '923001234567');
  assert.equal(api.normalizePhone('0300-1234567'), '923001234567');
  assert.equal(api.normalizePhone('923001234567'), '923001234567');
  assert.equal(api.normalizePhone('0300123456'), null);
  assert.equal(api.normalizePhone('12345678901'), null);
  assert.equal(api.formatOrderItems([{ name: 'Dress', qty: 1 }]), '1 Dress');
  assert.equal(api.formatOrderItems([{ name: 'Dress', qty: 3 }]), '3 Dresses');
  assert.equal(api.formatOrderItems([{ name: 'Coat', qty: 1 }]), '1 Coat');
  assert.equal(api.pluralize('Suit 2-Piece', 3), 'Suits 2-Piece');
  assert.equal(api.pluralize('Pants', 2), 'Pants');
  assert.equal(api.formatOrderItems([{ name: 'Dress', qty: 2 }, { name: 'Coat', qty: 1 }]), '2 Dresses and 1 Coat');
  assert.equal(api.formatOrderItems([{ name: 'Dress', qty: 2 }, { name: 'Coat', qty: 1 }, { name: 'Kambal', qty: 1 }]), '2 Dresses, 1 Coat and 1 Kambal');
  assert.equal(api.computeTotal([{ name: 'Dress', qty: 3, price: 250 }, { name: 'Coat', qty: 1, price: 450 }]), 1200);
});

test('single-item orders validate phone, show live bill, save, and increment token', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  setValue(document, '#qty', '4');
  assert.equal(document.querySelector('#add-order').textContent, 'Add Token #1');
  assert.match(document.querySelector('#bill-text').textContent, /4 Dresses = Rs 1,000/);
  setValue(document, '#phone', '0300 123456'); click(document, '#add-order');
  assert.match(document.querySelector('#toast').textContent, /valid Pakistani mobile/);
  assert.equal(document.querySelector('#count-pending').textContent, '0');
  setValue(document, '#phone', '0300 1234567'); click(document, '#add-order');
  assert.equal(document.querySelector('#count-pending').textContent, '1');
  assert.match(document.querySelector('.order-card').textContent, /Token #1.*0300 1234567/);
  assert.match(document.querySelector('.order-card').textContent, /4 Dresses • Rs 1,000/);
  assert.equal(document.querySelector('#token').value, '2');
  assert.equal(document.querySelector('#bill').hidden, true);
  assert.equal(document.querySelector('#item').value, '');
  assert.equal(document.querySelector('#add-order').textContent, 'Add Token #2');
  const saved = JSON.parse(window.localStorage.getItem('dhobi.orders.v1'));
  assert.equal(saved[0].phone, '923001234567'); assert.equal(saved[0].items[0].qty, 4); assert.equal(saved[0].total, 1000);
  assert.equal(instance.errors.length, 0);
});

test('multiple items stage, merge, remove, and create one token with a combined total', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  setValue(document, '#qty', '3'); click(document, '#stage-item');
  click(document, '#cat-piece');
  setValue(document, '#item', 'Coat', 'change');
  setValue(document, '#qty', '1'); click(document, '#stage-item');
  assert.equal(document.querySelectorAll('.draft-pill').length, 2);
  assert.match(document.querySelector('#bill-text').textContent, /3 Dresses and 1 Coat = Rs 1,200/);
  setValue(document, '#phone', '0300 1234567'); click(document, '#add-order');
  const stored = JSON.parse(window.localStorage.getItem('dhobi.orders.v1'))[0];
  assert.deepEqual(stored.items.map(item => item.qty), [3, 1]); assert.equal(stored.total, 1200);
  assert.match(document.querySelector('.order-card').textContent, /3 Dresses and 1 Coat • Rs 1,200/);
  assert.equal(document.querySelectorAll('.draft-pill').length, 0);
  click(document, '#cat-dress'); setValue(document, '#item', 'Dress', 'change'); setValue(document, '#qty', '2'); click(document, '#stage-item');
  document.querySelector('.draft-pill button').click();
  assert.equal(document.querySelectorAll('.draft-pill').length, 0);
});

test('phone and exact token search fields independently filter visible orders', t => {
  const now = Date.now();
  const orders = [
    { token: 43, phone: '923001234567', displayPhone: '0300 1234567', items: [{ name: 'Dress', qty: 1, price: 250 }], total: 250, status: 'pending', createdAt: now },
    { token: 44, phone: '923214567890', displayPhone: '0321 4567890', items: [{ name: 'Coat', qty: 1, price: 450 }], total: 450, status: 'pending', createdAt: now - 1 }
  ];
  const instance = app({ orders }); t.after(() => instance.dom.window.close());
  const { document } = instance;
  setValue(document, '#search-token', '43');
  assert.equal(document.querySelectorAll('.order-card').length, 1);
  assert.equal(document.querySelector('.order-card').dataset.token, '43');
  setValue(document, '#search-token', 'Token #44');
  assert.equal(document.querySelector('.order-card').dataset.token, '44');
  setValue(document, '#search-token', ''); setValue(document, '#search-phone', '0321-4567890');
  assert.equal(document.querySelector('.order-card').dataset.token, '44');
  setValue(document, '#search-phone', '0300 1234567'); setValue(document, '#search-token', '43');
  assert.equal(document.querySelector('.order-card').dataset.token, '43');
  setValue(document, '#search-token', '44');
  assert.equal(document.querySelectorAll('.order-card').length, 0);
});

test('active message template can be edited, switched, persisted, previewed, and used in WhatsApp', async t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document, window, opened } = instance;
  click(document, '#rate-open'); click(document, '#settings-messages');
  assert.equal(document.querySelectorAll('#template-list .template-card').length, 1);
  click(document, '#add-template');
  const second = document.querySelector('textarea[data-template="1"]');
  second.value = 'Hello {shop}: {items}, token {token}, total Rs {total}';
  second.dispatchEvent(new window.Event('input', { bubbles: true }));
  document.querySelector('.template-save').click();
  document.querySelectorAll('.template-card .active-toggle')[1].click();
  const persisted = JSON.parse(window.localStorage.getItem('dhobi.templates.v1'));
  assert.equal(persisted.filter(item => item.active).length, 1); assert.equal(persisted[1].active, true);
  assert.equal(persisted[0].active, false);
  assert.match(document.querySelector('#template-preview').textContent, /Hello \{shop\}: \{items\}, token \{token\}, total Rs \{total\}/);
  assert.doesNotMatch(document.querySelector('#template-preview').textContent, /3 Dresses|Token: 43|1,200/);
  document.querySelector('#rates-dialog').close();
  setValue(document, '#phone', '03001234567'); click(document, '#add-order'); await new Promise(resolve => setTimeout(resolve, 0));
  click(document, '.order-card .ready');
  const message = decodeURIComponent(opened[0][0].split('?text=')[1]);
  assert.match(opened[0][0], /^https:\/\/wa\.me\/923001234567\?text=/);
  assert.match(message, /Hello Al-Madina Dry Cleaners: 1 Dress, token 1, total Rs 250/);
  assert.match(message, /Sponsored by: Test Sponsor/);
});

test('the single polished default WhatsApp message uses the real order fields without sample data', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { window } = instance;
  assert.equal(window.LaundryApp.DEFAULT_TEMPLATES.length, 1);
  const order = { token: 8, total: 450, items: [{ name: 'Coat', qty: 1, price: 450 }] };
  const english = window.LaundryApp.makeMessage(order, '', 'en', true);
  assert.match(english, /Assalam-o-Alaikum/); assert.match(english, /1 Coat/); assert.match(english, /Token #8/); assert.match(english, /Rs 450/);
  assert.doesNotMatch(english, /43|1,200|3 Dresses/);
  const urdu = window.LaundryApp.makeMessage(order, '', 'ur', true);
  assert.match(urdu, /1 کوٹ/); assert.match(urdu, /ٹوکن نمبر 8/); assert.match(urdu, /450 روپے/);
});

test('ready moves to done, resend reopens WhatsApp, and done can return to pending', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document, opened } = instance;
  setValue(document, '#phone', '0300 1234567'); click(document, '#add-order');
  click(document, '.order-card .ready');
  assert.equal(opened.length, 1); assert.equal(document.querySelector('#count-done').textContent, '1');
  click(document, '[data-tab="done"]');
  assert.match(document.querySelector('.order-card').textContent, /Completed/);
  document.querySelector('.order-card .ready').click(); assert.equal(opened.length, 2);
  document.querySelector('.order-card .small-action:not(.edit-order)').click(); assert.equal(document.querySelector('#count-pending').textContent, '1');
});

test('soft delete, restore, and expired 30-day purge work', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  setValue(document, '#phone', '03001234567'); click(document, '#add-order'); document.querySelector('.icon-button').click();
  assert.equal(document.querySelector('#count-trash').textContent, '1'); click(document, '[data-tab="trash"]');
  assert.match(document.querySelector('.order-card').textContent, /30 days left/);
  document.querySelector('.order-card .small-action:not(.edit-order)').click(); assert.equal(document.querySelector('#count-pending').textContent, '1');
  const stale = [{ token: 7, phone: '923001234567', displayPhone: '0300 1234567', item: 'Coat', qty: 1, total: 450, status: 'trash', deletedAt: Date.now() - 30 * DAY - 1 }];
  const reload = app({ orders: stale }); t.after(() => reload.dom.window.close());
  assert.equal(reload.document.querySelector('#count-trash').textContent, '0');
  assert.deepEqual(JSON.parse(reload.window.localStorage.getItem('dhobi.orders.v1')), []);
  assert.ok(window.localStorage.getItem('dhobi.orders.v1'));
});

test('rate settings edit, add, delete, and reset defaults', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document } = instance;
  click(document, '#rate-open'); assert.equal(document.querySelector('#rates-dialog').hasAttribute('open'), true);
  assert.equal(document.querySelectorAll('.rate-row').length, 4);
  setValue(document, '.rate-row input[aria-label="Item name"]', 'Suit 2-Piece', 'change');
  assert.equal(document.querySelector('.rate-row input[aria-label="Item name"]').value, 'Dress');
  assert.match(document.querySelector('#toast').textContent, /already exists/);
  setValue(document, '.rate-row input[type="number"]', '275', 'change');
  assert.equal(document.querySelector('#item').options[0].textContent, 'Dress');
  assert.match(document.querySelector('#bill-text').textContent, /Rs 275/);
  setValue(document, '#new-name', 'No Price'); setValue(document, '#new-price', ''); click(document, '#add-rate');
  assert.equal(document.querySelectorAll('.rate-row').length, 4);
  setValue(document, '#new-name', 'Silk Scarf'); setValue(document, '#new-price', '80'); click(document, '#add-rate');
  assert.equal(document.querySelectorAll('.rate-row').length, 5); click(document, '.rate-row .delete-rate');
  assert.equal(document.querySelectorAll('.rate-row').length, 4); click(document, '#reset-rates');
  assert.equal(document.querySelector('#item').options[0].textContent, 'Dress');
});

test('language toggle switches UI direction, accessibility labels, and persistence', async t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  assert.equal(document.documentElement.lang, 'en'); assert.equal(document.documentElement.dir, 'ltr');
  const visible = document.body.cloneNode(true); visible.querySelectorAll('script').forEach(node => node.remove());
  assert.doesNotMatch(visible.textContent, /اردو|آرڈر/);
  click(document, '#lang-ur'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(document.documentElement.lang, 'ur'); assert.equal(document.documentElement.dir, 'rtl');
  assert.equal(document.querySelector('#shop-subtitle').textContent, 'جوہر ٹاؤن • دھوبی ڈیسک');
  assert.equal(document.querySelector('#cat-dress').textContent, 'لباس');
  assert.equal(document.querySelector('#qty-plus').getAttribute('aria-label'), 'تعداد بڑھائیں');
  assert.equal(window.localStorage.getItem('dhobi.language.v1'), '"ur"');
  click(document, '#lang-en'); assert.equal(document.documentElement.lang, 'en');
});

test('Urdu mode localizes item names, order amounts, settings guidance, and WhatsApp message', t => {
  const instance = app({ language: 'ur' }); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  assert.deepEqual([...document.querySelectorAll('#item option')].map(option => option.textContent), ['لباس', 'دو پیس سوٹ', 'شلوار قمیض', 'خواتین کا تین پیس سوٹ']);
  assert.equal(document.querySelector('#chips'), null);
  assert.equal(document.title, 'المدینہ ڈرائی کلینرز | دھوبی ڈیسک');
  const urduPage = document.body.cloneNode(true); urduPage.querySelectorAll('script').forEach(node => node.remove());
  assert.doesNotMatch(urduPage.textContent.replace(/\{(?:items|token|total|shop)\}/g, ''), /[A-Za-z]{2,}/);
  click(document, '#cat-piece');
  assert.deepEqual([...document.querySelectorAll('#item option')].map(option => option.textContent), ['کوٹ', 'کمبل', 'پتلون', 'قمیض', 'واسکٹ']);
  setValue(document, '#item', 'Coat', 'change'); setValue(document, '#phone', '03001234567'); click(document, '#add-order');
  assert.match(document.querySelector('.order-card').textContent, /ٹوکن نمبر 1.*کوٹ.*450 روپے/);
  assert.equal(document.querySelector('.token-badge .ltr-number').textContent, '1');
  assert.deepEqual([...document.querySelectorAll('.order-sub .ltr-number')].map(number => number.textContent), ['1', '450']);
  assert.equal(document.querySelector('#phone').dir, 'ltr'); assert.equal(document.querySelector('#search-token').dir, 'ltr');
  assert.match(window.LaundryApp.makeMessage({ token: 1, phone: '923001234567', total: 450, items: [{ name: 'Coat', qty: 1, price: 450 }] }), /1 کوٹ[\s\S]*ٹوکن نمبر 1[\s\S]*کل رقم 450 روپے/);
  assert.doesNotMatch(window.LaundryApp.makeMessage({ token: 1, total: 450, items: [{ name: 'Coat', qty: 1, price: 450 }] }), /Items:|Token:|Total:|Coat|Rs/);
  click(document, '#rate-open');
  assert.equal(document.querySelector('#shop-name-label').textContent, 'دکان کا نام');
  assert.equal(document.querySelector('#saveShopName').textContent, 'محفوظ کریں');
  click(document, '#settings-messages');
  assert.match(document.querySelector('#wa-note').textContent, /پیغام واٹس ایپ/);
  assert.deepEqual([...document.querySelectorAll('#variable-chips button')].map(button => button.textContent), ['{اشیا}', '{ٹوکن}', '{رقم}', '{دکان}']);
  document.querySelector('.template-edit').click();
  assert.match(document.querySelector('textarea[data-template="0"]').value, /السلام علیکم/);
  assert.match(document.querySelector('textarea[data-template="0"]').value, /\{اشیا\}|\{ٹوکن\}|\{رقم\}|\{دکان\}/);
});

test('one clean default message remains; custom messages can be added, edited, activated, removed, and persisted', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  click(document, '#rate-open'); click(document, '#settings-messages');
  assert.equal(document.querySelectorAll('.template-card').length, 1);
  click(document, '#add-template');
  assert.equal(document.querySelectorAll('.template-card').length, 2);
  const second = document.querySelectorAll('.template-card')[1];
  const textarea = second.querySelector('textarea'); assert.ok(textarea);
  textarea.value = 'Ready for {shop}: {items}, token {token}, Rs {total}';
  textarea.dispatchEvent(new window.Event('input', { bubbles: true })); second.querySelector('.template-save').click();
  second.querySelector('.active-toggle').click();
  assert.equal(JSON.parse(window.localStorage.getItem('dhobi.templates.v1')).filter(item => item.active).length, 1);
  for (let i = 0; i < 3; i++) {
    click(document, '#add-template');
    const card = document.querySelectorAll('.template-card')[document.querySelectorAll('.template-card').length - 1];
    card.querySelector('textarea').value = `Custom message ${i + 1} {items} {token}`;
    card.querySelector('textarea').dispatchEvent(new window.Event('input', { bubbles: true })); card.querySelector('.template-save').click();
  }
  assert.equal(document.querySelectorAll('.template-card').length, 5);
  click(document, '#add-template');
  assert.equal(document.querySelectorAll('.template-card').length, 6);
  document.querySelectorAll('.template-card')[5].querySelector('.template-delete').click();
  assert.equal(document.querySelectorAll('.template-card').length, 5);
  const saved = JSON.parse(window.localStorage.getItem('dhobi.templates.v1'));
  assert.equal(saved.length, 5);
  const reload = app({ templates: saved }); t.after(() => reload.dom.window.close());
  click(reload.document, '#rate-open'); click(reload.document, '#settings-messages');
  assert.equal(reload.document.querySelectorAll('.template-card').length, 5);
});

test('legacy stock WhatsApp templates are removed while shop-created templates are preserved', t => {
  const previous = [
    { text: 'Assalam o Alaikum! Aapka order tayyar hai.\n\nItems: {items}\nToken: #{token}\nTotal: Rs {total}\n\nShukriya,\n{shop}', textUr: 'السلام علیکم! آپ کا آرڈر تیار ہے۔\n\nاشیا: {items}\nٹوکن نمبر: {token}\nکل رقم: {total} روپے\n\nشکریہ،\n{shop}', active: true },
    { text: 'Assalam o Alaikum! {shop} par aapka order tayyar hai.\n\nItems: {items}\nToken: #{token}\nBill: Rs {total}\n\nMeherbani farma kar apna order le jayein.', textUr: 'السلام علیکم! {shop} پر آپ کا آرڈر تیار ہے۔\n\nاشیا: {items}\nٹوکن نمبر: {token}\nبل: {total} روپے\n\nبراہ کرم اپنا آرڈر لے جائیں۔', active: false },
    { text: 'Order ready hai.\n\nItems: {items}\nToken: #{token}\nTotal: Rs {total}\n\nShukriya,\n{shop}', textUr: 'آپ کا آرڈر تیار ہے۔\n\nاشیا: {items}\nٹوکن نمبر: {token}\nکل رقم: {total} روپے\n\nشکریہ،\n{shop}', active: false },
    { text: 'My own message {items}', textUr: 'میرا پیغام {اشیا}', active: false }
  ];
  const instance = app({ templates: previous }); t.after(() => instance.dom.window.close());
  const { document } = instance; click(document, '#rate-open'); click(document, '#settings-messages');
  assert.equal(document.querySelectorAll('.template-card').length, 2);
  assert.equal(JSON.parse(instance.window.localStorage.getItem('dhobi.templates.v1')).length, 2);
  assert.match(document.querySelectorAll('.template-copy')[0].textContent, /Kul raqam/);
  assert.match(document.querySelectorAll('.template-copy')[1].textContent, /My own message/);
});

test('shop and Pro flags apply while sponsor CTA stays available and sponsor attribution is omitted', t => {
  const instance = app({ query: '?shop=Fresh+Press&pro=1' }); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  assert.equal(document.querySelector('#shop-title').textContent, 'Fresh Press'); assert.equal(document.querySelector('#sponsor').hidden, false); assert.match(document.querySelector('#sponsor-line').textContent, /Want to sponsor Dhobi Desk/);
  assert.equal(window.localStorage.getItem('dhobi.shop.v1'), '"Fresh Press"');
  const order = { token: 43, total: 450, items: [{ name: 'Coat', qty: 1, price: 450 }] };
  assert.doesNotMatch(window.LaundryApp.makeMessage(order, 'Sponsor line', 'en', true), /Sponsor line/);
  assert.match(window.LaundryApp.makeMessage(order, '', 'ur', true), /آپ کا آرڈر تیار ہے/);
});

test('Shop Name settings save to localStorage, persist on reload, and fill WhatsApp {shop}', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  click(document, '#rate-open');
  assert.equal(document.querySelector('#shop-name-label').textContent, 'Shop Name');
  setValue(document, '#shopNameInput', 'Fresh Press Laundry'); click(document, '#saveShopName');
  assert.equal(document.querySelector('#shop-title').textContent, 'Fresh Press Laundry');
  assert.match(document.title, /Fresh Press Laundry/);
  assert.equal(window.localStorage.getItem('dhobi.shop.v1'), '"Fresh Press Laundry"');

  const reload = app({ shopName: JSON.parse(window.localStorage.getItem('dhobi.shop.v1')) }); t.after(() => reload.dom.window.close());
  assert.equal(reload.document.querySelector('#shop-title').textContent, 'Fresh Press Laundry');
  click(reload.document, '#rate-open'); reload.document.querySelector('#rates-dialog').close();
  setValue(reload.document, '#phone', '03001234567'); click(reload.document, '#add-order');
  click(reload.document, '.order-card .ready');
  const message = decodeURIComponent(reload.opened[0][0].split('?text=')[1]);
  assert.match(message, /Fresh Press Laundry/);

  const urlOverride = app({ query: '?shop=URL+Shop', shopName: 'Saved Shop' }); t.after(() => urlOverride.dom.window.close());
  assert.equal(urlOverride.document.querySelector('#shop-title').textContent, 'URL Shop');
  assert.equal(urlOverride.window.localStorage.getItem('dhobi.shop.v1'), '"URL Shop"');
});

test('Location / Area is normalized, persisted, overrides stored value from URL, and updates the subtitle', async t => {
  const instance = app({ query: '?area=Johar+Town', area: 'gulberg', sponsorConfigs: { 'national.json': { area: 'national', active: false, sponsorText: '', expiryDate: '2099-12-31' }, 'f-10-islamabad.json': { area: 'f-10-islamabad', active: true, sponsorText: 'F10 Ad', expiryDate: '2099-12-31' } } }); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  assert.equal(document.querySelector('#shop-subtitle').textContent, 'Johar Town • Dhobi Desk');
  assert.equal(window.localStorage.getItem('dhobi_shop_area'), '"johar-town"');
  click(document, '#rate-open');
  assert.equal(document.querySelector('#shop-area-label').textContent, 'Location / Area');
  assert.equal(document.querySelector('#shopAreaInput').value, 'johar-town');
  setValue(document, '#shopAreaInput', 'F-10 Islamabad'); click(document, '#saveShopArea');
  assert.equal(document.querySelector('#shop-subtitle').textContent, 'F 10 Islamabad • Dhobi Desk');
  assert.equal(window.localStorage.getItem('dhobi_shop_area'), '"f-10-islamabad"');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.ok(instance.fetchCalls.includes('./sponsors/f-10-islamabad.json'));
  const reload = app({ area: JSON.parse(window.localStorage.getItem('dhobi_shop_area')) }); t.after(() => reload.dom.window.close());
  assert.equal(reload.document.querySelector('#shop-subtitle').textContent, 'F 10 Islamabad • Dhobi Desk');
});

test('edit action loads order details and saves updated items without changing its token', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  setValue(document, '#phone', '03001234567'); click(document, '#add-order');
  click(document, '.edit-order');
  assert.equal(document.querySelector('#token').value, '1');
  assert.equal(document.querySelector('#phone').value, '0300 1234567');
  assert.equal(document.querySelector('#add-order').textContent, 'Save Token #1');
  setValue(document, '#qty', '3'); click(document, '#add-order');
  const saved = JSON.parse(window.localStorage.getItem('dhobi.orders.v1'));
  assert.equal(saved.length, 1); assert.equal(saved[0].token, 1); assert.equal(saved[0].items[0].qty, 3); assert.equal(saved[0].total, 750);
  assert.equal(document.querySelector('#count-pending').textContent, '1');
  assert.equal(instance.errors.length, 0);
});

test('malformed local data is discarded or repaired without breaking startup', t => {
  const instance = app({ orders: [null, { status: 'unknown' }], rates: { dress: [null, { name: '<bad>', price: 'invalid' }], piece: [] } });
  t.after(() => instance.dom.window.close());
  assert.equal(instance.document.querySelector('#count-pending').textContent, '0');
  assert.equal(instance.document.querySelector('#item').options.length, 0); assert.equal(instance.errors.length, 0);
});

test('URL area loads its matching local sponsor and persists the normalized slug', async t => {
  const areaAd = { area: 'dha-lahore', active: true, sponsorText: 'DHA Lahore Sponsor', expiryDate: '2099-12-31', paymentRef: 'Paid' };
  const instance = app({ query: '?area=DHA+Lahore', sponsorConfigs: { 'national.json': { area: 'national', active: false, sponsorText: '', expiryDate: '2099-12-31' }, 'dha-lahore.json': areaAd } }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(instance.document.querySelector('#shop-subtitle').textContent, 'DHA Lahore • Dhobi Desk');
  assert.equal(instance.window.localStorage.getItem('dhobi_shop_area'), '"dha-lahore"');
  assert.ok(instance.fetchCalls.includes('./sponsors/dha-lahore.json'));
  assert.match(instance.window.localStorage.getItem('dhobi.sponsor.area.dha-lahore.v1'), /DHA Lahore Sponsor/);
});

test('valid national sponsor takes priority; inactive national uses the selected local sponsor', async t => {
  const local = { area: 'gulberg', active: true, sponsorText: 'Local Gulberg Ad', expiryDate: '2099-12-31' };
  const national = { area: 'national', active: true, sponsorText: 'National Ad', expiryDate: '2099-12-31' };
  const priority = app({ query: '?area=gulberg', sponsorConfigs: { 'national.json': national, 'gulberg.json': local } }); t.after(() => priority.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(priority.window.localStorage.getItem('dhobi.sponsor.national.v1'), /National Ad/);
  assert.equal(priority.fetchCalls.includes('./sponsors/gulberg.json'), false);

  const inactive = app({ query: '?area=johar-town', sponsorConfigs: { 'national.json': { ...national, active: false }, 'johar-town.json': { ...local, area: 'johar-town' } } }); t.after(() => inactive.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(inactive.window.localStorage.getItem('dhobi.sponsor.area.johar-town.v1'), /Local Gulberg Ad/);
  assert.ok(inactive.fetchCalls.includes('./sponsors/johar-town.json'));

  const yesterday = new Date(); yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const expired = app({ query: '?area=gulberg', sponsorConfigs: { 'national.json': { ...national, expiryDate: yesterday.toISOString().slice(0, 10) }, 'gulberg.json': local } }); t.after(() => expired.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(expired.window.localStorage.getItem('dhobi.sponsor.area.gulberg.v1'), /Local Gulberg Ad/);
});

test('expired sponsor configs are rejected and default ad is used when no valid local ad remains', async t => {
  const date = new Date(); date.setUTCDate(date.getUTCDate() - 1); const yesterday = date.toISOString().slice(0, 10);
  const fallback = { area: 'default', active: true, sponsorText: 'Default Lead Ad', expiryDate: '2099-12-31' };
  const instance = app({ query: '?area=johar-town', sponsorConfigs: {
    'national.json': { area: 'national', active: true, sponsorText: 'Expired National', expiryDate: yesterday },
    'johar-town.json': { area: 'johar-town', active: true, sponsorText: 'Expired Local', expiryDate: yesterday },
    'default.json': fallback
  } }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(instance.document.querySelector('#sponsor-line').textContent, /Want to sponsor Dhobi Desk/);
  assert.ok(instance.fetchCalls.includes('./sponsors/default.json'));
  const api = instance.window.LaundryApp;
  const today = new Date().toISOString().slice(0, 10);
  const isValid = { area: 'johar-town', active: true, sponsorText: 'Today Ad', expiryDate: today };
  assert.equal(api.isSponsorValid(isValid, 'johar-town', today), true);
  assert.equal(api.isSponsorValid({ ...isValid, expiryDate: yesterday }, 'johar-town', today), false);
  assert.equal(api.isSponsorValid({ ...isValid, active: 1 }, 'johar-town', today), false);
});

test('expired cached ads are rejected during offline resolution', async t => {
  const yesterdayDate = new Date(); yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1); const yesterday = yesterdayDate.toISOString().slice(0, 10);
  const instance = app({ query: '?area=johar-town', sponsorOffline: true, sponsorCaches: {
    'dhobi.sponsor.national.v1': { area: 'national', active: true, sponsorText: 'Cached expired national', expiryDate: yesterday },
    'dhobi.sponsor.area.johar-town.v1': { area: 'johar-town', active: true, sponsorText: 'Cached expired local', expiryDate: yesterday }
  } }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(instance.document.querySelector('#sponsor-line').textContent, /Want to sponsor Dhobi Desk/);
});

test('admin PIN reveals sponsor tools, JSON export uses schema, and onboarding link includes shop and area', async t => {
  const instance = adminApp(); t.after(() => instance.dom.window.close());
  const { document } = instance;
  assert.equal(document.querySelector('#manager').classList.contains('hidden'), true);
  assert.equal(document.querySelector('#manager').hidden, true);
  assert.equal(instance.window.getComputedStyle(document.querySelector('#manager')).display, 'none');
  assert.equal(document.body.classList.contains('admin-locked'), true);
  setValue(document, '#admin-pin', '1234'); click(document, '#unlock');
  assert.equal(document.querySelector('#manager').hidden, true, 'incorrect PIN must keep dashboard hidden');
  assert.equal(document.querySelector('#pin-error').textContent, 'PIN is incorrect.');
  setValue(document, '#admin-pin', '7860'); click(document, '#unlock');
  assert.equal(document.querySelector('#manager').classList.contains('hidden'), false);
  assert.equal(document.querySelector('#manager').hidden, false);
  assert.equal(instance.window.getComputedStyle(document.querySelector('#manager')).display, 'flex');
  assert.equal(document.querySelector('#pin-screen').hidden, true);
  assert.equal(document.body.classList.contains('admin-locked'), false);
  setValue(document, '#area', 'DHA Lahore'); setValue(document, '#sponsor-text', 'DHA Cleaner Offer');
  setValue(document, '#payment-ref', 'Paid via JazzCash');
  click(document, '#copy-json'); await new Promise(resolve => setTimeout(resolve, 0));
  const config = JSON.parse(instance.copied[0]);
  assert.equal(config.area, 'dha-lahore'); assert.equal(config.sponsorText, 'DHA Cleaner Offer'); assert.equal(config.active, true);
  assert.match(config.expiryDate, /^\d{4}-\d{2}-\d{2}$/);
  setValue(document, '#shop-name', 'Fresh Press'); setValue(document, '#shop-area', 'Gulberg');
  const link = new URL(document.querySelector('#onboarding-link').value);
  assert.equal(link.searchParams.get('shop'), 'Fresh Press'); assert.equal(link.searchParams.get('area'), 'gulberg');
  document.querySelector('#shop-pro').checked = true; document.querySelector('#shop-pro').dispatchEvent(new instance.window.Event('input', { bubbles: true }));
  assert.equal(new URL(document.querySelector('#onboarding-link').value).searchParams.get('pro'), '1');
});

test('premium admin dashboard starts without demo shops and routes add/edit tools cleanly', async t => {
  const instance = adminApp(); t.after(() => instance.dom.window.close());
  const { document } = instance;
  setValue(document, '#admin-pin', '7860'); click(document, '#unlock'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(document.querySelector('#stat-total').textContent, '0');
  assert.equal(document.querySelector('#stat-pro').textContent, '0');
  assert.match(document.querySelector('#shops-rows').textContent, /No shops registered yet/);
  click(document, '[data-view-link="ads"]'); assert.equal(document.querySelector('#admin-view-ads').hidden, false); assert.equal(document.querySelector('#admin-view-shops').hidden, true);
  click(document, '[data-view-link="onboarding"]'); assert.equal(document.querySelector('#admin-view-onboarding').hidden, false);
  click(document, '[data-view-link="settings"]'); assert.equal(document.querySelector('#admin-view-settings').hidden, false);
  click(document, '[data-view-link="shops"]'); click(document, '#add-shop-open'); assert.equal(document.querySelector('#shop-form-dialog').open, true);
  setValue(document, '#directory-shop-name', 'Fresh Press'); setValue(document, '#directory-area', 'Gulberg'); setValue(document, '#directory-whatsapp', '03001234567'); setValue(document, '#directory-plan', 'pro', 'change'); click(document, '#save-shop');
  assert.equal(document.querySelector('#shop-form-dialog').open, false);
  assert.equal(document.querySelector('#stat-total').textContent, '1'); assert.equal(document.querySelector('#stat-pro').textContent, '1');
});

test('admin directory adds and edits shops, normalizes WhatsApp, and creates personalized WhatsApp onboarding links', async t => {
  const instance = adminApp(); t.after(() => instance.dom.window.close());
  const { document } = instance;
  setValue(document, '#admin-pin', '7860'); click(document, '#unlock');
  await new Promise(resolve => setTimeout(resolve, 0));
  setValue(document, '#directory-shop-name', 'Al-Madina Dry Cleaners');
  setValue(document, '#directory-area', 'Johar Town');
  setValue(document, '#directory-whatsapp', '03001234567');
  setValue(document, '#directory-plan', 'free', 'change');
  setValue(document, '#directory-notes', 'New shop'); click(document, '#save-shop');
  let saved = JSON.parse(instance.window.localStorage.getItem('dhobi.admin.shops.v1'));
  assert.equal(saved.shops.length, 1); assert.equal(saved.shops[0].whatsapp, '923001234567'); assert.equal(saved.shops[0].status, 'active');
  setValue(document, '#shops-search', '03001234567'); assert.equal(document.querySelectorAll('#shops-rows tr').length, 1);
  setValue(document, '#shops-search', '');
  const row = document.querySelector('#shops-rows tr');
  const links = [...row.querySelectorAll('a')];
  const openUrl = new URL(links.find(link => link.textContent === 'Open Shop').href);
  assert.equal(openUrl.searchParams.get('shopId'), saved.shops[0].id); assert.equal(openUrl.searchParams.get('shop'), 'Al-Madina Dry Cleaners'); assert.equal(openUrl.searchParams.get('area'), 'johar-town'); assert.equal(openUrl.searchParams.get('pro'), '0');
  const whatsappUrl = new URL(links.find(link => link.textContent === 'WhatsApp').href);
  assert.equal(whatsappUrl.hostname, 'wa.me'); assert.equal(whatsappUrl.pathname, '/923001234567');
  assert.match(whatsappUrl.searchParams.get('text'), /Al-Madina Dry Cleaners/); assert.match(whatsappUrl.searchParams.get('text'), /shopId=/);

  [...row.querySelectorAll('button')].find(button => button.textContent === 'Edit').click();
  setValue(document, '#directory-area', 'DHA Lahore'); setValue(document, '#directory-plan', 'pro', 'change'); click(document, '#save-shop');
  saved = JSON.parse(instance.window.localStorage.getItem('dhobi.admin.shops.v1'));
  assert.equal(saved.shops.length, 1); assert.equal(saved.shops[0].area, 'dha-lahore'); assert.equal(saved.shops[0].pro, true); assert.equal(saved.shops[0].plan, 'pro');
  assert.match(document.querySelector('#shops-rows').textContent, /Pro · Ad-free/);
});

test('shop subscription modal supports duration presets, custom dates, payment notes, and suspend/reactivate actions', async t => {
  const today = dayKey(), expiry = addDaysToKey(today, 30);
  const directory = { version: 1, shops: [{ id: 'shop-sub-1', shopName: 'Al-Madina Cleaners', area: 'johar-town', whatsapp: '923001234567', plan: 'pro', pro: true, status: 'active', subscriptionStartDate: today, subscriptionExpiresAt: expiry, paymentRef: '', notes: '' }] };
  const instance = adminApp({ directory }); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  setValue(document, '#admin-pin', '7860'); click(document, '#unlock'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(document.querySelector('#shops-table thead').textContent, /PLAN.*SUBSCRIPTION.*STATUS.*ACTIONS/);
  assert.match(document.querySelector('#shops-rows').textContent, /Active until/);
  const row = document.querySelector('#shops-rows tr'); [...row.querySelectorAll('button')].find(button => button.textContent === 'Renew').click();
  assert.equal(document.querySelector('#subscription-dialog').open, true);
  const start = today;
  assert.equal(document.querySelector('#subscription-start').value, start);
  click(document, '[data-subscription-days="90"]');
  assert.equal(document.querySelector('#subscription-expiry').value, addDaysToKey(expiry, 90));
  setValue(document, '#subscription-payment', 'Rs 800 received via JazzCash');
  document.querySelector('#subscription-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  let saved = JSON.parse(window.localStorage.getItem('dhobi.admin.shops.v1')).shops[0];
  assert.equal(saved.plan, 'pro'); assert.equal(saved.pro, true); assert.equal(saved.subscriptionStartDate, start); assert.equal(saved.subscriptionExpiresAt, addDaysToKey(expiry, 90)); assert.equal(saved.paymentRef, 'Rs 800 received via JazzCash');
  assert.equal(document.querySelector('#subscription-dialog').open, false);
  const refreshedRow = document.querySelector('#shops-rows tr');
  [...refreshedRow.querySelectorAll('button')].find(button => button.textContent === 'Suspend').click();
  saved = JSON.parse(window.localStorage.getItem('dhobi.admin.shops.v1')).shops[0]; assert.equal(saved.status, 'suspended'); assert.equal(saved.pro, false);
  [...document.querySelectorAll('#shops-rows tr button')].find(button => button.textContent === 'Activate').click();
  saved = JSON.parse(window.localStorage.getItem('dhobi.admin.shops.v1')).shops[0]; assert.equal(saved.status, 'active'); assert.equal(saved.pro, true);
});

test('expired Pro subscriptions downgrade to Free in the admin directory and app shop sync', async t => {
  const date = new Date(); date.setDate(date.getDate() - 1); const yesterday = dayKey(date);
  const expiredShop = { id: 'shop-expired-1', shopName: 'Old Press', area: 'gulberg', whatsapp: '923001234567', plan: 'pro', pro: true, status: 'active', subscriptionStartDate: yesterday, subscriptionExpiresAt: yesterday, notes: '' };
  const admin = adminApp({ directory: { version: 1, shops: [expiredShop] } }); t.after(() => admin.dom.window.close());
  setValue(admin.document, '#admin-pin', '7860'); click(admin.document, '#unlock'); await new Promise(resolve => setTimeout(resolve, 0));
  const saved = JSON.parse(admin.window.localStorage.getItem('dhobi.admin.shops.v1')).shops[0];
  assert.equal(saved.plan, 'free'); assert.equal(saved.pro, false);
  assert.match(admin.document.querySelector('#shops-rows').textContent, /Expired .*Free plan applied/);
  const shopUrl = new URL([...admin.document.querySelectorAll('#shops-rows a')].find(link => link.textContent === 'Open Shop').href);
  assert.equal(shopUrl.searchParams.get('pro'), '0');
  const instance = app({ query: `?shopId=${expiredShop.id}&pro=1`, shopDirectory: { version: 1, shops: [expiredShop] } }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  const order = { token: 2, total: 250, items: [{ name: 'Dress', qty: 1, price: 250 }] };
  assert.match(instance.window.LaundryApp.makeMessage(order, 'Sponsor offer', 'en'), /Sponsor offer/);
});

test('admin publishes shops.json using the saved GitHub repository settings', async t => {
  const instance = adminApp({ githubMock: true }); t.after(() => instance.dom.window.close());
  const { document, githubCalls } = instance;
  setValue(document, '#admin-pin', '7860'); click(document, '#unlock'); await new Promise(resolve => setTimeout(resolve, 0));
  setValue(document, '#repo-owner', 'sample-owner'); setValue(document, '#repo-name', 'sample-app'); setValue(document, '#repo-branch', 'main'); setValue(document, '#github-token', 'test-token');
  setValue(document, '#directory-shop-name', 'Fresh Press'); setValue(document, '#directory-area', 'gulberg'); setValue(document, '#directory-whatsapp', '03001234567'); click(document, '#save-shop');
  click(document, '#publish-shops'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(githubCalls.length, 2); assert.match(githubCalls[1].url, /contents\/shops\.json$/); assert.equal(githubCalls[1].options.method, 'PUT');
  const content = JSON.parse(Buffer.from(JSON.parse(githubCalls[1].options.body).content, 'base64').toString('utf8'));
  assert.equal(content.shops[0].shopName, 'Fresh Press'); assert.equal(content.shops[0].whatsapp, '923001234567');
});

test('remote shops.json updates saved shop name, area, Pro flag, and suspended notice', async t => {
  const oldShop = { id: 'shop-remote-1', shopName: 'Old Name', area: 'johar-town', whatsapp: '923001234567', plan: 'free', pro: false, status: 'active' };
  const remoteShop = { ...oldShop, shopName: 'Fresh Press', area: 'dha-lahore', plan: 'pro', pro: true };
  const instance = app({ query: '?shopId=shop-remote-1&shop=URL+Name&area=johar-town&pro=0', shopCaches: { version: 1, shops: [oldShop] }, shopDirectory: { version: 1, shops: [remoteShop] } }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(instance.document.querySelector('#shop-title').textContent, 'Fresh Press');
  assert.equal(instance.document.querySelector('#shop-subtitle').textContent, 'DHA Lahore • Dhobi Desk');
  assert.match(instance.document.querySelector('#sponsor-line').textContent, /Want to sponsor Dhobi Desk/);
  assert.equal(instance.window.localStorage.getItem('dhobi.shop_id.v1'), '"shop-remote-1"');
  assert.equal(JSON.parse(instance.window.localStorage.getItem('dhobi.shop.v1')), 'Fresh Press');
  assert.equal(JSON.parse(instance.window.localStorage.getItem('dhobi_shop_area')), 'dha-lahore');
  assert.ok(instance.fetchCalls.includes('./shops.json'));

  const suspended = app({ query: '?shopId=shop-remote-1', shopDirectory: { version: 1, shops: [{ ...remoteShop, plan: 'suspended', pro: false, status: 'suspended' }] } }); t.after(() => suspended.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(suspended.document.querySelector('#suspended-banner').hidden, false);
  assert.match(suspended.document.querySelector('#suspended-banner').textContent, /currently inactive/);
  assert.equal(suspended.window.localStorage.getItem('dhobi.shop_status.v1'), '"suspended"');
});

test('remote shop directory falls back to its local cache while offline', async t => {
  const cachedShop = { id: 'shop-cached', shopName: 'Cached Cleaners', area: 'gulberg', whatsapp: '923001234567', plan: 'free', pro: false, status: 'active' };
  const instance = app({ query: '?shopId=shop-cached', shopOffline: true, shopCaches: { version: 1, shops: [cachedShop] } }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(instance.document.querySelector('#shop-title').textContent, 'Cached Cleaners');
  assert.equal(instance.document.querySelector('#shop-subtitle').textContent, 'Gulberg • Dhobi Desk');
  assert.equal(JSON.parse(instance.window.localStorage.getItem('dhobi.shop_id.v1')), 'shop-cached');
});

test('public status payload contains only last four phone digits and approved order fields', t => {
  const orders = [
    { id: 'pending', token: 42, phone: '923001234567', status: 'pending', items: [{ name: 'Dress', qty: 3, price: 250 }, { name: 'Coat', qty: 1, price: 450 }], total: 1200 },
    { id: 'done', token: 43, phone: '923117253853', status: 'done', items: [{ name: 'Suit 2-Piece', qty: 1, price: 300 }], total: 300 },
    { id: 'trash', token: 44, phone: '923009999999', status: 'trash', items: [{ name: 'Dress', qty: 1, price: 250 }], total: 250 }
  ];
  const instance = app({ query: '?shopId=private-shop', orders }); t.after(() => instance.dom.window.close());
  const payload = instance.window.LaundryApp.buildPublicStatusPayload();
  assert.deepEqual(Object.keys(payload).sort(), ['area','done','pending','pro','shopId','shopName','updatedAt'].sort());
  assert.equal(payload.pending.length, 1); assert.equal(payload.done.length, 1);
  assert.deepEqual(Object.keys(payload.pending[0]).sort(), ['items','last4','token','total'].sort());
  assert.equal(payload.pending[0].last4, '4567'); assert.equal(payload.done[0].last4, '3853');
  assert.deepEqual(JSON.parse(JSON.stringify(payload.pending[0].items)), [{ name: 'Dress', qty: 3 }, { name: 'Coat', qty: 1 }]);
  const serialized = JSON.stringify(payload);
  assert.doesNotMatch(serialized, /923001234567|923117253853|phone|displayPhone/);
});

test('public status updates sync automatically to Cloudflare with a private shop key and privacy-safe payload', async t => {
  const phone = '923001234567';
  const orders = [{ id: 'safe-order', token: 9, phone, displayPhone: '0300 1234567', status: 'pending', items: [{ name: 'Dress', qty: 1, price: 250 }], total: 250 }];
  const instance = app({ query: '?shopId=al-madina', orders }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 950));
  const put = instance.trackingCalls.find(call => call.options?.method === 'PUT'); assert.ok(put); assert.ok(put.url.includes('/api/status/al-madina'));
  assert.match(put.options.headers['X-Shop-Key'], /^[a-f0-9]{64}$/);
  const uploaded = JSON.parse(put.options.body);
  assert.equal(uploaded.pending[0].last4, '4567'); assert.doesNotMatch(JSON.stringify(uploaded), new RegExp(phone));
  assert.equal(JSON.parse(instance.window.localStorage.getItem('dhobi.public.status.queue.v1'))['al-madina'], undefined);
});

test('new shops get a local ID automatically and the QR is generated without directory registration', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const id = JSON.parse(instance.window.localStorage.getItem('dhobi.shop_id.v1'));
  assert.match(id, /^shop-[a-f0-9]{32}$/);
  click(instance.document, '#shop-qr-open');
  assert.ok(instance.document.querySelector('#shop-qr-code svg'));
  const qrUrl = new URL(instance.document.querySelector('#shop-qr-link').textContent); assert.equal(qrUrl.pathname, '/track.html'); assert.equal(qrUrl.searchParams.get('shopId'), id);
  assert.equal(instance.document.querySelector('#qr-status').textContent, instance.window.LaundryApp.WORDS.en.qrStatus);
  assert.equal(instance.errors.length, 0);
});

test('sponsorship footer uses a red call to action and a clickable WhatsApp number, with no offline badge or app subline', t => {
  const instance = app(); t.after(() => instance.dom.window.close());
  const { document } = instance;
  assert.equal(document.querySelector('#status'), null);
  assert.equal(document.querySelector('#sponsor-sub'), null);
  assert.match(document.querySelector('#sponsor-line').textContent, /Want to sponsor Dhobi Desk?/);
  assert.equal(document.querySelector('#sponsor-line a').href.startsWith('https://wa.me/923317253853?text='), true);
  assert.equal(document.querySelector('#sponsor-line a').textContent, '0331 7253853');
});
test('customer tracking has separate exact token and last-four phone searches across status tabs', async t => {
  const payload = { shopId: 'al-madina', shopName: 'Al-Madina Dry Cleaners', area: 'johar-town', pro: true, updatedAt: '2026-12-16T10:00:00.000Z',
    pending: [
      { token: 43, last4: '3853', items: [{ name: 'Suit 2-Piece', qty: 1 }], total: 300 },
      { token: 3, last4: '0003', items: [{ name: 'Dress', qty: 1 }], total: 250 },
      { token: 13, last4: '0013', items: [{ name: 'Coat', qty: 1 }], total: 450 }
    ],
    done: [{ token: 42, last4: '4567', items: [{ name: 'Dress', qty: 3 }, { name: 'Coat', qty: 1 }], total: 1200 }] };
  const instance = trackApp({ payload }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  const { document } = instance;
  assert.equal(document.querySelector('#shop-name').textContent, 'Al-Madina Dry Cleaners');
  assert.equal(document.querySelector('label[for="search-token"]').textContent, 'Token number');
  assert.equal(document.querySelector('label[for="search-phone"]').textContent, 'Phone · last 4 digits');
  assert.equal(document.querySelector('#search-token').placeholder, 'Enter token');
  assert.equal(document.querySelector('#search-phone').placeholder, 'Last 4 digits');
  assert.doesNotMatch(document.querySelector('#search-token').placeholder + document.querySelector('#search-phone').placeholder, /#/);
  assert.match(trackHtml, /@media\(max-width:520px\)\{\.wrap \.search-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.equal(document.querySelector('#ready-count').textContent, '1'); assert.equal(document.querySelector('#pending-count').textContent, '3');
  assert.match(document.querySelector('#orders').textContent, /READY/); assert.match(document.querySelector('#orders').textContent, /Token #42/); assert.match(document.querySelector('#orders').textContent, /3 Dresses and 1 Coat/); assert.match(document.querySelector('#orders').textContent, /•••• 4567/);
  assert.doesNotMatch(document.body.textContent, /923001234567|03001234567/);
  const visibleTokens = () => Array.from(document.querySelectorAll('#orders .token'), card => card.textContent);
  setValue(document, '#search-token', '42'); assert.match(document.querySelector('#orders').textContent, /Token #42/);
  setValue(document, '#search-token', ''); click(document, '#pending-tab');
  assert.match(document.querySelector('#orders').textContent, /IN PROGRESS/); assert.match(document.querySelector('#orders').textContent, /Token #43/);
  setValue(document, '#search-token', '3'); assert.deepEqual(visibleTokens(), ['Token #3']);
  setValue(document, '#search-token', '43'); setValue(document, '#search-phone', '3853'); assert.deepEqual(visibleTokens(), ['Token #43']);
  setValue(document, '#search-token', ''); setValue(document, '#search-phone', '0003'); assert.deepEqual(visibleTokens(), ['Token #3']);
  setValue(document, '#search-phone', '9999'); assert.match(document.querySelector('#orders').textContent, /No matching orders/);
  assert.equal(instance.errors.length, 0);
});

test('self-contained QR generator creates scannable-size SVG without external library', t => {
  const qrSource = fs.readFileSync(path.join(root, 'qr.js'), 'utf8');
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'dangerously' }); t.after(() => dom.window.close());
  dom.window.eval(qrSource);
  const svg = dom.window.DhobiQR.toSvg('https://example.test/track.html?shopId=al-madina', { size: 320 });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/); assert.match(svg, /shape-rendering="crispEdges"/); assert.match(svg, /<path d="M/);
  assert.throws(() => dom.window.DhobiQR.toSvg('x'.repeat(5000)), /too long/);
});

test('Cloudflare tracking API authenticates shop updates and publishes only allowed privacy-safe fields', async () => {
  const { handleRequest } = await import('../worker.mjs');
  const rows = new Map();
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              const row = rows.get(values[0]);
              if (sql.includes('SELECT payload_json')) return row ? { payload_json: row.payload_json } : null;
              if (sql.includes('SELECT write_key_hash')) return row ? { write_key_hash: row.write_key_hash } : null;
              return null;
            },
            async run() {
              if (sql.includes('INSERT OR IGNORE')) {
                if (!rows.has(values[0])) rows.set(values[0], { write_key_hash: values[1], payload_json: values[2], updated_at: values[3] });
              } else if (sql.includes('UPDATE public_status')) {
                const row = rows.get(values[0]);
                if (row) { row.payload_json = values[1]; row.updated_at = values[2]; }
              }
              return { success: true };
            }
          };
        }
      };
    }
  };
  const key = 'a'.repeat(64), payload = { shopId: 'auto-shop-1', shopName: 'Clean Shop', area: 'johar-town', pro: false, updatedAt: new Date().toISOString(), phone: '923001234567',
    pending: [{ token: 4, last4: '4567', phone: '923001234567', items: [{ name: 'Dress', qty: 1 }], total: 250 }], done: [] };
  const request = (method, body = payload, writeKey = key) => new Request('https://api.test/api/status/auto-shop-1', { method, headers: { Origin: 'https://dhobidesk.pages.dev', ...(writeKey ? { 'X-Shop-Key': writeKey } : {}), ...(method === 'PUT' ? { 'Content-Type': 'application/json' } : {}) }, ...(method === 'PUT' ? { body: JSON.stringify(body) } : {}) });
  const env = { DB };
  assert.equal((await handleRequest(request('PUT'), env)).status, 200);
  const publicResponse = await handleRequest(request('GET'), env), publicPayload = await publicResponse.json();
  assert.equal(publicResponse.headers.get('Access-Control-Allow-Origin'), 'https://dhobidesk.pages.dev');
  assert.equal(publicPayload.pending[0].last4, '4567'); assert.doesNotMatch(JSON.stringify(publicPayload), /923001234567|phone/);
  assert.equal((await handleRequest(request('PUT', payload, 'b'.repeat(64)), env)).status, 403);
  assert.equal((await handleRequest(request('PUT', { ...payload, area: '' }), env)).status, 400);
});

test('PWA shell, sponsor schema, static admin tools, and scrolling affordances are present', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.equal(manifest.display, 'standalone'); assert.equal(manifest.theme_color, '#0F6848'); assert.equal(manifest.name, 'Dhobi Desk'); assert.equal(manifest.short_name, 'Dhobi Desk');
  assert.ok(manifest.icons.every(icon => icon.src.startsWith('data:image/svg+xml,')));
  assert.match(sw, /caches\.open\(CACHE_NAME\).*cache\.addAll\(SHELL\)/s); assert.match(sw, /sponsors.*json/); assert.match(sw, /track\.html/); assert.match(sw, /admin\.html/); assert.match(sw, /status/);
  for (const file of ['sponsors/national.json', 'sponsors/johar-town.json', 'sponsors/default.json']) {
    const config = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
    assert.equal(typeof config.active, 'boolean'); assert.equal(typeof config.sponsorText, 'string'); assert.match(config.expiryDate, /^\d{4}-\d{2}-\d{2}$/); assert.doesNotMatch(config.sponsorText, /[\r\n]/);
  }
  const shopDirectory = JSON.parse(fs.readFileSync(path.join(root, 'shops.json'), 'utf8'));
  assert.equal(shopDirectory.version, 1); assert.ok(Array.isArray(shopDirectory.shops));
  const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  assert.match(admin, /DEFAULT_PIN = '7860'/); assert.match(admin, /sponsors\/\$\{name\}/); assert.match(admin, /api\.github\.com/); assert.match(admin, /onboarding-link/);
  assert.match(admin, /Shop directory/); assert.match(admin, /publish-shops/); assert.match(admin, /data-view-link="shops"/);
  assert.match(fs.readFileSync(path.join(root, 'track.html'), 'utf8'), /aria-label="Search through token"/);
  assert.match(fs.readFileSync(path.join(root, 'track.html'), 'utf8'), /aria-label="Search through phone last 4 digits"/);
  assert.match(fs.readFileSync(path.join(root, 'worker.mjs'), 'utf8'), /CREATE|public_status/);
  assert.match(fs.readFileSync(path.join(root, 'wrangler.toml'), 'utf8'), /database_name = "dhobidesk-tracking"/);
  const sampleStatus = JSON.parse(fs.readFileSync(path.join(root, 'status/al-madina.json'), 'utf8'));
  assert.equal(sampleStatus.shopId, 'al-madina'); assert.ok(sampleStatus.pending.every(order => !('phone' in order)) && sampleStatus.done.every(order => !('phone' in order)));
  assert.doesNotMatch(html, /href=["']\.\/admin\.html/);
  assert.match(script, /serviceWorker\.register\('\.\/sw\.js'\)/);
  assert.match(html, /scroll-behavior:smooth/); assert.match(html, /overscroll-behavior:contain/);
});
