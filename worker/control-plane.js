const CATALOG_KEY = 'catalog:v1';
const SESSIONS_KEY = 'admin:sessions:v1';
const AUTH_PREFIX = 'admin:attempts:';
const MAX_ADMIN_SESSIONS = 2;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
});
const readJson = async request => {
  try { return await request.json(); }
  catch { return null; }
};
const isLocalized = value => value && typeof value === 'object' &&
  typeof value.ar === 'string' && typeof value.en === 'string';
const isSlug = value => typeof value === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(value);
const isSafeImageReference = value => {
  if (typeof value !== 'string' || value.length < 1 || value.length > 2048 || /[\r\n\u0000-\u001f]/.test(value) || value.startsWith('//')) return false;
  if (value.startsWith('/')) return !value.split('/').includes('..') && !value.startsWith('/\\');
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
};
const validLocalizedLength = (value, max, { required = false } = {}) => isLocalized(value) &&
  value.ar.length <= max && value.en.length <= max &&
  (!required || (value.ar.trim().length > 0 && value.en.trim().length > 0));

export function validateProduct(product, expectedId, categories = []) {
  if (!product || typeof product !== 'object' || Array.isArray(product)) return 'Invalid product payload.';
  if (!isSlug(product.id) || product.id !== expectedId) return 'Invalid product identifier.';
  if (!validLocalizedLength(product.name, 120, { required: true })) return 'Both Arabic and English product names are required (maximum 120 characters).';
  if (!validLocalizedLength(product.description, 1000) || !validLocalizedLength(product.unit, 60, { required: true })) return 'Arabic and English descriptions and units are required.';
  if (!Number.isFinite(product.price) || product.price < 0 || product.price > 100000) return 'Price must be between 0 and 100000.';
  const categoryIds = new Set(categories.map(category => category.id).filter(id => id !== 'all'));
  if (!categoryIds.has(product.category)) return 'Choose a valid product category.';
  if (typeof product.featured !== 'boolean') return 'Featured must be a boolean value.';
  if (!product.image || typeof product.image !== 'object' || !isSafeImageReference(product.image.path) || !isSafeImageReference(product.image.remote)) {
    return 'A valid local or HTTPS product image is required.';
  }
  if (product.gallery != null && (!Array.isArray(product.gallery) || product.gallery.length > 8 || product.gallery.some(item =>
    !item || !isSafeImageReference(item.path) || !isSafeImageReference(item.remote)
  ))) return 'The product gallery is invalid or contains too many images.';
  for (const [key, max] of [['ingredients', 1000], ['weight', 120], ['allergens', 300]]) {
    const value = product[key];
    if (value == null) continue;
    if (typeof value === 'string') {
      if (value.length > max) return `Invalid ${key} information.`;
    } else if (!validLocalizedLength(value, max)) return `Invalid ${key} information.`;
  }
  return null;
}

/**
 * One SQLite-backed Durable Object coordinates the live catalogue, PIN throttling
 * and the two concurrent owner sessions. Its synchronous KV calls are atomic in
 * a SQLite-backed Durable Object and do not yield between the read and write.
 */
export class BakeryControlPlane {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.kv = ctx.storage.kv;
    if (!this.kv) throw new Error('BakeryControlPlane requires SQLite-backed Durable Object synchronous KV storage.');
  }

  getCatalog() {
    return this.kv.get(CATALOG_KEY) || { products: [], categories: [], version: 0, updatedAt: null };
  }

  updateCatalog(nextCatalog) {
    nextCatalog.version = (this.getCatalog().version || 0) + 1;
    nextCatalog.updatedAt = new Date().toISOString();
    this.kv.put(CATALOG_KEY, nextCatalog);
    return nextCatalog;
  }

  pruneSessions(now = Date.now()) {
    const sessions = (this.kv.get(SESSIONS_KEY) || []).filter(session =>
      session && typeof session.tokenHash === 'string' && Number.isFinite(session.expiresAt) && session.expiresAt > now
    );
    this.kv.put(SESSIONS_KEY, sessions);
    return sessions;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (path === '/seed' && method === 'POST') {
      const payload = await readJson(request);
      if (!payload || !Array.isArray(payload.products) || !Array.isArray(payload.categories)) return json({ error: 'Invalid initial catalogue.' }, 400);
      const current = this.kv.get(CATALOG_KEY);
      if (current) return json({ catalog: current, seeded: false });
      const catalog = {
        products: payload.products,
        categories: payload.categories,
        version: 1,
        updatedAt: new Date().toISOString()
      };
      this.kv.put(CATALOG_KEY, catalog);
      return json({ catalog, seeded: true });
    }

    if (path === '/catalog' && method === 'GET') return json(this.getCatalog());

    if (path === '/auth/status' && method === 'POST') {
      const { ipKey } = (await readJson(request)) || {};
      if (typeof ipKey !== 'string' || ipKey.length < 32 || ipKey.length > 128) return json({ error: 'Invalid visitor key.' }, 400);
      const record = this.kv.get(`${AUTH_PREFIX}${ipKey}`);
      if (record?.lockedUntil > Date.now()) return json({ error: 'Too many attempts.', retryAt: record.lockedUntil }, 429);
      return json({ allowed: true, remaining: Math.max(0, MAX_FAILED_ATTEMPTS - (record?.count || 0)) });
    }

    if (path === '/auth/failure' && method === 'POST') {
      const { ipKey } = (await readJson(request)) || {};
      if (typeof ipKey !== 'string' || ipKey.length < 32 || ipKey.length > 128) return json({ error: 'Invalid visitor key.' }, 400);
      const key = `${AUTH_PREFIX}${ipKey}`;
      const current = this.kv.get(key) || { count: 0, windowStartedAt: Date.now(), lockedUntil: 0 };
      const now = Date.now();
      const fresh = !current.windowStartedAt || now - current.windowStartedAt > AUTH_WINDOW_MS || (current.lockedUntil > 0 && current.lockedUntil <= now);
      const next = fresh ? { count: 1, windowStartedAt: now, lockedUntil: 0 } : { ...current, count: current.count + 1 };
      if (next.count >= MAX_FAILED_ATTEMPTS) next.lockedUntil = now + AUTH_WINDOW_MS;
      this.kv.put(key, next);
      return json({ remaining: Math.max(0, MAX_FAILED_ATTEMPTS - next.count), locked: next.lockedUntil > now, retryAt: next.lockedUntil || null });
    }

    if (path === '/auth/clear' && method === 'POST') {
      const { ipKey } = (await readJson(request)) || {};
      if (typeof ipKey !== 'string') return json({ error: 'Invalid visitor key.' }, 400);
      this.kv.delete(`${AUTH_PREFIX}${ipKey}`);
      return json({ cleared: true });
    }

    if (path === '/sessions/create' && method === 'POST') {
      const { tokenHash, expiresAt } = (await readJson(request)) || {};
      if (typeof tokenHash !== 'string' || !/^[a-f0-9]{64}$/.test(tokenHash) || !Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + SESSION_TTL_MS + 60_000) {
        return json({ error: 'Invalid session.' }, 400);
      }
      const sessions = this.pruneSessions();
      if (sessions.some(session => session.tokenHash === tokenHash)) return json({ error: 'Session already exists.' }, 409);
      if (sessions.length >= MAX_ADMIN_SESSIONS) return json({ error: 'Two owner sessions are already active.' }, 409);
      sessions.push({ tokenHash, expiresAt, createdAt: Date.now() });
      this.kv.put(SESSIONS_KEY, sessions);
      return json({ created: true, activeSessions: sessions.length }, 201);
    }

    if (path === '/sessions/validate' && method === 'POST') {
      const { tokenHash } = (await readJson(request)) || {};
      if (typeof tokenHash !== 'string') return json({ valid: false });
      const sessions = this.pruneSessions();
      const session = sessions.find(item => item.tokenHash === tokenHash);
      return json({ valid: Boolean(session), expiresAt: session?.expiresAt || null, activeSessions: sessions.length });
    }

    if (path === '/sessions/delete' && method === 'POST') {
      const { tokenHash } = (await readJson(request)) || {};
      if (typeof tokenHash !== 'string') return json({ error: 'Invalid session.' }, 400);
      const sessions = this.pruneSessions().filter(item => item.tokenHash !== tokenHash);
      this.kv.put(SESSIONS_KEY, sessions);
      return json({ deleted: true, activeSessions: sessions.length });
    }

    if (path === '/sessions/revoke-all' && method === 'POST') {
      this.kv.put(SESSIONS_KEY, []);
      return json({ revoked: true, activeSessions: 0 });
    }

    if (path === '/products' && method === 'GET') return json(this.getCatalog());
    const match = path.match(/^\/products\/([a-z0-9-]+)$/);
    if (match && ['POST', 'PUT', 'DELETE'].includes(method)) {
      const catalog = this.getCatalog();
      const id = match[1];
      const index = catalog.products.findIndex(product => product.id === id);
      if (method === 'DELETE') {
        if (index < 0) return json({ error: 'Product not found.' }, 404);
        catalog.products.splice(index, 1);
        return json({ catalog: this.updateCatalog(catalog), deleted: true });
      }
      const payload = await readJson(request);
      const product = payload?.product;
      const validationError = validateProduct(product, id, catalog.categories);
      if (validationError) return json({ error: validationError }, 400);
      if (method === 'POST' && index >= 0) return json({ error: 'Product already exists.' }, 409);
      if (method === 'PUT' && index < 0) return json({ error: 'Product not found.' }, 404);
      if (method === 'POST') catalog.products.push(product);
      else catalog.products[index] = product;
      return json({ catalog: this.updateCatalog(catalog), created: method === 'POST' }, method === 'POST' ? 201 : 200);
    }

    return json({ error: 'Not found.' }, 404);
  }
}
