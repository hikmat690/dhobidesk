const MAX_BODY_BYTES = 2_000_000;
const MAX_ORDERS = 5000;
const SESSION_SECONDS = 4 * 60 * 60;
const PASSWORD_ITERATIONS = 100_000;
const DEFAULT_RATES = { dress: [], piece: [] };
const DEFAULT_TEMPLATES = [{ text: 'Assalam o Alaikum! Aapka order tayyar hai. {items} Token #{token}. Kul raqam Rs {total}. Shukriya, {shop}', textUr: 'السلام علیکم! آپ کا آرڈر تیار ہے۔ {اشیا}، ٹوکن نمبر {ٹوکن}۔ کل رقم {رقم} روپے۔ شکریہ، {دکان}', active: true }];

const json = (value, status = 200, origin = '') => {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Shop-Key', 'Access-Control-Max-Age': '86400', Vary: 'Origin' });
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  return new Response(JSON.stringify(value), { status, headers });
};
const allowedOrigin = value => value === 'https://dhobidesk.pages.dev' || /^https:\/\/[a-z0-9-]+\.dhobidesk\.pages\.dev$/.test(value || '') || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(value || '') ? value : '';
const text = (value, max = 120) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '';
const slug = value => text(value, 80).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const validDay = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number), date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};
const today = () => new Date().toISOString().slice(0, 10);
const newId = () => `shop-${crypto.randomUUID().replace(/-/g, '')}`;
const normalizePhone = value => {
  const digits = String(value || '').replace(/\D/g, '');
  if (/^03\d{9}$/.test(digits)) return `92${digits.slice(1)}`;
  if (/^923\d{9}$/.test(digits)) return digits;
  return '';
};
const jsonBytes = value => new TextEncoder().encode(JSON.stringify(value)).byteLength;
function cleanState(value) {
  if (!value || typeof value !== 'object') return null;
  const orders = Array.isArray(value.orders) ? value.orders.filter(item => item && typeof item === 'object' && Number.isSafeInteger(Number(item.token)) && ['pending', 'done', 'trash'].includes(item.status)).slice(-MAX_ORDERS).map(order => ({
    id: text(order.id, 100), token: Math.max(1, Math.floor(Number(order.token))), phone: text(order.phone, 16).replace(/\D/g, '').slice(-12), displayPhone: text(order.displayPhone, 24), category: order.category === 'piece' ? 'piece' : 'dress',
    items: (Array.isArray(order.items) ? order.items : []).slice(0, 50).filter(item => item && typeof item.name === 'string').map(item => ({ name: text(item.name, 60), price: Math.max(0, Math.floor(Number(item.price) || 0)), qty: Math.max(1, Math.min(1000, Math.floor(Number(item.qty) || 1))) })),
    total: Math.max(0, Number(order.total) || 0), status: order.status, createdAt: Number(order.createdAt) || Date.now(), ...(Number(order.deletedAt) > 0 ? { deletedAt: Number(order.deletedAt) } : {}), ...(Number(order.completedAt) > 0 ? { completedAt: Number(order.completedAt) } : {})
  })) : [];
  const ratesRaw = value.rates && typeof value.rates === 'object' ? value.rates : DEFAULT_RATES;
  const rates = Object.fromEntries(['dress', 'piece'].map(key => {
    const rows = (Array.isArray(ratesRaw[key]) ? ratesRaw[key] : []).slice(0, 500)
      .filter(item => item && typeof item.name === 'string' && item.name.trim())
      .map(item => ({ name: text(item.name, 60), price: Math.max(0, Math.floor(Number(item.price) || 0)) }));
    return [key, rows];
  }));
  const templates = Array.isArray(value.templates) ? value.templates.slice(0, 30).filter(item => item && typeof item.text === 'string').map(item => ({ text: item.text.slice(0, 3000), textUr: typeof item.textUr === 'string' ? item.textUr.slice(0, 3000) : '', active: item.active === true })) : DEFAULT_TEMPLATES;
  return { orders, rates, templates: templates.length ? templates : DEFAULT_TEMPLATES, language: value.language === 'ur' ? 'ur' : 'en' };
}
function publicPayload(shop, state, updatedAt) {
  const toPublic = order => ({ token: order.token, last4: String(order.phone || '').replace(/\D/g, '').slice(-4).padStart(4, '0'), items: order.items.map(item => ({ name: item.name, qty: item.qty })), total: order.total });
  return { shopId: shop.shop_id, shopName: shop.shop_name, area: shop.area, pro: shop.plan === 'pro', updatedAt, pending: state.orders.filter(order => order.status === 'pending').map(toPublic), done: state.orders.filter(order => order.status === 'done').map(toPublic) };
}
function base64url(bytes) { let binary = ''; for (const value of bytes) binary += String.fromCharCode(value); return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, ''); }
function decode64(value) { return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)), c => c.charCodeAt(0)); }
async function issueToken(payload, secret) {
  const body = base64url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return `${body}.${base64url(new Uint8Array(signature))}`;
}
async function readToken(request, secret) {
  if (!secret) return null;
  const [body, signature, extra] = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').split('.');
  if (!body || !signature || extra) return null;
  try {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('HMAC', key, decode64(signature), new TextEncoder().encode(body))) return null;
    const payload = JSON.parse(new TextDecoder().decode(decode64(body)));
    return Number(payload.exp) > Math.floor(Date.now() / 1000) ? payload : null;
  } catch { return null; }
}
async function hashPassword(password, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: decode64(salt), iterations: PASSWORD_ITERATIONS }, material, 256);
  return base64url(new Uint8Array(bits));
}
async function equalText(left, right) {
  const a = new TextEncoder().encode(String(left)), b = new TextEncoder().encode(String(right));
  let diff = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}
async function bodyJson(request) {
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > MAX_BODY_BYTES) throw Object.assign(Error('Request body is too large'), { status: 413 });
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) throw Object.assign(Error('Request body is too large'), { status: 413 });
  try { return JSON.parse(raw); } catch { throw Object.assign(Error('Invalid JSON'), { status: 400 }); }
}
const safeShop = row => ({ id: row.shop_id, shopId: row.shop_id, phone: row.phone, shopName: row.shop_name, area: row.area, citySlug: row.city_slug || '', areaSlug: row.area_slug || '', customArea: row.custom_area || '', plan: row.plan, status: row.status, subscriptionExpiry: row.subscription_expiry, paymentNote: row.payment_note || '', createdAt: row.created_at, lastActiveAt: row.last_active_at });
const safeLocation = row => ({ slug: row.slug, name: row.name });
async function resolveLocation(env, body, fallback = {}) {
  const hasDynamicFields = ['citySlug', 'areaSlug', 'customArea'].some(key => Object.hasOwn(body || {}, key));
  if (!hasDynamicFields) return { citySlug: fallback.city_slug || '', areaSlug: fallback.area_slug || '', customArea: fallback.custom_area || '', area: slug(body?.area) || fallback.area || '' };
  const citySlug = slug(body.citySlug), areaSlug = slug(body.areaSlug), customArea = text(body.customArea, 80).replace(/\s+/g, ' ');
  // Keep older signed-in accounts usable until their shopkeeper chooses a D1-managed location.
  if (!citySlug && !(fallback.city_slug || '') && !areaSlug && !customArea) return { citySlug: '', areaSlug: '', customArea: '', area: slug(body?.area) || fallback.area || '' };
  let city = null, area = null;
  if (citySlug) city = await env.DB.prepare('SELECT slug, name FROM cities WHERE slug=?1').bind(citySlug).first();
  if (!city) throw Object.assign(Error('Choose a valid city.'), { status: 400 });
  if (areaSlug) {
    area = await env.DB.prepare('SELECT slug, city_slug, name FROM areas WHERE slug=?1 AND city_slug=?2').bind(areaSlug, citySlug).first();
    if (!area) throw Object.assign(Error('Choose a valid area for this city.'), { status: 400 });
  } else if (!customArea) throw Object.assign(Error('Choose an area or enter your custom area.'), { status: 400 });
  return { citySlug, areaSlug, customArea, area: customArea || area?.name || '' };
}
async function getShop(request, env) {
  const token = await readToken(request, env.ADMIN_SESSION_SECRET || '');
  if (!token || token.scope !== 'shop' || !token.sub) return null;
  return await env.DB.prepare('SELECT * FROM shop_accounts WHERE shop_id = ?1').bind(token.sub).first();
}
async function getAdmin(request, env) {
  const token = await readToken(request, env.ADMIN_SESSION_SECRET || '');
  return token?.scope === 'admin' ? token : null;
}
const accountState = async (env, shopId) => {
  const row = await env.DB.prepare('SELECT orders_json, rates_json, templates_json, language FROM shop_state WHERE shop_id = ?1').bind(shopId).first();
  if (!row) return { orders: [], rates: DEFAULT_RATES, templates: DEFAULT_TEMPLATES, language: 'en' };
  try { return cleanState({ orders: JSON.parse(row.orders_json), rates: JSON.parse(row.rates_json), templates: JSON.parse(row.templates_json), language: row.language }) || { orders: [], rates: DEFAULT_RATES, templates: DEFAULT_TEMPLATES, language: 'en' }; } catch { return { orders: [], rates: DEFAULT_RATES, templates: DEFAULT_TEMPLATES, language: 'en' }; }
};
async function shopResponse(env, row, origin) {
  if (row.plan === 'pro' && row.subscription_expiry && row.subscription_expiry < today()) {
    await env.DB.prepare("UPDATE shop_accounts SET plan = 'free' WHERE shop_id = ?1").bind(row.shop_id).run(); row.plan = 'free';
  }
  return json({ sessionToken: await issueToken({ scope: 'shop', sub: row.shop_id, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }, env.ADMIN_SESSION_SECRET), shop: safeShop(row), state: await accountState(env, row.shop_id) }, 200, origin);
}
async function adminLogin(request, env, origin) {
  if (!env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET) return json({ error: 'Admin access is not configured on the Worker.' }, 503, origin);
  const body = await bodyJson(request), login = text(body?.login, 100), password = typeof body?.password === 'string' ? body.password : '';
  if (!login || !password) return json({ error: 'Enter your admin ID and password.' }, 400, origin);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const attemptKey = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ip}|${login.toLowerCase()}`))));
  const record = await env.DB.prepare('SELECT failed_count, locked_until FROM admin_login_attempts WHERE attempt_key = ?1').bind(attemptKey).first();
  if (Number(record?.locked_until) > Date.now()) return json({ error: 'Too many attempts. Try again after 15 minutes.' }, 429, origin);
  const loginOk = !env.ADMIN_ID || await equalText(login.toLowerCase(), String(env.ADMIN_ID).toLowerCase());
  const valid = loginOk && await equalText(password, env.ADMIN_PASSWORD);
  if (!valid) {
    const failures = Number(record?.failed_count || 0) + 1, locked = failures >= 5 ? Date.now() + 15 * 60 * 1000 : 0;
    await env.DB.prepare('INSERT INTO admin_login_attempts (attempt_key, failed_count, locked_until, updated_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(attempt_key) DO UPDATE SET failed_count = excluded.failed_count, locked_until = excluded.locked_until, updated_at = excluded.updated_at').bind(attemptKey, failures, locked, new Date().toISOString()).run();
    return json({ error: locked ? 'Too many attempts. Try again after 15 minutes.' : 'Admin ID or password is incorrect.' }, locked ? 429 : 401, origin);
  }
  await env.DB.prepare('DELETE FROM admin_login_attempts WHERE attempt_key = ?1').bind(attemptKey).run();
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  return json({ sessionToken: await issueToken({ scope: 'admin', exp: expiresAt }, env.ADMIN_SESSION_SECRET), expiresAt }, 200, origin);
}

export async function handleRequest(request, env) {
  const origin = allowedOrigin(request.headers.get('Origin'));
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}), 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Shop-Key', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } });
  const url = new URL(request.url), path = url.pathname;
  try {
    if (path === '/api/health' && request.method === 'GET') return json({ ok: true, service: 'Dhobi Desk' }, 200, origin);
    if (path === '/api/locations' && request.method === 'GET') {
      const cityRows = await env.DB.prepare('SELECT slug,name FROM cities ORDER BY name COLLATE NOCASE').all();
      const areaRows = await env.DB.prepare('SELECT slug,city_slug,name FROM areas ORDER BY name COLLATE NOCASE').all();
      const areasByCity = new Map();
      for (const area of areaRows.results || []) { const list = areasByCity.get(area.city_slug) || []; list.push({ slug: area.slug, name: area.name }); areasByCity.set(area.city_slug, list); }
      return json({ cities: (cityRows.results || []).map(city => ({ slug: city.slug, name: city.name, areas: areasByCity.get(city.slug) || [] })) }, 200, origin);
    }
    if (path === '/api/admin/city/save' && request.method === 'POST') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const body = await bodyJson(request), name = text(body.name, 80).replace(/\s+/g, ' '), citySlug = slug(body.slug || name);
      if (!name || !citySlug) return json({ error: 'Enter a valid city name.' }, 400, origin);
      await env.DB.prepare('INSERT INTO cities (slug,name) VALUES (?1,?2) ON CONFLICT(slug) DO UPDATE SET name=excluded.name').bind(citySlug, name).run();
      return json({ ok: true, city: { slug: citySlug, name } }, 200, origin);
    }
    const cityMatch = path.match(/^\/api\/admin\/city\/([A-Za-z0-9_-]{1,80})\/?$/);
    if (cityMatch && request.method === 'DELETE') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const citySlug = slug(decodeURIComponent(cityMatch[1])), city = await env.DB.prepare('SELECT slug FROM cities WHERE slug=?1').bind(citySlug).first();
      if (!city) return json({ error: 'City not found.' }, 404, origin);
      await env.DB.batch([env.DB.prepare('DELETE FROM areas WHERE city_slug=?1').bind(citySlug), env.DB.prepare('DELETE FROM cities WHERE slug=?1').bind(citySlug)]);
      return json({ ok: true, deleted: citySlug }, 200, origin);
    }
    if (path === '/api/admin/area/save' && request.method === 'POST') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const body = await bodyJson(request), citySlug = slug(body.city_slug || body.citySlug), name = text(body.name, 80).replace(/\s+/g, ' '), areaSlug = slug(body.slug || `${citySlug}-${slug(name)}`);
      if (!citySlug || !name || !areaSlug) return json({ error: 'Enter a valid area and city.' }, 400, origin);
      if (!await env.DB.prepare('SELECT slug FROM cities WHERE slug=?1').bind(citySlug).first()) return json({ error: 'City not found.' }, 404, origin);
      await env.DB.prepare('INSERT INTO areas (slug,city_slug,name) VALUES (?1,?2,?3) ON CONFLICT(slug) DO UPDATE SET city_slug=excluded.city_slug,name=excluded.name').bind(areaSlug, citySlug, name).run();
      return json({ ok: true, area: { slug: areaSlug, city_slug: citySlug, name } }, 200, origin);
    }
    const areaMatch = path.match(/^\/api\/admin\/area\/([A-Za-z0-9_-]{1,80})\/?$/);
    if (areaMatch && request.method === 'DELETE') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const areaSlug = slug(decodeURIComponent(areaMatch[1])), area = await env.DB.prepare('SELECT slug FROM areas WHERE slug=?1').bind(areaSlug).first();
      if (!area) return json({ error: 'Area not found.' }, 404, origin);
      await env.DB.prepare('DELETE FROM areas WHERE slug=?1').bind(areaSlug).run();
      return json({ ok: true, deleted: areaSlug }, 200, origin);
    }
    if (path === '/api/auth/register' && request.method === 'POST') {
      const body = await bodyJson(request), shopName = text(body.shopName, 60).replace(/\s+/g, ' '), phone = normalizePhone(body.phone), password = body.password;
      let location; try { location = await resolveLocation(env, body); } catch (error) { return json({ error: error.message }, error.status || 400, origin); }
      const area = location.area || slug(body.area);
      if (!shopName || !location.citySlug || !area || !phone || typeof password !== 'string' || password.length < 6 || password.length > 128) return json({ error: 'Enter a shop name, valid city and area, Pakistani mobile number, and password of at least 6 characters.' }, 400, origin);
      if (!env.ADMIN_SESSION_SECRET) return json({ error: 'Account service is not configured.' }, 503, origin);
      const shopId = newId(), now = new Date().toISOString(), saltBytes = crypto.getRandomValues(new Uint8Array(16)), salt = base64url(saltBytes), passwordHash = await hashPassword(password, salt);
      const state = cleanState(body.state || {}) || { orders: [], rates: DEFAULT_RATES, templates: DEFAULT_TEMPLATES, language: 'en' };
      try {
        await env.DB.prepare('INSERT INTO shop_accounts (shop_id, phone, password_hash, password_salt, shop_name, area, city_slug, area_slug, custom_area, plan, status, created_at, last_active_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, \'free\', \'active\', ?10, ?10)').bind(shopId, phone, passwordHash, salt, shopName, area, location.citySlug || null, location.areaSlug || null, location.customArea || null, now).run();
        await env.DB.prepare('INSERT INTO shop_state (shop_id, orders_json, rates_json, templates_json, language, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(shopId, JSON.stringify(state.orders), JSON.stringify(state.rates), JSON.stringify(state.templates), state.language, now).run();
        const row = await env.DB.prepare('SELECT * FROM shop_accounts WHERE shop_id = ?1').bind(shopId).first();
        await env.DB.prepare('INSERT INTO shop_registry (shop_id, shop_name, area, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT(shop_id) DO UPDATE SET shop_name=excluded.shop_name, area=excluded.area, last_seen_at=excluded.last_seen_at').bind(shopId, shopName, area, now).run();
        await env.DB.prepare('INSERT OR IGNORE INTO public_status (shop_id, write_key_hash, payload_json, updated_at) VALUES (?1, ?2, ?3, ?4)').bind(shopId, 'account-managed', JSON.stringify(publicPayload(row, state, now)), now).run();
        return await shopResponse(env, row, origin);
      } catch (error) {
        if (/UNIQUE|constraint/i.test(String(error?.message))) return json({ error: 'An account already exists for this phone number. Please sign in.' }, 409, origin);
        throw error;
      }
    }
    if (path === '/api/auth/login' && request.method === 'POST') {
      const body = await bodyJson(request), phone = normalizePhone(body.phone);
      if (!phone || typeof body.password !== 'string') return json({ error: 'Enter a valid Pakistani phone number and password.' }, 400, origin);
      const row = await env.DB.prepare('SELECT * FROM shop_accounts WHERE phone = ?1').bind(phone).first();
      const candidate = await hashPassword(body.password.slice(0, 128), row?.password_salt || base64url(new Uint8Array(16)));
      if (!row || !await equalText(candidate, row.password_hash)) return json({ error: 'Phone number or password is incorrect.' }, 401, origin);
      if (row.status === 'suspended') return json({ error: 'This account is suspended. Please contact Dhobi Desk support.' }, 403, origin);
      await env.DB.prepare('UPDATE shop_accounts SET last_active_at = ?2 WHERE shop_id = ?1').bind(row.shop_id, new Date().toISOString()).run(); row.last_active_at = new Date().toISOString();
      return shopResponse(env, row, origin);
    }
    if (path === '/api/auth/me' && request.method === 'GET') {
      const row = await getShop(request, env);
      if (!row) return json({ error: 'Sign in again to continue.' }, 401, origin);
      if (row.status === 'suspended') return json({ error: 'This account is suspended. Please contact Dhobi Desk support.' }, 403, origin);
      const now = new Date().toISOString(); await env.DB.prepare('UPDATE shop_accounts SET last_active_at = ?2 WHERE shop_id = ?1').bind(row.shop_id, now).run(); row.last_active_at = now;
      const result = await shopResponse(env, row, origin); return result;
    }
    if (path === '/api/sync/state' && request.method === 'POST') {
      const row = await getShop(request, env);
      if (!row) return json({ error: 'Sign in again to sync.' }, 401, origin);
      if (row.status === 'suspended') return json({ error: 'This account is suspended.' }, 403, origin);
      const body = await bodyJson(request), state = cleanState(body);
      if (!state) return json({ error: 'Invalid shop state.' }, 400, origin);
      const shopName = text(body.shopName, 60).replace(/\s+/g, ' ') || row.shop_name; let location;
      try { location = await resolveLocation(env, body, row); } catch (error) { return json({ error: error.message }, error.status || 400, origin); }
      const area = location.area || row.area, now = new Date().toISOString();
      if (jsonBytes(state) > MAX_BODY_BYTES) return json({ error: 'Shop state is too large.' }, 413, origin);
      await env.DB.prepare('UPDATE shop_accounts SET shop_name=?2, area=?3, city_slug=?4, area_slug=?5, custom_area=?6, last_active_at=?7 WHERE shop_id=?1').bind(row.shop_id, shopName, area, location.citySlug || null, location.areaSlug || null, location.customArea || null, now).run();
      await env.DB.prepare('INSERT INTO shop_state (shop_id, orders_json, rates_json, templates_json, language, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(shop_id) DO UPDATE SET orders_json=excluded.orders_json, rates_json=excluded.rates_json, templates_json=excluded.templates_json, language=excluded.language, updated_at=excluded.updated_at').bind(row.shop_id, JSON.stringify(state.orders), JSON.stringify(state.rates), JSON.stringify(state.templates), state.language, now).run();
      const updated = { ...row, shop_name: shopName, area, city_slug: location.citySlug, area_slug: location.areaSlug, custom_area: location.customArea, last_active_at: now };
      await env.DB.prepare('INSERT INTO shop_registry (shop_id, shop_name, area, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(shop_id) DO UPDATE SET shop_name=excluded.shop_name, area=excluded.area, last_seen_at=excluded.last_seen_at').bind(row.shop_id, shopName, area, row.created_at, now).run();
      const publicData = publicPayload(updated, state, now);
      await env.DB.prepare('INSERT INTO public_status (shop_id, write_key_hash, payload_json, updated_at) VALUES (?1, \'account-managed\', ?2, ?3) ON CONFLICT(shop_id) DO UPDATE SET payload_json=excluded.payload_json, updated_at=excluded.updated_at').bind(row.shop_id, JSON.stringify(publicData), now).run();
      return json({ ok: true, updatedAt: now }, 200, origin);
    }
    if (path === '/api/analytics/event' && request.method === 'POST') {
      const row = await getShop(request, env);
      if (!row) return json({ error: 'Sign in again to continue.' }, 401, origin);
      if (row.status === 'suspended') return json({ error: 'This account is suspended.' }, 403, origin);
      const body = await bodyJson(request), event = body.event;
      const column = { order_created: 'orders_created', whatsapp_click: 'whatsapp_clicks', heartbeat: 'active_pings' }[event];
      if (!column) return json({ error: 'Unsupported event.' }, 400, origin);
      const now = new Date(), dateKey = now.toISOString().slice(0, 10), stamp = now.toISOString();
      await env.DB.prepare(`INSERT INTO shop_daily_metrics (shop_id,date_key,${column}) VALUES (?1,?2,1) ON CONFLICT(shop_id,date_key) DO UPDATE SET ${column}=${column}+1`).bind(row.shop_id, dateKey).run();
      await env.DB.prepare('UPDATE shop_accounts SET last_active_at=?2 WHERE shop_id=?1').bind(row.shop_id, stamp).run();
      return json({ ok: true }, 200, origin);
    }
    if (path === '/api/sponsor' && request.method === 'GET') {
      const area = slug(url.searchParams.get('area')), city = slug(url.searchParams.get('city'));
      const candidates = [{ scope: 'area', key: area }, { scope: 'city', key: city }, { scope: 'national', key: 'national' }].filter(item => item.key);
      for (const candidate of candidates) {
        const row = await env.DB.prepare('SELECT scope, scope_key, active, sponsor_text, expiry_date, payment_note, updated_at FROM sponsors WHERE scope=?1 AND scope_key=?2').bind(candidate.scope, candidate.key).first();
        const expiryValid = row && (!row.expiry_date || (validDay(row.expiry_date) && row.expiry_date >= today()));
        if (row && row.active === 1 && row.sponsor_text && expiryValid) return json({ scope: row.scope, scopeKey: row.scope_key, area: row.scope === 'area' ? row.scope_key : '', active: true, text: row.sponsor_text, sponsorText: row.sponsor_text, expiryDate: row.expiry_date || '', paymentRef: row.payment_note, updatedAt: row.updated_at }, 200, origin);
      }
      return json({ city, area, active: false, text: '', sponsorText: '', expiryDate: '', updatedAt: new Date().toISOString() }, 200, origin);
    }
    if (path === '/api/admin/login' && request.method === 'POST') return await adminLogin(request, env, origin);
    if (path === '/api/admin/dashboard' && request.method === 'GET') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const date = today();
      await env.DB.prepare("UPDATE shop_accounts SET plan = 'free' WHERE plan = 'pro' AND subscription_expiry IS NOT NULL AND subscription_expiry < ?1").bind(date).run();
      const rows = await env.DB.prepare(`SELECT s.shop_id,s.phone,s.shop_name,s.area,s.city_slug,s.area_slug,s.custom_area,s.plan,s.status,s.subscription_expiry,s.payment_note,s.created_at,s.last_active_at,
        COALESCE(m.orders_created,0) today_orders, COALESCE(m.whatsapp_clicks,0) today_whatsapp_clicks,
        COALESCE((SELECT SUM(x.orders_created) FROM shop_daily_metrics x WHERE x.shop_id=s.shop_id),0) total_orders,
        COALESCE((SELECT SUM(x.whatsapp_clicks) FROM shop_daily_metrics x WHERE x.shop_id=s.shop_id),0) total_whatsapp_clicks
        FROM shop_accounts s LEFT JOIN shop_daily_metrics m ON m.shop_id=s.shop_id AND m.date_key=?1 ORDER BY s.last_active_at DESC LIMIT 5000`).bind(date).all();
      const sponsors = await env.DB.prepare('SELECT scope, scope_key, active, sponsor_text, expiry_date, payment_note, updated_at FROM sponsors ORDER BY scope, scope_key').all();
      const shops = rows.results || [], values = await env.DB.prepare(`SELECT COALESCE(SUM(orders_created),0) today_orders,COALESCE(SUM(whatsapp_clicks),0) today_whatsapp_clicks FROM shop_daily_metrics WHERE date_key=?1`).bind(date).first();
      const total = await env.DB.prepare('SELECT COALESCE(SUM(orders_created),0) total_orders,COALESCE(SUM(whatsapp_clicks),0) total_whatsapp_clicks FROM shop_daily_metrics').first();
      const cutoff = new Date(Date.now() - 86400000).toISOString();
      return json({ kpis: { totalShops: shops.length, activeToday: shops.filter(shop => shop.last_active_at >= cutoff).length, todayOrders: values.today_orders, totalOrders: total.total_orders, todayWhatsappClicks: values.today_whatsapp_clicks, totalWhatsappClicks: values.total_whatsapp_clicks }, shops: shops.map(shop => ({ ...safeShop(shop), todayOrders: shop.today_orders, totalOrders: shop.total_orders, todayWhatsappClicks: shop.today_whatsapp_clicks, totalWhatsappClicks: shop.total_whatsapp_clicks })), sponsors: (sponsors.results || []).map(item => ({ scope: item.scope, scopeKey: item.scope_key, active: item.active === 1, sponsorText: item.sponsor_text, expiryDate: item.expiry_date, paymentNote: item.payment_note, updatedAt: item.updated_at })) }, 200, origin);
    }
    if (path === '/api/admin/shop/update' && request.method === 'POST') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const body = await bodyJson(request), id = text(body.shopId, 90);
      const current = await env.DB.prepare('SELECT * FROM shop_accounts WHERE shop_id=?1').bind(id).first();
      if (!current) return json({ error: 'Shop not found.' }, 404, origin);
      const plan = body.plan === 'pro' ? 'pro' : body.plan === 'free' ? 'free' : current.plan;
      const status = body.status === 'suspended' ? 'suspended' : body.status === 'active' ? 'active' : current.status;
      const expiry = body.subscriptionExpiry === null ? null : body.subscriptionExpiry === undefined ? current.subscription_expiry : body.subscriptionExpiry;
      if (expiry !== null && !validDay(expiry)) return json({ error: 'Invalid subscription expiry date.' }, 400, origin);
      const shopName = text(body.shopName, 60) || current.shop_name, area = slug(body.area) || current.area, note = body.paymentNote === undefined ? current.payment_note : text(body.paymentNote, 300);
      await env.DB.prepare('UPDATE shop_accounts SET plan=?2,status=?3,subscription_expiry=?4,payment_note=?5,shop_name=?6,area=?7 WHERE shop_id=?1').bind(id, plan, status, expiry, note, shopName, area).run();
      await env.DB.prepare('UPDATE shop_registry SET shop_name=?2,area=?3 WHERE shop_id=?1').bind(id, shopName, area).run();
      return json({ ok: true }, 200, origin);
    }
    if (path === '/api/admin/shop/location' && request.method === 'POST') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const body = await bodyJson(request), shopId = text(body.shop_id || body.shopId, 90), current = await env.DB.prepare('SELECT * FROM shop_accounts WHERE shop_id=?1').bind(shopId).first();
      if (!current) return json({ error: 'Shop not found.' }, 404, origin);
      let location; try { location = await resolveLocation(env, { citySlug: body.city_slug || body.citySlug, areaSlug: body.area_slug || body.areaSlug, customArea: body.custom_area || body.customArea }); } catch (error) { return json({ error: error.message }, error.status || 400, origin); }
      const now = new Date().toISOString();
      await env.DB.prepare('UPDATE shop_accounts SET area=?2,city_slug=?3,area_slug=?4,custom_area=?5 WHERE shop_id=?1').bind(shopId, location.area, location.citySlug, location.areaSlug || null, location.customArea || null).run();
      await env.DB.prepare('UPDATE shop_registry SET area=?2 WHERE shop_id=?1').bind(shopId, `${location.citySlug} ${location.area}`.trim()).run();
      return json({ ok: true, shop_id: shopId, city_slug: location.citySlug, area_slug: location.areaSlug, custom_area: location.customArea, updated_at: now }, 200, origin);
    }
    if (path === '/api/admin/shop/password-reset' && request.method === 'POST') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const body = await bodyJson(request), shopId = text(body.shopId, 90), password = typeof body.password === 'string' ? body.password : '';
      if (!shopId || password.length < 8 || password.length > 128) return json({ error: 'Choose a new password between 8 and 128 characters.' }, 400, origin);
      const current = await env.DB.prepare('SELECT shop_id FROM shop_accounts WHERE shop_id=?1').bind(shopId).first();
      if (!current) return json({ error: 'Shop not found.' }, 404, origin);
      const salt = base64url(crypto.getRandomValues(new Uint8Array(16))), passwordHash = await hashPassword(password, salt);
      await env.DB.prepare('UPDATE shop_accounts SET password_hash=?2,password_salt=?3 WHERE shop_id=?1').bind(shopId, passwordHash, salt).run();
      return json({ ok: true }, 200, origin);
    }
    if (path === '/api/admin/sponsor/save' && request.method === 'POST') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const body = await bodyJson(request), legacyScope = typeof body.scope === 'string' && !['national', 'city', 'area'].includes(body.scope), scope = legacyScope ? 'area' : ['national', 'city', 'area'].includes(body.scope) ? body.scope : '', scopeKey = scope === 'national' ? 'national' : slug(body.scopeKey || (legacyScope ? body.scope : body.area)), sponsorText = text(body.sponsorText, 70), expiryDate = text(body.expiryDate, 10), paymentNote = text(body.paymentNote, 300), active = body.active === true;
      if (!scope || !scopeKey || (expiryDate && !validDay(expiryDate)) || (active && !sponsorText)) return json({ error: 'Enter a valid scope, optional valid expiry date, and sponsor message.' }, 400, origin);
      if (scope === 'city' && !await env.DB.prepare('SELECT slug FROM cities WHERE slug=?1').bind(scopeKey).first()) return json({ error: 'City not found.' }, 404, origin);
      const now = new Date().toISOString();
      await env.DB.prepare('INSERT INTO sponsors (scope,scope_key,active,sponsor_text,expiry_date,payment_note,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(scope,scope_key) DO UPDATE SET active=excluded.active,sponsor_text=excluded.sponsor_text,expiry_date=excluded.expiry_date,payment_note=excluded.payment_note,updated_at=excluded.updated_at').bind(scope, scopeKey, active ? 1 : 0, sponsorText, expiryDate, paymentNote, now).run();
      return json({ ok: true, sponsor: { scope, scopeKey, active, sponsorText, expiryDate, paymentNote, updatedAt: now } }, 200, origin);
    }
    const scopedSponsorMatch = path.match(/^\/api\/admin\/sponsor\/(area|city|national)\/([A-Za-z0-9_-]{1,80})\/?$/);
    if (scopedSponsorMatch && request.method === 'DELETE') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const [, scope, rawKey] = scopedSponsorMatch, scopeKey = scope === 'national' ? 'national' : slug(decodeURIComponent(rawKey));
      const existing = await env.DB.prepare('SELECT scope,scope_key FROM sponsors WHERE scope=?1 AND scope_key=?2').bind(scope, scopeKey).first();
      if (!existing) return json({ error: 'Sponsor not found.' }, 404, origin);
      await env.DB.prepare('DELETE FROM sponsors WHERE scope=?1 AND scope_key=?2').bind(scope, scopeKey).run();
      return json({ ok: true, deleted: scopeKey }, 200, origin);
    }
    const sponsorMatch = path.match(/^\/api\/admin\/sponsor\/([A-Za-z0-9_-]{1,80})\/?$/);
    if (sponsorMatch && request.method === 'DELETE') {
      if (!await getAdmin(request, env)) return json({ error: 'Admin access required.' }, 401, origin);
      const rawScope = decodeURIComponent(sponsorMatch[1]);
      const scope = rawScope === 'national' ? 'national' : slug(rawScope);
      if (!scope || scope !== rawScope) return json({ error: 'Invalid sponsor scope.' }, 400, origin);
      const existing = await env.DB.prepare('SELECT scope,scope_key FROM sponsors WHERE scope=?1 AND scope_key=?2').bind(scope === 'national' ? 'national' : 'area', scope).first();
      if (!existing) return json({ error: 'Sponsor not found.' }, 404, origin);
      await env.DB.prepare('DELETE FROM sponsors WHERE scope=?1 AND scope_key=?2').bind(existing.scope, scope).run();
      return json({ ok: true, deleted: scope }, 200, origin);
    }
    const statusMatch = path.match(/^\/api\/status\/([A-Za-z0-9_-]{1,90})\/?$/);
    if (statusMatch && request.method === 'GET') {
      const row = await env.DB.prepare('SELECT payload_json FROM public_status WHERE shop_id=?1').bind(statusMatch[1]).first();
      if (!row) return json({ error: 'Tracking data not available yet.' }, 404, origin);
      try { return json(JSON.parse(row.payload_json), 200, origin); } catch { return json({ error: 'Tracking data is invalid.' }, 500, origin); }
    }
    if (statusMatch && request.method === 'PUT') {
      const shopId = statusMatch[1], writeKey = request.headers.get('X-Shop-Key') || '';
      if (!/^[a-f0-9]{64}$/.test(writeKey)) return json({ error: 'Shop authorization required.' }, 401, origin);
      const raw = await bodyJson(request);
      if (raw?.shopId !== shopId || typeof raw.shopName !== 'string' || typeof raw.area !== 'string' || typeof raw.pro !== 'boolean') return json({ error: 'Invalid public tracking data.' }, 400, origin);
      const orders = list => Array.isArray(list) ? list.slice(0, MAX_ORDERS).filter(item => item && Number.isSafeInteger(Number(item.token)) && /^\d{4}$/.test(String(item.last4 || ''))).map(item => ({ token: Math.max(1, Math.floor(Number(item.token))), last4: String(item.last4), items: (Array.isArray(item.items) ? item.items : []).slice(0, 50).map(v => ({ name: text(v?.name, 60), qty: Math.max(1, Math.floor(Number(v?.qty) || 1)) })), total: Math.max(0, Number(item.total) || 0) })) : null;
      const pending = orders(raw.pending), done = orders(raw.done);
      if (!pending || !done) return json({ error: 'Invalid public tracking data.' }, 400, origin);
      const shopName = text(raw.shopName, 60).replace(/\s+/g, ' '), area = slug(raw.area);
      if (!shopName || !area) return json({ error: 'Shop name and area are required.' }, 400, origin);
      const data = { shopId, shopName, area, pro: raw.pro, updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 40) : new Date().toISOString(), pending, done };
      const hash = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(writeKey))));
      await env.DB.prepare('INSERT OR IGNORE INTO public_status (shop_id,write_key_hash,payload_json,updated_at) VALUES (?1,?2,?3,?4)').bind(shopId, hash, JSON.stringify(data), data.updatedAt).run();
      const existing = await env.DB.prepare('SELECT write_key_hash FROM public_status WHERE shop_id=?1').bind(shopId).first();
      if (!existing || existing.write_key_hash !== hash) return json({ error: 'Shop authorization failed.' }, 403, origin);
      await env.DB.prepare('UPDATE public_status SET payload_json=?2,updated_at=?3 WHERE shop_id=?1').bind(shopId, JSON.stringify(data), data.updatedAt).run();
      return json({ ok: true, updatedAt: data.updatedAt }, 200, origin);
    }
    return json({ error: 'Not found.' }, 404, origin);
  } catch (error) {
    console.error('Dhobi Desk Worker request failed:', error?.stack || error?.message || error);
    if (error?.status) return json({ error: error.message }, error.status, origin);
    return json({ error: 'Service temporarily unavailable.' }, 500, origin);
  }
}

export default { fetch: handleRequest };
export { normalizePhone, validDay, hashPassword, equalText, cleanState };
