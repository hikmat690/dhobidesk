const MAX_BODY_BYTES = 1_000_000;
const MAX_ORDERS_PER_STATUS = 5000;

function json(value, status, origin) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Shop-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  });
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  return new Response(JSON.stringify(value), { status, headers });
}

function allowedOrigin(value) {
  if (!value) return '';
  if (value === 'https://dhobidesk.pages.dev' || value === 'http://localhost:8000' || value === 'http://127.0.0.1:8000') return value;
  return /^https:\/\/[a-z0-9-]+\.dhobidesk\.pages\.dev$/.test(value) ? value : '';
}

function cleanText(value, max = 120) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '';
}

function normalizePayload(value, shopId) {
  if (!value || value.shopId !== shopId || typeof value !== 'object') return null;
  const shopName = cleanText(value.shopName, 60);
  const area = cleanText(value.area, 80).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!shopName || !area || typeof value.pro !== 'boolean') return null;
  const orders = list => {
    if (!Array.isArray(list)) return null;
    return list.slice(0, MAX_ORDERS_PER_STATUS).filter(order => order && Number.isSafeInteger(Number(order.token)) && Number(order.token) >= 0 && /^\d{4}$/.test(String(order.last4 || '')) && Number.isFinite(Number(order.total)) && Number(order.total) >= 0).map(order => ({
      token: Math.max(0, Math.floor(Number(order.token))),
      last4: String(order.last4),
      items: (Array.isArray(order.items) ? order.items : []).slice(0, 50).filter(item => item && typeof item.name === 'string').map(item => ({
        name: cleanText(item.name, 60),
        qty: Math.max(1, Math.min(1000, Math.floor(Number(item.qty) || 1)))
      })),
      total: Math.max(0, Number(order.total))
    }));
  };
  const pending = orders(value.pending), done = orders(value.done);
  if (!pending || !done) return null;
  return {
    shopId,
    shopName,
    area,
    pro: value.pro,
    updatedAt: typeof value.updatedAt === 'string' && Number.isFinite(Date.parse(value.updatedAt)) ? value.updatedAt.slice(0, 40) : new Date().toISOString(),
    pending,
    done
  };
}

async function hashKey(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function handleRequest(request, env) {
  const origin = allowedOrigin(request.headers.get('Origin'));
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: {
    ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Shop-Key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  } });
  const url = new URL(request.url);
  if (url.pathname === '/api/health' && request.method === 'GET') return json({ ok: true, service: 'Dhobi Desk tracking' }, 200, origin);
  const match = url.pathname.match(/^\/api\/status\/([A-Za-z0-9_-]{1,90})\/?$/);
  if (!match) return json({ error: 'Not found' }, 404, origin);
  const shopId = match[1];
  if (request.method === 'GET') {
    const row = await env.DB.prepare('SELECT payload_json FROM public_status WHERE shop_id = ?1').bind(shopId).first();
    if (!row) return json({ error: 'Tracking data not available yet' }, 404, origin);
    try { return json(JSON.parse(row.payload_json), 200, origin); } catch { return json({ error: 'Tracking data is invalid' }, 500, origin); }
  }
  if (request.method !== 'PUT') return json({ error: 'Method not allowed' }, 405, origin);
  const writeKey = request.headers.get('X-Shop-Key') || '';
  if (!/^[a-f0-9]{64}$/.test(writeKey)) return json({ error: 'Shop authorization required' }, 401, origin);
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > MAX_BODY_BYTES) return json({ error: 'Tracking update is too large' }, 413, origin);
  let raw;
  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) return json({ error: 'Tracking update is too large' }, 413, origin);
    raw = JSON.parse(body);
  } catch { return json({ error: 'Invalid JSON' }, 400, origin); }
  const payload = normalizePayload(raw, shopId);
  if (!payload) return json({ error: 'Invalid public tracking data' }, 400, origin);
  const payloadJson = JSON.stringify(payload);
  if (new TextEncoder().encode(payloadJson).byteLength > MAX_BODY_BYTES) return json({ error: 'Tracking update is too large' }, 413, origin);
  const keyHash = await hashKey(writeKey);
  await env.DB.prepare('INSERT OR IGNORE INTO public_status (shop_id, write_key_hash, payload_json, updated_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(shopId, keyHash, payloadJson, payload.updatedAt).run();
  const row = await env.DB.prepare('SELECT write_key_hash FROM public_status WHERE shop_id = ?1').bind(shopId).first();
  if (!row || row.write_key_hash !== keyHash) return json({ error: 'Shop authorization failed' }, 403, origin);
  await env.DB.prepare('UPDATE public_status SET payload_json = ?2, updated_at = ?3 WHERE shop_id = ?1')
    .bind(shopId, payloadJson, payload.updatedAt).run();
  return json({ ok: true, updatedAt: payload.updatedAt }, 200, origin);
}

export default { fetch: handleRequest };
