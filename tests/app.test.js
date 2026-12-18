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
const TEST_LOCATIONS = { cities: [{ slug: 'lahore', name: 'Lahore', areas: [{ slug: 'johar-town', name: 'Johar Town' }, { slug: 'gulberg', name: 'Gulberg' }, { slug: 'dha-lahore', name: 'DHA Lahore' }] }, { slug: 'islamabad', name: 'Islamabad', areas: [{ slug: 'f-10-islamabad', name: 'F-10 Islamabad' }] }] };
const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const addDaysToKey = (value, days) => { const date = new Date(`${value}T12:00:00`); date.setDate(date.getDate() + days); return dayKey(date); };

function adminApp({ directory = { version: 1, shops: [] }, autoShops = [], autoSponsors = [], offline = false, githubMock = false, legacySession = false } = {}) {
  const adminHtml = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  const copied = [], githubCalls = [], adminApiCalls = []; let sponsorRows = autoSponsors.map(item => ({ ...item }));
  const dom = new JSDOM(adminHtml, { url: 'https://laundry.test/admin.html', runScripts: 'dangerously', pretendToBeVisual: true, beforeParse(window) {
    if (legacySession) window.sessionStorage.setItem('dhobi.admin.unlocked.v1', '1');
    Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async text => copied.push(text) } });
    window.TextEncoder = require('node:util').TextEncoder;
    window.DhobiQR = { toSvg: text => `<svg data-value="${text}"></svg>` };
    window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
    window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
    window.confirm = () => true;
    window.prompt = () => '';
    window.fetch = async (url, options) => {
      if (String(url).includes('/api/admin/')) adminApiCalls.push({ url: String(url), options });
      if (String(url).endsWith('/api/locations')) return { ok: true, status: 200, json: async () => TEST_LOCATIONS };
      if (String(url) === './shops.json') {
        if (offline) throw new Error('offline');
        return { ok: true, status: 200, json: async () => directory };
      }
      if (String(url).endsWith('/api/admin/login')) {
        const body = JSON.parse(options?.body || '{}');
        return body.password === 'test-admin-password' ? { ok: true, status: 200, json: async () => ({ sessionToken: 'test.admin-session', expiresAt: Math.floor(Date.now() / 1000) + 3600 }) } : { ok: false, status: 401, json: async () => ({ error: 'Admin credentials are incorrect' }) };
      }
      if (String(url).endsWith('/api/admin/dashboard')) return { ok: true, status: 200, json: async () => ({ kpis: { totalShops: autoShops.length, activeToday: autoShops.length, todayOrders: 0, totalOrders: 0, todayWhatsappClicks: 0, totalWhatsappClicks: 0 }, shops: autoShops.map(shop => ({ ...shop, phone: shop.phone || '923001234567', plan: shop.plan || 'free', status: shop.status || 'active' })), sponsors: sponsorRows.map(item => ({ ...item })) }) };
      if (String(url).endsWith('/api/admin/shop/password-reset')) return { ok: true, status: 200, json: async () => ({ ok: true }) };
      if (String(url).endsWith('/api/admin/shop/update')) return { ok: true, status: 200, json: async () => ({ ok: true }) };
      if (String(url).endsWith('/api/admin/shop/location')) return { ok: true, status: 200, json: async () => ({ ok: true }) };
      if (String(url).endsWith('/api/admin/sponsor/save')) { const body = JSON.parse(options.body); sponsorRows = sponsorRows.filter(item => !(item.scope === body.scope && (item.scopeKey || item.scope) === body.scopeKey)); sponsorRows.push({ scope: body.scope, scopeKey: body.scopeKey, active: body.active, sponsorText: body.sponsorText, expiryDate: body.expiryDate, paymentNote: body.paymentNote }); return { ok: true, status: 200, json: async () => ({ ok: true }) }; }
      if (String(url).includes('/api/admin/sponsor/') && options?.method === 'DELETE') { const [, scope, key] = new URL(String(url)).pathname.split('/').slice(-3); sponsorRows = sponsorRows.filter(item => !(item.scope === scope && (item.scopeKey || item.scope) === decodeURIComponent(key))); return { ok: true, status: 200, json: async () => ({ ok: true, deleted: key }) }; }
      if (githubMock && String(url).includes('api.github.com')) {
        githubCalls.push({ url: String(url), options });
        return options?.method === 'PUT' ? { ok: true, status: 201, json: async () => ({}) } : { ok: false, status: 404, json: async () => ({}) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    };
  } });
  return { dom, window: dom.window, document: dom.window.document, copied, githubCalls, adminApiCalls };
}

function app({ query = '', orders, language = 'en', rates, templates, shopName, area, sponsorConfigs, sponsorOffline = false, sponsorCaches, shopDirectory, shopOffline = false, shopCaches, githubConfig, authToken, accountResponses = {} } = {}) {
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
      else window.localStorage.setItem('dhobi.shop.v1', JSON.stringify('Al-Madina Dry Cleaners')); // named fixture for legacy UI regression cases
      if (authToken) window.localStorage.setItem('dhobi.auth.session.v1', JSON.stringify(authToken));
      if (area !== undefined) window.localStorage.setItem('dhobi_shop_area', JSON.stringify(area));
      if (sponsorCaches) for (const [key, value] of Object.entries(sponsorCaches)) window.localStorage.setItem(key, JSON.stringify(value));
      if (shopCaches) window.localStorage.setItem('dhobi.shops.cache.v1', JSON.stringify(shopCaches));
      if (githubConfig) window.localStorage.setItem('dhobi.admin.github.v1', JSON.stringify(githubConfig));
      window.TextEncoder = require('node:util').TextEncoder;
      window.DhobiQR = { toSvg: text => `<svg data-value="${text}"></svg>` };
      window.fetch = async (url, options) => {
        fetchCalls.push(String(url));
        if (String(url).includes('/api/locations')) return { ok: true, status: 200, json: async () => TEST_LOCATIONS };
        if (String(url).includes('/api/auth/') || String(url).includes('/api/sync/') || String(url).includes('/api/analytics/')) {
          const path = new URL(String(url)).pathname; const response = accountResponses[path];
          trackingCalls.push({ url: String(url), options });
          if (typeof response === 'function') return await response(options);
          if (response) return { ok: response.ok !== false, status: response.status || 200, json: async () => response.body || response };
          return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
        }
        if (String(url).includes('dhobidesk-tracking.hikmatwazir222.workers.dev/api/status/')) { trackingCalls.push({ url: String(url), options }); return { ok: true, status: 200, json: async () => ({ ok: true }) }; }
        if (String(url).endsWith('/api/shops/register')) { trackingCalls.push({ url: String(url), options }); return { ok: true, status: 202, json: async () => ({ ok: true }) }; }
        if (String(url).includes('api.github.com')) {
          githubCalls.push({ url: String(url), options });
          return options?.method === 'PUT' ? { ok: true, status: 201, json: async () => ({}) } : { ok: false, status: 404, json: async () => ({}) };
        }
        if (String(url).endsWith('shops.json')) {
          if (shopOffline) throw new Error('offline');
          return shopDirectory ? { ok: true, status: 200, json: async () => shopDirectory } : { ok: false, status: 404, json: async () => ({}) };
        }
        if (String(url).includes('/api/sponsor')) {
          if (sponsorOffline) throw new Error('offline');
          const params = new URL(String(url)).searchParams, area = params.get('area') || '', city = params.get('city') || '';
          const configs = sponsorConfigs || { 'national.json': { area: 'national', active: true, sponsorText: 'Test Sponsor', sponsorTextUr: 'ٹیسٹ اسپانسر', expiryDate: '2099-12-31', paymentRef: 'test' } };
          const candidates = [configs[`${area}.json`], configs[`${city}.json`], configs['national.json']].filter(Boolean);
          const config = candidates.find(item => item.active === true);
          return { ok: true, status: 200, json: async () => config ? { ...config, scope: config.scope || (config.area === 'national' ? 'national' : area && config.area === area ? 'area' : 'city'), scopeKey: config.scopeKey || config.area || city, text: config.sponsorText } : { active: false, text: '' } };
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
const loginAdmin = async (instance, password = 'test-admin-password') => { setValue(instance.document, '#admin-login', 'owner'); setValue(instance.document, '#admin-password', password); click(instance.document, '#unlock'); await new Promise(resolve => setTimeout(resolve, 0)); };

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
  await new Promise(resolve => setTimeout(resolve, 0));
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
  const instance = app({ area: 'johar-town' }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  const { document, window } = instance;
  assert.equal(document.documentElement.lang, 'en'); assert.equal(document.documentElement.dir, 'ltr');
  const visible = document.body.cloneNode(true); visible.querySelectorAll('script').forEach(node => node.remove());
  assert.doesNotMatch(visible.textContent, /اردو|آرڈر/);
  click(document, '#lang-ur'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(document.documentElement.lang, 'ur'); assert.equal(document.documentElement.dir, 'rtl');
  assert.equal(document.querySelector('#support-footer-copy').textContent, 'If you need any help or sponsorship then contact with');
  assert.equal(document.querySelector('#shop-subtitle').textContent, 'Johar Town • دھوبی ڈیسک');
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
  assert.equal(document.title, 'Al-Madina Dry Cleaners | دھوبی ڈیسک');
  const urduPage = document.body.cloneNode(true); urduPage.querySelectorAll('script, [hidden], dialog:not([open]), .brand, #app-startup').forEach(node => node.remove());
  urduPage.querySelector('#shop-title')?.remove(); urduPage.querySelectorAll('.language').forEach(node => node.remove());
  urduPage.querySelector('#bottom-footer')?.remove(); assert.doesNotMatch(urduPage.textContent.replace(/\{(?:اشیا|ٹوکن|رقم|دکان)\}/g, ''), /[A-Za-z]{2,}/);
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
  assert.equal(document.querySelector('#editShopProfile').textContent, 'ترمیم');
  assert.equal(document.querySelector('#saveShopProfile').textContent, 'محفوظ کریں');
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

test('Pro status cannot be granted through a URL flag or static directory entry', async t => {
  const instance = app({ query: '?shop=Fresh+Press&shopId=shop-public&pro=1', shopDirectory: { version: 1, shops: [{ id: 'shop-public', shopName: 'Fresh Press', area: 'johar-town', plan: 'pro', pro: true, status: 'active', subscriptionExpiresAt: '2099-12-31' }] } }); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(document.querySelector('#shop-title').textContent, 'Fresh Press'); assert.equal(document.querySelector('#sponsor').hidden, false); assert.match(document.querySelector('#sponsor-line').textContent, /Test Sponsor/);
  assert.equal(window.localStorage.getItem('dhobi.shop.v1'), '"Fresh Press"');
  const order = { token: 43, total: 450, items: [{ name: 'Coat', qty: 1, price: 450 }] };
  assert.doesNotMatch(window.LaundryApp.makeMessage(order, 'Sponsor line', 'en', true), /Sponsor line/);
  assert.match(window.LaundryApp.makeMessage(order, '', 'ur', true), /آپ کا آرڈر تیار ہے/);
});

test('Shop Name settings save to localStorage, persist on reload, and fill WhatsApp {shop}', async t => {
  const instance = app({ query: '?city=lahore&area=johar-town' }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  const { document, window } = instance;
  click(document, '#rate-open');
  assert.equal(document.querySelector('#shop-name-label').textContent, 'Shop Name');
  assert.equal(document.querySelector('#shopNameInput').value, 'Al-Madina Dry Cleaners');
  assert.equal(document.querySelector('#saveShopProfile').textContent, 'Save');
  assert.equal(document.querySelector('#shop-custom-area-wrap').hidden, true);
  assert.equal(window.getComputedStyle(document.querySelector('#shop-custom-area-wrap')).display, 'none');
  assert.equal(document.querySelector('#shopNameInput').readOnly, true);
  click(document, '#editShopProfile'); setValue(document, '#shopNameInput', 'Fresh Press Laundry'); click(document, '#saveShopProfile');
  assert.equal(document.querySelector('#shop-title').textContent, 'Fresh Press Laundry');
  assert.match(document.title, /Fresh Press Laundry/);
  assert.equal(window.localStorage.getItem('dhobi.shop.v1'), '"Fresh Press Laundry"');

  const reload = app({ query: '?city=lahore&area=johar-town', shopName: JSON.parse(window.localStorage.getItem('dhobi.shop.v1')) }); t.after(() => reload.dom.window.close());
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

test('unauthenticated shop usage is never sent to the admin list', async t => {
  const instance = app({ query: '?shop=Fresh%20Press&area=Gulberg' }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(instance.trackingCalls.some(call => call.url.endsWith('/api/shops/register')), false);
  assert.equal(instance.document.querySelector('#toast').classList.contains('show'), false);
});

test('Location / Area is normalized, persisted, overrides stored value from URL, and updates the subtitle', async t => {
  const instance = app({ query: '?city=lahore&area=Johar+Town', area: 'gulberg', sponsorConfigs: { 'national.json': { area: 'national', active: false, sponsorText: '', expiryDate: '2099-12-31' }, 'f-10-islamabad.json': { area: 'f-10-islamabad', active: true, sponsorText: 'F10 Ad', expiryDate: '2099-12-31' } } }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  const { document, window } = instance;
  assert.equal(document.querySelector('#shop-subtitle').textContent, 'Johar Town • Dhobi Desk');
  assert.equal(window.localStorage.getItem('dhobi_shop_area'), '"johar-town"');
  click(document, '#rate-open');
  assert.equal(document.querySelector('#shop-area-label').textContent, 'Location / Area');
  assert.equal(document.querySelector('#shop-area-select').value, 'johar-town');
  click(document, '#editShopProfile'); setValue(document, '#shop-city-select', 'islamabad', 'change'); setValue(document, '#shop-area-select', 'f-10-islamabad', 'change'); click(document, '#saveShopProfile');
  assert.equal(document.querySelector('#shop-subtitle').textContent, 'F-10 Islamabad • Dhobi Desk');
  assert.equal(window.localStorage.getItem('dhobi_shop_area'), '"f-10-islamabad"');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.ok(instance.fetchCalls.some(url => url.includes('/api/sponsor?') && url.includes('area=f-10-islamabad')));
  const reload = app({ area: JSON.parse(window.localStorage.getItem('dhobi_shop_area')) }); t.after(() => reload.dom.window.close());
  assert.equal(reload.document.querySelector('#shop-subtitle').textContent, 'F 10 Islamabad • Dhobi Desk');
});

test('custom shop area is saved without an area slug and sponsor lookup stays scoped to its city', async t => {
  const instance = app({ query: '?city=lahore' }); t.after(() => instance.dom.window.close()); await new Promise(resolve => setTimeout(resolve, 0));
  click(instance.document, '#rate-open'); click(instance.document, '#editShopProfile'); setValue(instance.document, '#shop-area-select', '__custom__', 'change');
  assert.equal(instance.document.querySelector('#shop-custom-area-wrap').hidden, false);
  setValue(instance.document, '#shop-custom-area', 'Model Town Extension'); click(instance.document, '#saveShopProfile'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(instance.document.querySelector('#shop-subtitle').textContent, 'Model Town Extension • Dhobi Desk');
  assert.equal(JSON.parse(instance.window.localStorage.getItem('dhobi.shop_area_slug.v1')), '');
  assert.equal(JSON.parse(instance.window.localStorage.getItem('dhobi.shop_custom_area.v1')), 'Model Town Extension');
  assert.ok(instance.fetchCalls.some(url => url.includes('/api/sponsor?city=lahore') && !new URL(url).searchParams.has('area')));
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
  assert.equal(instance.document.querySelector('#shop-subtitle').textContent, 'Dha Lahore • Dhobi Desk');
  assert.equal(instance.window.localStorage.getItem('dhobi_shop_area'), '"dha-lahore"');
  assert.ok(instance.fetchCalls.some(url => url.includes('/api/sponsor?') && url.includes('area=dha-lahore')));
  assert.match(instance.window.localStorage.getItem('dhobi.sponsor.area.dha-lahore.v1'), /DHA Lahore Sponsor/);
});

test('valid national sponsor takes priority; inactive national uses the selected local sponsor', async t => {
  const local = { area: 'gulberg', active: true, sponsorText: 'Local Gulberg Ad', expiryDate: '2099-12-31' };
  const national = { area: 'national', active: true, sponsorText: 'National Ad', expiryDate: '2099-12-31' };
  const priority = app({ query: '?area=gulberg', sponsorConfigs: { 'national.json': national, 'gulberg.json': local } }); t.after(() => priority.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(priority.window.localStorage.getItem('dhobi.sponsor.area.gulberg.v1'), /Local Gulberg Ad/);

  const inactive = app({ query: '?area=johar-town', sponsorConfigs: { 'national.json': { ...national, active: false }, 'johar-town.json': { ...local, area: 'johar-town' } } }); t.after(() => inactive.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(inactive.window.localStorage.getItem('dhobi.sponsor.area.johar-town.v1'), /Local Gulberg Ad/);
  assert.ok(inactive.fetchCalls.some(url => url.includes('/api/sponsor?') && url.includes('area=johar-town')));

  const yesterday = new Date(); yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const expired = app({ query: '?area=gulberg', sponsorConfigs: { 'national.json': { ...national, expiryDate: yesterday.toISOString().slice(0, 10) }, 'gulberg.json': local } }); t.after(() => expired.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(expired.window.localStorage.getItem('dhobi.sponsor.area.gulberg.v1'), /Local Gulberg Ad/);
});

test('expired sponsor configs are rejected and no default promotional ad is shown', async t => {
  const date = new Date(); date.setUTCDate(date.getUTCDate() - 1); const yesterday = date.toISOString().slice(0, 10);
  const fallback = { area: 'default', active: true, sponsorText: 'Default Lead Ad', expiryDate: '2099-12-31' };
  const instance = app({ query: '?area=johar-town', sponsorConfigs: {
    'national.json': { area: 'national', active: true, sponsorText: 'Expired National', expiryDate: yesterday },
    'johar-town.json': { area: 'johar-town', active: true, sponsorText: 'Expired Local', expiryDate: yesterday },
    'default.json': fallback
  } }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(instance.document.querySelector('#sponsor').hidden, true);
  assert.equal(instance.fetchCalls.includes('./sponsors/default.json'), false);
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
  assert.equal(instance.document.querySelector('#sponsor').hidden, true);
});

test('shop account registration creates a session and keeps the password out of local storage', async t => {
  const created = { sessionToken: 'shop.session.signature', shop: { id: 'shop-new-1', shopId: 'shop-new-1', phone: '923001234567', shopName: 'Fresh Press', area: 'gulberg', citySlug: 'lahore', areaSlug: 'gulberg', plan: 'free', status: 'active', subscriptionExpiry: null }, state: { orders: [], rates: { dress: [], piece: [] }, templates: [{ text: 'Hello {shop}', textUr: 'سلام {دکان}', active: true }], language: 'en' } };
  const instance = app({ query: '?shop=Fresh+Press&city=lahore&area=Gulberg', accountResponses: { '/api/auth/register': { body: created } } }); t.after(() => instance.dom.window.close());
  const { document, window } = instance; await new Promise(resolve => setTimeout(resolve, 0)); click(document, '#account-register-tab');
  assert.equal(document.querySelector('#register-custom-area-wrap').hidden, true);
  assert.equal(window.getComputedStyle(document.querySelector('#register-custom-area-wrap')).display, 'none');
  setValue(document, '#account-register-name', 'Fresh Press'); setValue(document, '#register-city', 'lahore', 'change'); setValue(document, '#register-area', 'gulberg', 'change'); setValue(document, '#account-register-phone', '0300 1234567'); setValue(document, '#account-register-password', 'a-strong-password');
  assert.equal(document.querySelector('#register-custom-area-wrap').hidden, true);
  setValue(document, '#register-area', '__custom__', 'change'); assert.equal(document.querySelector('#register-custom-area-wrap').hidden, false);
  setValue(document, '#register-area', 'gulberg', 'change'); assert.equal(document.querySelector('#register-custom-area-wrap').hidden, true);
  document.querySelector('#account-register-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await new Promise(resolve => setTimeout(resolve, 0));
  const request = instance.trackingCalls.find(item => item.url.endsWith('/api/auth/register')); const body = JSON.parse(request.options.body);
  assert.equal(body.shopName, 'Fresh Press'); assert.equal(body.citySlug, 'lahore'); assert.equal(body.areaSlug, 'gulberg'); assert.equal(body.area, 'Gulberg'); assert.equal(body.phone, '0300 1234567'); assert.equal(body.password, 'a-strong-password');
  assert.equal(JSON.parse(window.localStorage.getItem('dhobi.auth.session.v1')), 'shop.session.signature');
  assert.equal(document.querySelector('#shop-title').textContent, 'Fresh Press'); assert.equal(document.querySelector('#account-gate').hidden, true, document.querySelector('#account-error').textContent);
  assert.doesNotMatch(window.localStorage.getItem('dhobi.auth.session.v1'), /a-strong-password/);
});

test('signup validation marks the invalid phone field inline in red without submitting', async t => {
  const instance = app({ query: '?city=lahore&area=johar-town' }); t.after(() => instance.dom.window.close()); await new Promise(resolve => setTimeout(resolve, 0));
  const { document, window, trackingCalls } = instance; click(document, '#account-register-tab');
  setValue(document, '#account-register-name', 'Fresh Press'); setValue(document, '#register-city', 'lahore', 'change'); setValue(document, '#register-area', 'johar-town', 'change');
  setValue(document, '#account-register-phone', '0333333333333'); setValue(document, '#account-register-password', 'secure-pass');
  document.querySelector('#account-register-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  const input = document.querySelector('#account-register-phone'), error = document.querySelector('#register-phone-error');
  assert.equal(error.hidden, false); assert.match(error.textContent, /0300 7258736/); assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.ok(input.closest('.account-field').classList.contains('has-error')); assert.equal(document.querySelector('#account-error').textContent, '');
  assert.equal(trackingCalls.some(call => call.url.endsWith('/api/auth/register')), false);
});

test('saved shop sessions restore server state and send debounced cross-browser sync', async t => {
  const result = { sessionToken: 'renewed.session', shop: { id: 'shop-synced', shopId: 'shop-synced', phone: '923001234567', shopName: 'Cloud Cleaners', area: 'Gulberg', citySlug: 'lahore', areaSlug: 'gulberg', customArea: '', plan: 'pro', status: 'active', subscriptionExpiry: '2099-12-31' }, state: { orders: [], rates: { dress: [], piece: [] }, templates: [{ text: 'Hello {shop}', textUr: 'سلام {دکان}', active: true }], language: 'ur' } };
  const instance = app({ authToken: 'old.session', accountResponses: { '/api/auth/me': { body: result } } }); t.after(() => instance.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(instance.document.querySelector('#account-gate').hidden, true); assert.equal(instance.document.querySelector('#shop-title').textContent, 'Cloud Cleaners');
  assert.equal(instance.document.documentElement.lang, 'ur'); assert.equal(JSON.parse(instance.window.localStorage.getItem('dhobi.auth.session.v1')), 'renewed.session');
  assert.equal(instance.document.querySelector('#shopNameInput').value, 'Cloud Cleaners');
  assert.equal(instance.document.querySelector('#shop-city-select').value, 'lahore');
  assert.equal(instance.document.querySelector('#shop-area-select').value, 'gulberg');
  assert.equal(instance.document.querySelector('#shopNameInput').readOnly, true);
  click(instance.document, '#rate-open'); click(instance.document, '#editShopProfile');
  setValue(instance.document, '#shopNameInput', 'Cloud Cleaners East'); click(instance.document, '#saveShopProfile'); assert.equal(instance.document.querySelector('#shop-title').textContent, 'Cloud Cleaners East'); await new Promise(resolve => setTimeout(resolve, 720));
  const sync = instance.trackingCalls.filter(item => item.url.endsWith('/api/sync/state')).at(-1);
  assert.ok(sync); assert.equal(JSON.parse(sync.options.body).shopName, 'Cloud Cleaners East');
});

test('saved login does not flash the gate on reload and logout is visible in both languages', async t => {
  let resolveAuth;
  const result = { sessionToken: 'restored.session', shop: { id: 'shop-restored', shopId: 'shop-restored', shopName: 'Fresh Press', area: 'gulberg', plan: 'free', status: 'active' }, state: { orders: [], rates: { dress: [], piece: [] }, templates: [{ text: 'Hello {shop}', textUr: 'سلام {دکان}', active: true }], language: 'en' } };
  const instance = app({ authToken: 'saved.session', accountResponses: { '/api/auth/me': () => new Promise(resolve => { resolveAuth = () => resolve({ ok: true, status: 200, json: async () => result }); }) } }); t.after(() => instance.dom.window.close());
  const { document, window } = instance;
  assert.equal(document.querySelector('#app-startup').hidden, false);
  assert.equal(document.querySelector('#account-gate').hidden, true);
  assert.equal(document.querySelector('#shop-logout').hidden, true);
  await new Promise(resolve => setTimeout(resolve, 0)); resolveAuth(); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(document.querySelector('#app-startup').hidden, true);
  assert.equal(document.querySelector('#account-gate').hidden, true);
  assert.equal(document.querySelector('#shop-logout').hidden, false);
  assert.equal(document.querySelector('#shop-logout').textContent, 'Log out');
  click(document, '#lang-ur'); assert.equal(document.querySelector('#shop-logout').textContent, 'سائن آؤٹ');
  click(document, '#shop-logout');
  assert.equal(document.querySelector('#account-gate').hidden, false);
  assert.equal(document.querySelector('#shop-logout').hidden, true);
  assert.equal(window.localStorage.getItem('dhobi.auth.session.v1'), null);
});

test('admin password login opens one central shop table with protected Pro and suspension actions', async t => {
  const instance = adminApp({ autoShops: [{ id: 'shop-central-1', shopName: 'Fresh Press', area: 'Gulberg', citySlug: 'lahore', areaSlug: 'gulberg', phone: '923001234567', plan: 'free', status: 'active', lastActiveAt: '2026-12-17T10:00:00Z' }] }); t.after(() => instance.dom.window.close());
  await loginAdmin(instance); const { document } = instance;
  assert.equal(document.querySelector('#stat-total').textContent, '1'); assert.match(document.querySelector('#central-shops-rows').textContent, /Fresh Press/);
  assert.equal(document.querySelector('#admin-view-shops').hidden, false); assert.equal(document.querySelector('#admin-view-onboarding').hidden, true);
  assert.equal(document.querySelector('#shops-rows'), null); assert.match(document.querySelector('#central-shops-rows a.owner-wa').href, /wa\.me\/923001234567/);
  assert.match(document.querySelector('#central-shops-rows').textContent, /••••••••/); assert.match(document.querySelector('#central-shops-rows').textContent, /Securely hashed/);
  click(document, '#central-shops-rows [data-central-action="password"]'); assert.equal(document.querySelector('#password-reset-dialog').open, true); assert.match(document.querySelector('#password-reset-shop').textContent, /Fresh Press/);
  setValue(document, '#password-reset-value', 'FreshPress!2026'); document.querySelector('#password-reset-form').dispatchEvent(new document.defaultView.Event('submit', { bubbles: true, cancelable: true })); await new Promise(resolve => setTimeout(resolve, 0));
  const resetCall = instance.adminApiCalls.find(call => call.url.endsWith('/api/admin/shop/password-reset')); assert.ok(resetCall); assert.equal(JSON.parse(resetCall.options.body).password, 'FreshPress!2026');
  assert.match(document.querySelector('#password-reset-status').textContent, /Password updated/); assert.equal(document.querySelector('#password-reset-copy').disabled, false);
  assert.equal(Object.keys(instance.window.localStorage).some(key => /password/i.test(key)), false); click(document, '#password-reset-copy'); await new Promise(resolve => setTimeout(resolve, 0)); assert.equal(instance.copied.at(-1), 'FreshPress!2026');
  click(document, '#password-reset-close'); assert.equal(document.querySelector('#password-reset-dialog').open, false); assert.equal(document.querySelector('#password-reset-value').value, '');
  click(document, '[data-view-link="locations"]'); await new Promise(resolve => setTimeout(resolve, 0)); click(document, '[data-view-link="shops"]');
  click(document, '#central-shops-rows [data-central-action="location"]'); assert.equal(document.querySelector('#location-dialog').open, true);
  setValue(document, '#location-city', 'lahore', 'change'); setValue(document, '#location-area', 'dha-lahore', 'change');
  document.querySelector('#location-form').dispatchEvent(new document.defaultView.Event('submit', { bubbles: true, cancelable: true })); await new Promise(resolve => setTimeout(resolve, 0));
  const locationCall = instance.adminApiCalls.find(call => call.url.endsWith('/api/admin/shop/location')); assert.ok(locationCall); assert.deepEqual(JSON.parse(locationCall.options.body), { shop_id: 'shop-central-1', city_slug: 'lahore', area_slug: 'dha-lahore', custom_area: '' });
  click(document, '#central-shops-rows [data-central-action="renew30"]'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.ok(instance.adminApiCalls.some(call => call.url.endsWith('/api/admin/shop/update') && JSON.parse(call.options.body).plan === 'pro'));
  setValue(document, '#shops-search', 'not found'); assert.match(document.querySelector('#central-shops-rows').textContent, /No shops match/);
});

test('admin sponsor ads open scoped forms, save to D1, edit, toggle, and confirm delete', async t => {
  const existing = { scope: 'area', scopeKey: 'johar-town', active: true, sponsorText: 'Local offer', expiryDate: '2099-12-31', paymentNote: 'Paid by JazzCash' };
  const instance = adminApp({ autoSponsors: [existing] }); t.after(() => instance.dom.window.close()); await loginAdmin(instance); const { document } = instance;
  click(document, '[data-view-link="ads"]'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.match(document.querySelector('#central-sponsor-list').textContent, /Local offer/); assert.match(document.querySelector('#central-sponsor-list').textContent, /Paid by JazzCash/);
  assert.ok(document.querySelector('#central-sponsor-list table')); assert.match(fs.readFileSync(path.join(root, 'admin.html'), 'utf8'), /\.central-sponsor-list th,\.central-sponsor-list td\{padding:14px 16px/); assert.match(fs.readFileSync(path.join(root, 'admin.html'), 'utf8'), /\.central-sponsor-list td:nth-child\(2\)\{[^}]*min-width:240px[^}]*white-space:normal/s); assert.match(fs.readFileSync(path.join(root, 'admin.html'), 'utf8'), /\.central-sponsor-list \.shop-actions\{[^}]*gap:8px/s); assert.equal(document.querySelector('#central-sponsor-list').classList.contains('shops-table-wrap'), true);
  click(document, '#add-national-ad'); assert.equal(document.querySelector('#sponsor-dialog').open, true); assert.equal(document.querySelector('input[name="scope"][value="national"]').checked, true);
  setValue(document, '#sponsor-text', 'Nationwide offer'); setValue(document, '#expiry', '2099-12-31'); setValue(document, '#payment-ref', 'Rs 3000 Paid'); click(document, '#save-sponsor'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.ok(instance.adminApiCalls.some(call => call.url.endsWith('/api/admin/sponsor/save') && JSON.parse(call.options.body).scope === 'national'));
  click(document, '#area-ad-city'); setValue(document, '#area-ad-city', 'lahore', 'change'); setValue(document, '#area-ad-area', 'gulberg', 'change'); click(document, '#add-local-ad'); assert.equal(document.querySelector('input[name="scope"][value="area"]').checked, true); setValue(document, '#sponsor-text', 'Gulberg offer'); setValue(document, '#expiry', '2099-12-31'); click(document, '#save-sponsor'); await new Promise(resolve => setTimeout(resolve, 0));
  click(document, '#central-sponsor-list [data-sponsor-action="edit"][data-scope="area"][data-scope-key="johar-town"]'); assert.equal(document.querySelector('#sponsor-dialog').open, true); assert.equal(document.querySelector('#sponsor-text').value, 'Local offer'); assert.equal(document.querySelector('#payment-ref').value, 'Paid by JazzCash'); setValue(document, '#sponsor-text', 'Edited local offer'); click(document, '#save-sponsor'); await new Promise(resolve => setTimeout(resolve, 0)); assert.ok(instance.adminApiCalls.some(call => call.url.endsWith('/api/admin/sponsor/save') && JSON.parse(call.options.body).sponsorText === 'Edited local offer'));
  instance.window.confirm = () => false; const deletesBeforeCancel = instance.adminApiCalls.filter(call => call.options.method === 'DELETE').length; click(document, '#central-sponsor-list [data-sponsor-action="delete"][data-scope="area"][data-scope-key="johar-town"]'); assert.equal(instance.adminApiCalls.filter(call => call.options.method === 'DELETE').length, deletesBeforeCancel);
  instance.window.confirm = () => true;
  click(document, '#central-sponsor-list [data-sponsor-action="toggle"][data-scope="area"][data-scope-key="johar-town"]'); await new Promise(resolve => setTimeout(resolve, 0)); assert.ok(instance.adminApiCalls.some(call => call.url.endsWith('/api/admin/sponsor/save') && JSON.parse(call.options.body).active === false));
  click(document, '#central-sponsor-list [data-sponsor-action="delete"][data-scope="area"][data-scope-key="johar-town"]'); await new Promise(resolve => setTimeout(resolve, 0)); assert.ok(instance.adminApiCalls.some(call => call.url.endsWith('/api/admin/sponsor/area/johar-town') && call.options.method === 'DELETE'));
});

test('shop onboarding omits empty parameters, cannot grant Pro, and opens a WhatsApp welcome link', async t => {
  const instance = adminApp(); t.after(() => instance.dom.window.close()); await loginAdmin(instance); const { document, window } = instance;
  click(document, '[data-view-link="onboarding"]'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(document.querySelector('#shop-pro'), null); assert.equal(document.querySelector('#copy-link').disabled, true); assert.equal(document.querySelector('#send-link-whatsapp').disabled, true);
  assert.equal(document.querySelector('#onboarding-link').value, 'https://laundry.test/'); assert.doesNotMatch(document.querySelector('#onboarding-link').value, /shop=|pro=/);
  setValue(document, '#shop-name', 'Fresh Press'); assert.equal(document.querySelector('#copy-link').disabled, false); assert.equal(document.querySelector('#send-link-whatsapp').disabled, false);
  setValue(document, '#onboarding-city', 'lahore', 'change'); setValue(document, '#onboarding-area', 'johar-town', 'change'); const onboarding = new URL(document.querySelector('#onboarding-link').value); assert.equal(onboarding.searchParams.get('shop'), 'Fresh Press'); assert.equal(onboarding.searchParams.get('city'), 'lahore'); assert.equal(onboarding.searchParams.get('area'), 'johar-town'); assert.equal(onboarding.searchParams.has('pro'), false);
  const opened = []; window.open = (...args) => opened.push(args); click(document, '#send-link-whatsapp'); assert.equal(opened.length, 1); assert.equal(opened[0][1], '_blank'); assert.match(opened[0][0], /^https:\/\/wa\.me\/\?text=/); assert.match(decodeURIComponent(opened[0][0]), /Fresh%20Press|Fresh\+Press|Fresh Press/);
});

test('admin logout clears the bearer session and locks the dashboard', async t => {
  const instance = adminApp(); t.after(() => instance.dom.window.close()); await loginAdmin(instance);
  assert.equal(instance.document.querySelector('#manager').hidden, false); assert.ok(instance.window.sessionStorage.getItem('dhobi.admin.unlocked.v1'));
  click(instance.document, '#admin-logout'); assert.equal(instance.document.querySelector('#manager').hidden, true); assert.equal(instance.document.querySelector('#pin-screen').hidden, false); assert.equal(instance.window.sessionStorage.getItem('dhobi.admin.unlocked.v1'), null);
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

test('sponsor footer shows an active one-line ad and stays hidden without a paid sponsor', async t => {
  const instance = app(); t.after(() => instance.dom.window.close()); await new Promise(resolve => setTimeout(resolve, 0));
  const { document } = instance;
  assert.equal(document.querySelector('#status'), null);
  assert.equal(document.querySelector('#sponsor-sub'), null);
  assert.match(document.querySelector('#sponsor-line').textContent, /Sponsored: Test Sponsor/);
  assert.equal(document.querySelector('#sponsor').hidden, false);
  assert.equal(document.querySelector('#support-footer-copy').textContent, 'If you need any help or sponsorship then contact with');
  const contact = document.querySelector('.support-contact a'); assert.equal(contact.textContent, '03317253853'); assert.equal(contact.href, 'https://wa.me/923317253853?text=Assalam-o-Alaikum!%20I%20need%20help%20or%20sponsorship%20details%20for%20Dhobi%20Desk.'); assert.equal(contact.target, '_blank'); assert.equal(contact.rel, 'noopener noreferrer');
  const footerCss = fs.readFileSync(path.join(root, 'index.html'), 'utf8'); assert.match(footerCss, /\.bottom-footer\{[^}]*display:flex;justify-content:space-between/s); assert.match(footerCss, /\.support-contact\{[^}]*color:#dc2626/s); assert.match(footerCss, /\.support-contact a\{[^}]*color:#16a34a/s); assert.match(footerCss, /@media\(max-width:639px\)[\s\S]*?flex-direction:column/);
  const noAd = app({ sponsorConfigs: { 'national.json': { area: 'national', active: false, sponsorText: '', expiryDate: '' }, 'johar-town.json': { area: 'johar-town', active: false, sponsorText: '', expiryDate: '' } } }); t.after(() => noAd.dom.window.close());
  await new Promise(resolve => setTimeout(resolve, 0)); assert.equal(noAd.document.querySelector('#sponsor').hidden, true); assert.ok(noAd.document.querySelector('.support-contact a'));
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

function makeTestD1() {
  const accounts=new Map(), states=new Map(), metrics=new Map(), sponsors=new Map(), cities=new Map(), areas=new Map(), publicStatus=new Map(), attempts=new Map();
  const day=new Date().toISOString().slice(0,10);
  const database = { accounts, states, metrics, sponsors, cities, areas, publicStatus, attempts, prepare(sql) { return { async first() { if(sql.includes('SUM(orders_created)')) { const rows=[...metrics.values()]; return {total_orders:rows.reduce((n,x)=>n+x.orders_created,0),total_whatsapp_clicks:rows.reduce((n,x)=>n+x.whatsapp_clicks,0)}; } return null; }, async all() { if(sql.includes('FROM sponsors')) return {results:[...sponsors.values()]}; if(sql.includes('FROM cities')) return {results:[...cities.values()]}; if(sql.includes('FROM areas')) return {results:[...areas.values()]}; return {results:[]}; }, bind(...v) { const maxBinding = Math.max(0, ...Array.from(sql.matchAll(/\?(\d+)/g), match => Number(match[1]))); if (v.length !== maxBinding) throw new Error(`SQL expects ${maxBinding} bindings; received ${v.length}`); return {
    async first() {
      if(sql.includes('FROM cities WHERE slug')) return cities.get(v[0])||null;
      if(sql.includes('FROM areas WHERE slug')) { const area=areas.get(v[0]); return area && (!v[1] || area.city_slug===v[1]) ? area : null; }
      if(sql.includes('SELECT * FROM shop_accounts WHERE phone')) return [...accounts.values()].find(row=>row.phone===v[0])||null;
      if(sql.includes('SELECT shop_id FROM shop_accounts WHERE shop_id')) { const row=accounts.get(v[0]); return row ? { shop_id: row.shop_id } : null; }
      if(sql.includes('SELECT * FROM shop_accounts WHERE shop_id')) return accounts.get(v[0])||null;
      if(sql.includes('SELECT orders_json')) { const row=states.get(v[0]); return row||null; }
      if(sql.includes('SELECT payload_json')) return publicStatus.get(v[0])||null;
      if(sql.includes('SELECT write_key_hash')) return publicStatus.get(v[0])||null;
      if(sql.includes('SELECT scope') && sql.includes('FROM sponsors WHERE')) return sponsors.get(`${v[0]}:${v[1]}`)||null;
      if(sql.includes('SELECT scope_key')) return sponsors.get(`area:${v[0]}`)||null;
      if(sql.includes('SELECT failed_count')) return attempts.get(v[0])||null;
      if(sql.includes('SUM(orders_created)')) { const records=[...metrics.values()]; const filtered=sql.includes('WHERE date_key')?records.filter(x=>x.date_key===v[0]):records; return { today_orders:filtered.reduce((n,x)=>n+x.orders_created,0), total_orders:filtered.reduce((n,x)=>n+x.orders_created,0), today_whatsapp_clicks:filtered.reduce((n,x)=>n+x.whatsapp_clicks,0), total_whatsapp_clicks:filtered.reduce((n,x)=>n+x.whatsapp_clicks,0) }; }
      return null;
    },
    async run() {
      if(sql.includes('INSERT INTO cities')) cities.set(v[0],{slug:v[0],name:v[1]});
      else if(sql.includes('INSERT INTO areas')) areas.set(v[0],{slug:v[0],city_slug:v[1],name:v[2]});
      else if(sql.includes('DELETE FROM cities')) cities.delete(v[0]);
      else if(sql.includes('DELETE FROM areas WHERE city_slug')) { for(const [key,row] of areas) if(row.city_slug===v[0]) areas.delete(key); }
      else if(sql.includes('DELETE FROM areas WHERE slug')) areas.delete(v[0]);
      else if(sql.includes('INSERT INTO shop_accounts')) { if([...accounts.values()].some(row=>row.phone===v[1])) throw Error('UNIQUE constraint failed'); accounts.set(v[0],{shop_id:v[0],phone:v[1],password_hash:v[2],password_salt:v[3],shop_name:v[4],area:v[5],city_slug:v[6],area_slug:v[7],custom_area:v[8],plan:'free',status:'active',subscription_expiry:null,payment_note:'',created_at:v[9],last_active_at:v[9]}); }
      else if(sql.includes('INSERT INTO shop_state')) states.set(v[0],{orders_json:v[1],rates_json:v[2],templates_json:v[3],language:v[4],updated_at:v[5]});
      else if(sql.includes('UPDATE shop_accounts SET last_active_at = ?2')) { const a=accounts.get(v[0]);if(a)a.last_active_at=v[1]; }
      else if(sql.includes('UPDATE shop_accounts SET shop_name=?2')) { const a=accounts.get(v[0]);if(a){a.shop_name=v[1];a.area=v[2];a.city_slug=v[3];a.area_slug=v[4];a.custom_area=v[5];a.last_active_at=v[6];} }
      else if(sql.includes('UPDATE shop_accounts SET area=?2,city_slug=?3')) { const a=accounts.get(v[0]);if(a){a.area=v[1];a.city_slug=v[2];a.area_slug=v[3];a.custom_area=v[4];} }
      else if(sql.includes('UPDATE shop_accounts SET plan = \'free\' WHERE shop_id')) { const a=accounts.get(v[0]);if(a)a.plan='free'; }
      else if(sql.includes('UPDATE shop_accounts SET plan=?2')) { const a=accounts.get(v[0]);if(a){a.plan=v[1];a.status=v[2];a.subscription_expiry=v[3];a.payment_note=v[4];a.shop_name=v[5];a.area=v[6];} }
      else if(sql.includes('UPDATE shop_accounts SET password_hash=?2,password_salt=?3')) { const a=accounts.get(v[0]);if(a){a.password_hash=v[1];a.password_salt=v[2];} }
      else if(sql.includes('UPDATE shop_accounts SET plan = \'free\' WHERE plan')) {}
      else if(sql.includes('INSERT INTO shop_registry')) {}
      else if(sql.includes('INSERT INTO public_status')) { if(sql.includes('ON CONFLICT')) publicStatus.set(v[0],{write_key_hash:'account-managed',payload_json:v[1],updated_at:v[2]}); else if(!publicStatus.has(v[0])) publicStatus.set(v[0],{write_key_hash:v[1],payload_json:v[2],updated_at:v[3]}); }
      else if(sql.includes('UPDATE public_status')) { const r=publicStatus.get(v[0]);if(r){r.payload_json=v[1];r.updated_at=v[2];} }
      else if(sql.includes('INSERT INTO shop_daily_metrics')) { const key=v[0]+':'+v[1], row=metrics.get(key)||{shop_id:v[0],date_key:v[1],orders_created:0,whatsapp_clicks:0,active_pings:0}; const col=sql.includes('orders_created')?'orders_created':sql.includes('whatsapp_clicks')?'whatsapp_clicks':'active_pings';row[col]++;metrics.set(key,row); }
      else if(sql.includes('INSERT INTO sponsors')) sponsors.set(`${v[0]}:${v[1]}`,{scope:v[0],scope_key:v[1],active:v[2],sponsor_text:v[3],expiry_date:v[4],payment_note:v[5],updated_at:v[6]});
      else if(sql.includes('DELETE FROM sponsors')) sponsors.delete(`${v[0]}:${v[1]}`);
      else if(sql.includes('INSERT INTO admin_login_attempts')) attempts.set(v[0],{failed_count:v[1],locked_until:v[2],updated_at:v[3]});
      else if(sql.includes('DELETE FROM admin_login_attempts')) attempts.delete(v[0]);
      return { success:true };
    },
    async all() {
      if(sql.includes('FROM cities')) return {results:[...cities.values()]};
      if(sql.includes('FROM areas')) return {results:[...areas.values()]};
      if(sql.includes('FROM shop_accounts s LEFT JOIN')) return {results:[...accounts.values()].map(a=>{const m=metrics.get(a.shop_id+':'+day)||{};const all=[...metrics.values()].filter(x=>x.shop_id===a.shop_id);return {...a,today_orders:m.orders_created||0,today_whatsapp_clicks:m.whatsapp_clicks||0,total_orders:all.reduce((n,x)=>n+x.orders_created,0),total_whatsapp_clicks:all.reduce((n,x)=>n+x.whatsapp_clicks,0)}})};
      if(sql.includes('FROM sponsors')) return {results:[...sponsors.values()]};
      return {results:[]};
    }
  }; } }; } }; database.batch = async statements => { for (const statement of statements) await statement.run(); return { success: true }; }; return database;
}

test('Worker SaaS registration, PBKDF2 login, cross-browser sync, analytics, admin controls, and masked tracking work together', async () => {
  const {handleRequest,normalizePhone,validDay,hashPassword}=await import('../worker.mjs');
  assert.equal(normalizePhone('0331 7253852'),'923317253852');assert.equal(validDay('2026-02-29'),false);assert.equal(validDay('2028-02-29'),true);
  const salt=Buffer.alloc(16,7).toString('base64url'), firstHash=await hashPassword('secret-pass',salt), secondHash=await hashPassword('secret-pass',Buffer.alloc(16,8).toString('base64url'));
  assert.notEqual(firstHash,secondHash);assert.doesNotMatch(firstHash,/secret-pass/);
  const DB=makeTestD1(),env={DB,ADMIN_ID:'owner',ADMIN_PASSWORD:'strong-admin-password',ADMIN_SESSION_SECRET:'session-secret-with-enough-entropy-for-tests'};
  DB.cities.set('lahore',{slug:'lahore',name:'Lahore'}); DB.cities.set('islamabad',{slug:'islamabad',name:'Islamabad'});
  DB.areas.set('johar-town',{slug:'johar-town',city_slug:'lahore',name:'Johar Town'}); DB.areas.set('gulberg',{slug:'gulberg',city_slug:'lahore',name:'Gulberg'}); DB.areas.set('dha-lahore',{slug:'dha-lahore',city_slug:'lahore',name:'DHA Lahore'});
  const request=(path,method='GET',body,token,headers={})=>new Request('https://api.test'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const order={id:'order-1',token:42,phone:'923001234567',displayPhone:'0300 1234567',category:'dress',items:[{name:'Dress',price:250,qty:1}],total:250,status:'pending',createdAt:Date.now()};
  let response=await handleRequest(request('/api/auth/register','POST',{shopName:'Fresh Press',citySlug:'lahore',areaSlug:'gulberg',area:'Gulberg',phone:'0300 1234567',password:'shop-secret',state:{orders:[order],rates:{dress:[{name:'Dress',price:250}],piece:[]},templates:[{text:'Ready {items}',textUr:'تیار {اشیا}',active:true}],language:'ur'}}),env);
  assert.equal(response.status,200);let auth=await response.json();assert.equal(auth.shop.area,'Gulberg');assert.equal(auth.state.orders[0].phone,'923001234567');assert.doesNotMatch(JSON.stringify([...DB.accounts.values()]),/shop-secret/);
  const shopToken=auth.sessionToken,shopId=auth.shop.id;
  response=await handleRequest(request('/api/auth/register','POST',{shopName:'Duplicate',citySlug:'lahore',areaSlug:'gulberg',area:'gulberg',phone:'03001234567',password:'shop-secret'}),env);assert.equal(response.status,409);
  response=await handleRequest(request('/api/auth/login','POST',{phone:'03001234567',password:'wrong'}),env);assert.equal(response.status,401);
  response=await handleRequest(request('/api/auth/login','POST',{phone:'03001234567',password:'shop-secret'}),env);assert.equal(response.status,200);auth=await response.json();assert.equal(auth.state.orders[0].token,42);
  const synced={orders:[{...order,token:43}],rates:{dress:[{name:'Dress',price:300}],piece:[]},templates:auth.state.templates,language:'en',shopName:'Fresh Press DHA',area:'DHA Lahore',citySlug:'lahore',areaSlug:'dha-lahore',customArea:''};
  response=await handleRequest(request('/api/sync/state','POST',synced,shopToken),env);assert.equal(response.status,200);
  response=await handleRequest(request('/api/auth/me','GET',undefined,shopToken),env);let me=await response.json();assert.equal(me.shop.area,'DHA Lahore');assert.equal(me.state.orders[0].token,43);
  let publicResponse=await handleRequest(request('/api/status/'+shopId),env);let publicData=await publicResponse.json();assert.equal(publicData.pending[0].last4,'4567');assert.doesNotMatch(JSON.stringify(publicData),/923001234567|phone/);
  for(const event of ['order_created','whatsapp_click','heartbeat']) assert.equal((await handleRequest(request('/api/analytics/event','POST',{event},shopToken),env)).status,200);
  let admin=await handleRequest(request('/api/admin/login','POST',{login:'owner',password:'strong-admin-password'}),env);assert.equal(admin.status,200);const adminToken=(await admin.json()).sessionToken;
  response=await handleRequest(request('/api/locations'),env);assert.equal(response.status,200);assert.deepEqual((await response.json()).cities.map(city=>city.slug),['lahore','islamabad']);
  response=await handleRequest(request('/api/admin/city/save','POST',{name:'  Rawalpindi! '},adminToken),env);assert.equal(response.status,200);assert.equal((await response.json()).city.slug,'rawalpindi');
  response=await handleRequest(request('/api/admin/area/save','POST',{city_slug:'rawalpindi',name:'Satellite Town'},adminToken),env);assert.equal(response.status,200);assert.equal((await response.json()).area.slug,'rawalpindi-satellite-town');
  response=await handleRequest(request('/api/admin/area/rawalpindi-satellite-town','DELETE',undefined,adminToken),env);assert.equal(response.status,200);assert.equal((await response.json()).deleted,'rawalpindi-satellite-town');
  response=await handleRequest(request('/api/admin/area/rawalpindi-satellite-town','DELETE',undefined,adminToken),env);assert.equal(response.status,404);
  response=await handleRequest(request('/api/admin/area/save','POST',{city_slug:'missing',name:'Invalid'},adminToken),env);assert.equal(response.status,404);
  response=await handleRequest(request('/api/admin/city/save','POST',{name:'Denied'}),env);assert.equal(response.status,401);
  response=await handleRequest(request('/api/admin/dashboard','GET',undefined,adminToken),env);let dashboard=await response.json();assert.equal(response.status,200,JSON.stringify(dashboard));assert.equal(dashboard.kpis.totalShops,1);assert.equal(dashboard.kpis.todayOrders,1);assert.equal(dashboard.kpis.todayWhatsappClicks,1);assert.equal(dashboard.shops[0].area,'DHA Lahore');assert.equal(dashboard.shops[0].phone,'923001234567');
  const originalPasswordHash=DB.accounts.get(shopId).password_hash;
  response=await handleRequest(request('/api/admin/shop/password-reset','POST',{shopId,password:'replacement-secret'}),env);assert.equal(response.status,401);
  response=await handleRequest(request('/api/admin/shop/password-reset','POST',{shopId,password:'short'},adminToken),env);assert.equal(response.status,400);
  response=await handleRequest(request('/api/admin/shop/password-reset','POST',{shopId,password:'replacement-secret'},adminToken),env);assert.equal(response.status,200);assert.equal((await response.json()).ok,true);assert.notEqual(DB.accounts.get(shopId).password_hash,originalPasswordHash);assert.doesNotMatch(JSON.stringify(DB.accounts.get(shopId)),/replacement-secret/);
  response=await handleRequest(request('/api/auth/login','POST',{phone:'03001234567',password:'replacement-secret'}),env);assert.equal(response.status,200);
  response=await handleRequest(request('/api/auth/login','POST',{phone:'03001234567',password:'shop-secret'}),env);assert.equal(response.status,401);
  assert.equal((await handleRequest(request('/api/admin/shop/update','POST',{shopId,plan:'pro',status:'active',subscriptionExpiry:'2027-01-01',paymentNote:'Rs 500 paid'},adminToken),env)).status,200);
  response=await handleRequest(request('/api/auth/me','GET',undefined,shopToken),env);assert.equal((await response.json()).shop.plan,'pro');
  const yesterday=new Date();yesterday.setUTCDate(yesterday.getUTCDate()-1);const past=yesterday.toISOString().slice(0,10);
  await handleRequest(request('/api/admin/shop/update','POST',{shopId,plan:'pro',subscriptionExpiry:past},adminToken),env);
  response=await handleRequest(request('/api/auth/me','GET',undefined,shopToken),env);assert.equal((await response.json()).shop.plan,'free');
  await handleRequest(request('/api/admin/shop/update','POST',{shopId,status:'suspended'},adminToken),env);
  response=await handleRequest(request('/api/auth/me','GET',undefined,shopToken),env);assert.equal(response.status,403);
  response=await handleRequest(request('/api/admin/shop/location','POST',{shop_id:shopId,city_slug:'lahore',area_slug:'johar-town',custom_area:''},adminToken),env);assert.equal(response.status,200);assert.equal((await response.json()).area_slug,'johar-town');assert.equal(DB.accounts.get(shopId).city_slug,'lahore');
  await handleRequest(request('/api/admin/sponsor/save','POST',{scope:'area',scopeKey:'johar-town',active:true,sponsorText:'Local ad',expiryDate:'2099-12-31'},adminToken),env);
  await handleRequest(request('/api/admin/sponsor/save','POST',{scope:'city',scopeKey:'lahore',active:true,sponsorText:'City ad',expiryDate:'2099-12-31'},adminToken),env);
  await handleRequest(request('/api/admin/sponsor/save','POST',{scope:'national',active:true,sponsorText:'National ad',expiryDate:'2099-12-31'},adminToken),env);
  response=await handleRequest(request('/api/sponsor?city=lahore&area=johar-town'),env);assert.equal((await response.json()).sponsorText,'Local ad');
  response=await handleRequest(request('/api/admin/sponsor/area/johar-town','DELETE',undefined,adminToken),env);assert.equal(response.status,200);
  response=await handleRequest(request('/api/sponsor?city=lahore&area=johar-town'),env);assert.equal((await response.json()).sponsorText,'City ad');
  await handleRequest(request('/api/admin/sponsor/city/lahore','DELETE',undefined,adminToken),env);
  response=await handleRequest(request('/api/sponsor?city=lahore&area=johar-town'),env);assert.equal((await response.json()).sponsorText,'National ad');
  await handleRequest(request('/api/admin/sponsor/national/national','DELETE',undefined,adminToken),env);
  response=await handleRequest(request('/api/sponsor?city=lahore&area=johar-town'),env);let noSponsor=await response.json();assert.deepEqual({active:noSponsor.active,text:noSponsor.text},{active:false,text:''});
  response=await handleRequest(request('/api/admin/sponsor/area/johar-town','DELETE'),env);assert.equal(response.status,401);
  const expiredDate=new Date();expiredDate.setUTCDate(expiredDate.getUTCDate()-1);const expired=expiredDate.toISOString().slice(0,10);
  await handleRequest(request('/api/admin/sponsor/save','POST',{scope:'area',scopeKey:'johar-town',active:true,sponsorText:'Expired',expiryDate:expired},adminToken),env);
  response=await handleRequest(request('/api/sponsor?city=lahore&area=johar-town'),env);assert.equal((await response.json()).active,false);
  response=await handleRequest(request('/api/admin/city/lahore','DELETE',undefined,adminToken),env);assert.equal(response.status,200);assert.equal(DB.areas.has('johar-town'),false);assert.equal(DB.accounts.has(shopId),true);
  const badLogin=()=>handleRequest(request('/api/admin/login','POST',{login:'owner',password:'wrong'},undefined,{'CF-Connecting-IP':'192.0.2.55'}),env);
  for(let i=0;i<5;i++) response=await badLogin();assert.equal(response.status,429);
});

test('PWA shell, sponsor schema, static admin tools, and scrolling affordances are present', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.equal(manifest.display, 'standalone'); assert.equal(manifest.theme_color, '#0F6848'); assert.equal(manifest.name, 'Dhobi Desk'); assert.equal(manifest.short_name, 'Dhobi Desk');
  assert.ok(manifest.icons.every(icon => icon.src.startsWith('data:image/svg+xml,')));
  assert.match(sw, /caches\.open\(CACHE_NAME\).*cache\.addAll\(SHELL\)/s); assert.match(sw, /sponsors.*json/); assert.match(sw, /track\.html/); assert.match(sw, /admin\.html/); assert.match(sw, /status/);
  for (const file of ['sponsors/national.json', 'sponsors/johar-town.json', 'sponsors/default.json']) {
    const config = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
    assert.equal(typeof config.active, 'boolean'); assert.equal(typeof config.sponsorText, 'string'); if (file !== 'sponsors/default.json') assert.match(config.expiryDate, /^\d{4}-\d{2}-\d{2}$/); assert.doesNotMatch(config.sponsorText, /[\r\n]/);
  }
  const shopDirectory = JSON.parse(fs.readFileSync(path.join(root, 'shops.json'), 'utf8'));
  assert.equal(shopDirectory.version, 1); assert.ok(Array.isArray(shopDirectory.shops));
  const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  assert.match(admin, /api\/admin\/login/); assert.match(admin, /api\/admin\/dashboard/); assert.match(admin, /api\/admin\/sponsor\/save/); assert.match(admin, /api\/admin\/sponsor/); assert.match(admin, /onboarding-link/);
  assert.match(admin, /\+ Add National Ad/); assert.match(admin, /\+ Add Local Area Ad/); assert.match(admin, /sponsor-dialog/); assert.match(admin, /PAYMENT NOTE/); assert.match(admin, /Export Shops Backup \(JSON\)/); assert.doesNotMatch(admin, /api\.github\.com|github-token|repo-owner|Publish to GitHub/);
  assert.match(html, /If you need any help or sponsorship then contact with/); assert.match(html, /href="https:\/\/wa\.me\/923317253853\?text=/); assert.match(html, /\.support-contact a\{color:#16a34a/); assert.match(html, /#dc2626/); assert.match(sw, /dhobi-desk-v29-account-custom-area-hidden/);
  assert.match(admin, /Registered shops/); assert.match(admin, /central-shops-rows/); assert.match(admin, /data-view-link="shops"/);
  assert.match(fs.readFileSync(path.join(root, 'track.html'), 'utf8'), /aria-label="Search through token"/);
  assert.match(fs.readFileSync(path.join(root, 'track.html'), 'utf8'), /aria-label="Search through phone last 4 digits"/);
  assert.match(fs.readFileSync(path.join(root, 'worker.mjs'), 'utf8'), /CREATE|public_status/);
  assert.match(fs.readFileSync(path.join(root, 'wrangler.toml'), 'utf8'), /database_name = "dhobidesk-tracking"/);
  assert.equal(fs.existsSync(path.join(root, 'status/al-madina.json')), false);
  assert.deepEqual(shopDirectory.shops, []);
  const defaultSponsor = JSON.parse(fs.readFileSync(path.join(root, 'sponsors/default.json'), 'utf8')); assert.equal(defaultSponsor.active, false); assert.equal(defaultSponsor.sponsorText, '');
  assert.equal(fs.existsSync(path.join(root, '_redirects')), false, 'Pages built-in .html routing is used without a redirect loop');
  assert.doesNotMatch(html, /href=["']\.\/admin\.html/);
  assert.match(script, /serviceWorker\.register\('\.\/sw\.js'\)/);
  assert.match(html, /scroll-behavior:smooth/); assert.match(html, /overscroll-behavior:contain/);
});
