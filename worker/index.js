/**
 * Al Baraka bakery Worker.
 * Responsibilities: media byte ranges, live public catalogue, shareable product
 * metadata routes, hidden owner console, secure owner API and private R2 images.
 */
import { products as initialProducts, categories as initialCategories } from '../site/js/data/site-config.js';
import { BakeryControlPlane } from './control-plane.js';

const ADMIN_PATH = '/albaraka/mang/admin/tool/';
const ADMIN_COOKIE = 'baraka_admin_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const UPLOAD_LIMIT = 8 * 1024 * 1024;
const IMAGE_TYPES = new Map([
  ['image/jpeg', { ext: 'jpg', sniff: bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff }],
  ['image/png', { ext: 'png', sniff: bytes => bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 }],
  ['image/webp', { ext: 'webp', sniff: bytes => String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP' }],
  ['image/avif', { ext: 'avif', sniff: bytes => String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp' && /avif|avis/.test(String.fromCharCode(...bytes.slice(8, 16))) }]
]);

const responseJson = (payload, status = 200, extraHeaders = {}) => new Response(JSON.stringify(payload), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extraHeaders }
});
const noStore = response => {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store, max-age=0');
  headers.set('Pragma', 'no-cache');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

async function sha256(value) {
  const bytes = new TextEncoder().encode(String(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function constantTimeHexEqual(left, right) {
  const a = /^[a-f0-9]{64}$/i.test(left) ? left.toLowerCase() : '0'.repeat(64);
  const b = /^[a-f0-9]{64}$/i.test(right) ? right.toLowerCase() : '0'.repeat(64);
  let difference = 0;
  for (let index = 0; index < 64; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0 && /^[a-f0-9]{64}$/i.test(left) && /^[a-f0-9]{64}$/i.test(right);
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function parseCookies(header = '') {
  const cookies = new Map();
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 1) continue;
    cookies.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
  }
  return cookies;
}

function getSessionToken(request) {
  return parseCookies(request.headers.get('Cookie') || '').get(ADMIN_COOKIE) || '';
}

function secureCookie(token, maxAge = SESSION_TTL_MS / 1000) {
  return `${ADMIN_COOKIE}=${token}; Path=/; Max-Age=${Math.max(0, Math.floor(maxAge))}; HttpOnly; Secure; SameSite=Strict`;
}

function sameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  return Boolean(origin && origin === url.origin);
}

async function getControlStub(env) {
  if (!env.CATALOG_CONTROL?.getByName) return null;
  return env.CATALOG_CONTROL.getByName('al-baraka-live-catalog');
}

async function callControl(stub, pathname, method = 'GET', payload) {
  return stub.fetch(new Request(`https://control.internal${pathname}`, {
    method,
    headers: payload === undefined ? {} : { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload)
  }));
}

async function getCatalog(env, { seed = true } = {}) {
  const stub = await getControlStub(env);
  if (!stub) return { products: initialProducts, categories: initialCategories, version: 0, updatedAt: null };
  let response = await callControl(stub, '/catalog');
  if (!response.ok) throw new Error('The live catalogue store is unavailable.');
  let catalog = await response.json();
  if (seed && (!catalog.version || !Array.isArray(catalog.products))) {
    response = await callControl(stub, '/seed', 'POST', { products: initialProducts, categories: initialCategories });
    if (!response.ok) throw new Error('The initial catalogue could not be created.');
    response = await callControl(stub, '/catalog');
    if (!response.ok) throw new Error('The live catalogue could not be read.');
    catalog = await response.json();
  }
  return catalog;
}

async function verifyAdminSession(request, env) {
  const token = getSessionToken(request);
  if (!token || !env.CATALOG_CONTROL) return { valid: false };
  const stub = await getControlStub(env);
  if (!stub) return { valid: false };
  const tokenHash = await sha256(token);
  const response = await callControl(stub, '/sessions/validate', 'POST', { tokenHash });
  if (!response.ok) return { valid: false };
  return response.json();
}

async function requireAdmin(request, env, url, { mutation = false } = {}) {
  if (mutation && !sameOrigin(request, url)) return { response: responseJson({ error: 'Cross-origin request rejected.' }, 403) };
  const session = await verifyAdminSession(request, env);
  if (!session.valid) return { response: responseJson({ error: 'Authentication required.' }, 401) };
  return { session };
}

async function handleAdminLogin(request, env, url) {
  if (request.method !== 'POST') return responseJson({ error: 'Method not allowed.' }, 405, { Allow: 'POST' });
  if (!sameOrigin(request, url)) return responseJson({ error: 'Cross-origin request rejected.' }, 403);
  if (!/^\d{4}$/.test(env.ADMIN_PIN || '') || !env.CATALOG_CONTROL) return responseJson({ error: 'Owner access has not been configured yet.' }, 503);

  const existing = await verifyAdminSession(request, env);
  if (existing.valid) return responseJson({ authenticated: true, expiresAt: existing.expiresAt, activeSessions: existing.activeSessions });

  const payload = await request.json().catch(() => null);
  const suppliedPin = typeof payload?.pin === 'string' ? payload.pin : '';
  const remoteAddress = request.headers.get('CF-Connecting-IP') || 'unknown';
  const ipKey = await sha256(remoteAddress);
  const stub = await getControlStub(env);
  const statusResponse = await callControl(stub, '/auth/status', 'POST', { ipKey });
  if (statusResponse.status === 429) return responseJson({ error: 'تم إيقاف المحاولات مؤقتاً. حاول لاحقاً.' }, 429);
  if (!statusResponse.ok) return responseJson({ error: 'تعذر التحقق من حالة الدخول.' }, 503);

  const [providedHash, expectedHash] = await Promise.all([sha256(suppliedPin), sha256(env.ADMIN_PIN)]);
  if (!constantTimeHexEqual(providedHash, expectedHash) || !/^\d{4}$/.test(suppliedPin)) {
    const failure = await callControl(stub, '/auth/failure', 'POST', { ipKey });
    const details = await failure.json().catch(() => ({}));
    return responseJson({ error: details.locked ? 'محاولات كثيرة. تم إيقاف الدخول لمدة 15 دقيقة.' : 'رمز الدخول غير صحيح.', locked: Boolean(details.locked) }, 401);
  }

  await callControl(stub, '/auth/clear', 'POST', { ipKey });
  const token = randomToken();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const created = await callControl(stub, '/sessions/create', 'POST', { tokenHash: await sha256(token), expiresAt });
  if (created.status === 409) return responseJson({ error: 'هناك جلستان إداريتان نشطتان بالفعل. أغلق إحدى الجلستين أولاً.' }, 409);
  if (!created.ok) return responseJson({ error: 'تعذر إنشاء جلسة الإدارة.' }, 503);
  const details = await created.json();
  return responseJson({ authenticated: true, expiresAt, activeSessions: details.activeSessions }, 200, { 'Set-Cookie': secureCookie(token) });
}

async function handleAdminLogout(request, env, url) {
  if (request.method !== 'POST') return responseJson({ error: 'Method not allowed.' }, 405, { Allow: 'POST' });
  if (!sameOrigin(request, url)) return responseJson({ error: 'Cross-origin request rejected.' }, 403);
  const token = getSessionToken(request);
  const stub = await getControlStub(env);
  if (stub && token) await callControl(stub, '/sessions/delete', 'POST', { tokenHash: await sha256(token) });
  return responseJson({ loggedOut: true }, 200, { 'Set-Cookie': secureCookie('', 0) });
}

async function handleAdminAPI(request, env, url) {
  const pathname = url.pathname;
  if (pathname === '/api/admin/login') return handleAdminLogin(request, env, url);
  if (pathname === '/api/admin/logout') return handleAdminLogout(request, env, url);
  if (pathname === '/api/admin/session' && request.method === 'GET') {
    const session = await verifyAdminSession(request, env);
    return responseJson({ authenticated: Boolean(session.valid), expiresAt: session.expiresAt || null, activeSessions: session.activeSessions || 0 });
  }

  const authorization = await requireAdmin(request, env, url, { mutation: request.method !== 'GET' });
  if (authorization.response) return authorization.response;
  const stub = await getControlStub(env);
  if (!stub) return responseJson({ error: 'Owner storage is not configured.' }, 503);

  if (pathname === '/api/admin/products' && request.method === 'GET') {
    const catalog = await getCatalog(env);
    return responseJson(catalog);
  }

  if (pathname === '/api/admin/products' && request.method === 'POST') {
    const payload = await request.json().catch(() => null);
    const id = payload?.product?.id;
    if (!id) return responseJson({ error: 'Product identifier is required.' }, 400);
    const result = await callControl(stub, `/products/${encodeURIComponent(id)}`, 'POST', { product: payload.product });
    return new Response(result.body, { status: result.status, headers: result.headers });
  }

  const productMatch = pathname.match(/^\/api\/admin\/products\/([a-z0-9-]+)$/);
  if (productMatch && request.method === 'PUT') {
    const payload = await request.json().catch(() => null);
    const result = await callControl(stub, `/products/${productMatch[1]}`, 'PUT', { product: payload?.product });
    return new Response(result.body, { status: result.status, headers: result.headers });
  }
  if (productMatch && request.method === 'DELETE') {
    const result = await callControl(stub, `/products/${productMatch[1]}`, 'DELETE');
    return new Response(result.body, { status: result.status, headers: result.headers });
  }

  if (pathname === '/api/admin/upload' && request.method === 'POST') {
    if (!env.PRODUCT_MEDIA?.put) return responseJson({ error: 'Product image storage is not configured.' }, 503);
    const declaredLength = Number(request.headers.get('Content-Length') || 0);
    if (declaredLength > UPLOAD_LIMIT + 64 * 1024) return responseJson({ error: 'الصورة أكبر من الحد المسموح (8MB).' }, 413);
    const form = await request.formData().catch(() => null);
    const file = form?.get('image');
    if (!file || typeof file.arrayBuffer !== 'function') return responseJson({ error: 'Choose an image file first.' }, 400);
    if (file.size < 1 || file.size > UPLOAD_LIMIT) return responseJson({ error: 'الصورة أكبر من الحد المسموح (8MB).' }, 413);
    const type = IMAGE_TYPES.get(file.type);
    if (!type) return responseJson({ error: 'Accepted formats: JPEG, PNG, WebP or AVIF.' }, 415);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!type.sniff(bytes)) return responseJson({ error: 'امتداد الصورة لا يطابق محتواها الفعلي.' }, 415);
    const key = `products/${crypto.randomUUID()}.${type.ext}`;
    await env.PRODUCT_MEDIA.put(key, bytes, {
      httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' },
      customMetadata: { uploadedAt: new Date().toISOString(), purpose: 'al-baraka-product' }
    });
    const imagePath = `/media/products/${key}`;
    return responseJson({ image: { path: imagePath, remote: imagePath }, key }, 201);
  }

  if (pathname === '/api/admin/sessions/revoke-all' && request.method === 'POST') {
    const response = await callControl(stub, '/sessions/revoke-all', 'POST', {});
    return new Response(response.body, { status: response.status, headers: response.headers });
  }

  return responseJson({ error: 'Not found.' }, 404);
}

async function serveProductMedia(request, env, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  if (!env.PRODUCT_MEDIA?.get) return new Response('Product media storage is not configured.', { status: 503 });
  const key = url.pathname.slice('/media/products/'.length);
  if (!/^products\/[a-f0-9-]{20,}\.(?:jpg|png|webp|avif)$/.test(key)) return new Response('Not found.', { status: 404 });
  const object = await env.PRODUCT_MEDIA.get(key);
  if (!object) return new Response('Not found.', { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
  return new Response(request.method === 'HEAD' ? null : object.body, { headers });
}

function xmlEscape(value) {
  return String(value ?? '').replace(/[<>&"']/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[char]));
}

async function serveSitemap(request, env, url) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const origin = (env.PUBLIC_SITE_URL || url.origin).replace(/\/+$/, '');
  const catalog = await getCatalog(env);
  const urls = [`${origin}/`, ...catalog.products.map(product => `${origin}/products/${encodeURIComponent(product.id)}/`)];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(location => `<url><loc>${xmlEscape(location)}</loc></url>`).join('')}</urlset>`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300, stale-while-revalidate=900' } });
}

async function serveProductPage(request, env, url, id) {
  const catalog = await getCatalog(env);
  const product = catalog.products.find(item => item.id === id);
  if (!product) return new Response('Product not found.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  const assetUrl = new URL('/index.html', url.origin);
  const assetRequest = new Request(assetUrl, { method: 'GET', headers: request.headers });
  const response = await env.ASSETS.fetch(assetRequest);
  if (!response.ok || typeof HTMLRewriter === 'undefined') return response;
  const productName = product.name?.en || product.name?.ar || 'Al Baraka';
  const description = product.description?.en || product.description?.ar || 'Product from Al Baraka Bakery in Hebron.';
  const title = `${productName} | Al Baraka Bakery`;
  const imageUrl = product.image?.remote?.startsWith('https://') ? product.image.remote : `${url.origin}${product.image?.remote || '/images/hero/video-poster-clean.webp'}`;
  const canonical = `${url.origin}/products/${encodeURIComponent(id)}/`;
  return new HTMLRewriter()
    .on('title', { element(element) { element.setInnerContent(title); } })
    .on('meta[name="description"]', { element(element) { element.setAttribute('content', description); } })
    .on('meta[property="og:title"]', { element(element) { element.setAttribute('content', title); } })
    .on('meta[property="og:description"]', { element(element) { element.setAttribute('content', description); } })
    .on('meta[property="og:image"]', { element(element) { element.setAttribute('content', imageUrl); } })
    .on('meta[property="og:url"]', { element(element) { element.setAttribute('content', canonical); } })
    .on('meta[name="twitter:title"]', { element(element) { element.setAttribute('content', title); } })
    .on('meta[name="twitter:description"]', { element(element) { element.setAttribute('content', description); } })
    .on('meta[name="twitter:image"]', { element(element) { element.setAttribute('content', imageUrl); } })
    .on('link[rel="canonical"]', { element(element) { element.setAttribute('href', canonical); } })
    .transform(response);
}

async function serveAdminConsole(request, env, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const relative = url.pathname === ADMIN_PATH.slice(0, -1) ? '' : url.pathname.slice(ADMIN_PATH.length);
  const allowed = new Set(['', 'index.html', 'admin.js', 'admin.css']);
  if (!allowed.has(relative)) return new Response('Not found.', { status: 404 });
  // Static Assets auto-trailing-slash canonicalizes folder index HTML. Fetch the
  // directory URL itself so the asset binding serves index.html without redirecting
  // back to this Worker route (which would create a redirect loop).
  const path = !relative || relative === 'index.html' ? ADMIN_PATH : `${ADMIN_PATH}${relative}`;
  const response = await env.ASSETS.fetch(new Request(new URL(path, url.origin), request));
  if (!response.ok) return noStore(response);
  const secured = noStore(response);
  const headers = new Headers(secured.headers);
  if (relative === '' || relative === 'index.html') {
    headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    headers.set('X-Frame-Options', 'DENY');
    headers.set('Referrer-Policy', 'no-referrer');
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  return new Response(secured.body, { status: secured.status, statusText: secured.statusText, headers });
}

function parseSingleByteRange(value, totalSize) {
  if (!value || !value.startsWith('bytes=')) return { unsupported: true };
  const spec = value.slice(6).trim();
  if (spec.includes(',')) return { multipart: true };
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return { invalid: true };
  let start;
  let end;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return { invalid: true };
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : totalSize - 1;
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= totalSize) return { invalid: true };
  return { start, end: Math.min(end, totalSize - 1) };
}

function assetRequestWithoutRange(request) {
  const headers = new Headers(request.headers);
  headers.delete('Range');
  headers.delete('If-Range');
  return new Request(request.url, { method: 'GET', headers, redirect: request.redirect });
}

async function readStreamRange(response, start, end) {
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks = [];
  const expectedLength = end - start + 1;
  let streamOffset = 0;
  let collectedLength = 0;
  try {
    while (collectedLength < expectedLength) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      const chunkStart = streamOffset;
      const chunkEnd = chunkStart + chunk.byteLength;
      if (chunkEnd > start && chunkStart <= end) {
        const sliceStart = Math.max(0, start - chunkStart);
        const sliceEnd = Math.min(chunk.byteLength, end + 1 - chunkStart);
        const selected = chunk.subarray(sliceStart, sliceEnd);
        if (selected.byteLength) { chunks.push(selected); collectedLength += selected.byteLength; }
      }
      streamOffset = chunkEnd;
      if (streamOffset > end) { await reader.cancel('Requested byte range collected'); break; }
    }
  } catch (error) {
    try { await reader.cancel(error); } catch { /* Best-effort cancellation. */ }
    throw error;
  } finally { reader.releaseLock(); }
  if (collectedLength !== expectedLength) throw new Error(`Static asset stream ended before requested range (${collectedLength}/${expectedLength} bytes).`);
  const result = new Uint8Array(expectedLength);
  let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
  return result;
}

async function returnFullRepresentation(response, method = 'GET') {
  if (method !== 'HEAD') return response;
  try { await response.body?.cancel(); } catch { /* Best-effort cancellation. */ }
  return new Response(null, { status: response.status, headers: new Headers(response.headers) });
}

async function serveMediaRange(request, env, url) {
  const isVideo = url.pathname.startsWith('/videos/');
  const isAudio = url.pathname.startsWith('/audio/');
  const rangeHeader = request.headers.get('Range');
  if (!rangeHeader || (request.method !== 'GET' && request.method !== 'HEAD')) return env.ASSETS.fetch(request);
  const fullResponse = await env.ASSETS.fetch(assetRequestWithoutRange(request));
  if (!fullResponse.ok) return returnFullRepresentation(fullResponse, request.method);
  const ifRange = request.headers.get('If-Range');
  if (ifRange) {
    const etag = fullResponse.headers.get('ETag');
    const lastModified = fullResponse.headers.get('Last-Modified');
    if (ifRange !== etag && ifRange !== lastModified) return returnFullRepresentation(fullResponse, request.method);
  }
  const lengthHeader = fullResponse.headers.get('Content-Length');
  let totalSize = lengthHeader === null ? NaN : Number(lengthHeader);
  let fallbackBytes = null;
  if (!Number.isSafeInteger(totalSize) || totalSize < 0) { fallbackBytes = new Uint8Array(await fullResponse.arrayBuffer()); totalSize = fallbackBytes.byteLength; }
  const range = parseSingleByteRange(rangeHeader, totalSize);
  if (range?.multipart || range?.unsupported) {
    if (fallbackBytes) return new Response(fallbackBytes, { status: 200, headers: new Headers(fullResponse.headers) });
    return returnFullRepresentation(fullResponse, request.method);
  }
  if (!range || range.invalid) {
    try { await fullResponse.body?.cancel(); } catch { /* Best-effort cancellation. */ }
    return new Response(null, { status: 416, headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes */${totalSize}`, 'Cache-Control': fullResponse.headers.get('Cache-Control') || 'public, max-age=3600' } });
  }
  const { start, end } = range;
  const headers = new Headers(fullResponse.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Range', `bytes ${start}-${end}/${totalSize}`);
  headers.set('Content-Length', String(end - start + 1));
  headers.set('Content-Type', fullResponse.headers.get('Content-Type') || (isAudio ? 'audio/mp4' : 'video/mp4'));
  if (request.method === 'HEAD') {
    try { await fullResponse.body?.cancel(); } catch { /* Best-effort cancellation. */ }
    return new Response(null, { status: 206, headers });
  }
  try {
    const bytes = fallbackBytes ? fallbackBytes.slice(start, end + 1) : await readStreamRange(fullResponse, start, end);
    return new Response(bytes, { status: 206, headers });
  } catch {
    return new Response('Unable to read the requested media byte range.', { status: 502, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

export { BakeryControlPlane };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname === '/api/catalog' && request.method === 'GET') {
      try { return responseJson(await getCatalog(env)); }
      catch (error) { console.error('Catalogue read failed', error); return responseJson({ error: 'Catalogue is temporarily unavailable.' }, 503); }
    }

    if (pathname.startsWith('/api/admin/')) {
      try { return await handleAdminAPI(request, env, url); }
      catch (error) { console.error('Owner API failed', error); return responseJson({ error: 'Owner service is temporarily unavailable.' }, 500); }
    }

    if (pathname.startsWith('/media/products/')) return serveProductMedia(request, env, url);

    if (pathname === '/sitemap.xml') {
      try { return serveSitemap(request, env, url); }
      catch (error) { console.error('Sitemap generation failed', error); return new Response('Sitemap temporarily unavailable.', { status: 503 }); }
    }

    // Serve both route forms directly. Avoid redirect-based canonicalization for this private console.
    if (pathname === ADMIN_PATH.slice(0, -1) || pathname.startsWith(ADMIN_PATH)) return serveAdminConsole(request, env, url);

    const productRoute = pathname.match(/^\/products\/([a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)\/?$/);
    if (productRoute) {
      try { return await serveProductPage(request, env, url, productRoute[1]); }
      catch (error) { console.error('Product page failed', error); return new Response('Product page temporarily unavailable.', { status: 503 }); }
    }

    if (pathname.startsWith('/videos/') || pathname.startsWith('/audio/')) return serveMediaRange(request, env, url);
    return env.ASSETS.fetch(request);
  }
};
