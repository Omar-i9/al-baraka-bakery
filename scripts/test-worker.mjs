import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const original = new Uint8Array(Array.from({ length: 64 }, (_, index) => index));
let calls = 0;
const env = {
  ASSETS: {
    async fetch(request) {
      calls += 1;
      assert.equal(new URL(request.url).pathname, '/videos/test.mp4');
      assert.equal(request.headers.has('Range'), false, 'the internal asset lookup must not inherit Range');
      return new Response(original, {
        status: 200,
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(original.length),
          'ETag': '"test-v1"',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    },
  },
};

const request = (range, extra = {}) => new Request('https://bakery.example/videos/test.mp4', {
  method: extra.method || 'GET',
  headers: { ...(range ? { Range: range } : {}), ...(extra.headers || {}) },
});

let response = await worker.fetch(request('bytes=10-19'), env);
assert.equal(response.status, 206);
assert.equal(response.headers.get('Content-Range'), 'bytes 10-19/64');
assert.equal(response.headers.get('Content-Length'), '10');
assert.equal(response.headers.get('Content-Type'), 'video/mp4');
assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [...original.slice(10, 20)]);

response = await worker.fetch(request('bytes=-8'), env);
assert.equal(response.status, 206);
assert.equal(response.headers.get('Content-Range'), 'bytes 56-63/64');
assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [...original.slice(56)]);

response = await worker.fetch(request('bytes=40-'), env);
assert.equal(response.status, 206);
assert.equal(response.headers.get('Content-Range'), 'bytes 40-63/64');

response = await worker.fetch(request('bytes=100-120'), env);
assert.equal(response.status, 416);
assert.equal(response.headers.get('Content-Range'), 'bytes */64');

response = await worker.fetch(request('bytes=0-9', { headers: { 'If-Range': '"old-version"' } }), env);
assert.equal(response.status, 200, 'a stale If-Range validator must return the full representation');
assert.equal((await response.arrayBuffer()).byteLength, 64);

response = await worker.fetch(request('bytes=0-9', { method: 'HEAD' }), env);
assert.equal(response.status, 206);
assert.equal(response.headers.get('Content-Length'), '10');
assert.equal(await response.text(), '');

response = await worker.fetch(request(null), env);
assert.equal(response.status, 200);
assert.equal((await response.arrayBuffer()).byteLength, 64);

let streamChunkCount = 0;
let streamCanceled = false;
let streamOffset = 0;
const streamingEnv = {
  ASSETS: {
    async fetch() {
      return new Response(new ReadableStream({
        pull(controller) {
          if (streamOffset >= original.length) { controller.close(); return; }
          const chunk = original.slice(streamOffset, streamOffset + 8);
          streamOffset += chunk.byteLength;
          streamChunkCount += 1;
          controller.enqueue(chunk);
        },
        cancel() { streamCanceled = true; },
      }, { highWaterMark: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(original.length) },
      });
    },
  },
};
response = await worker.fetch(request('bytes=10-19'), streamingEnv);
assert.equal(response.status, 206);
assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [...original.slice(10, 20)]);
assert.ok(streamCanceled, 'the internal static asset stream is canceled once the requested range is collected');
assert.ok(streamChunkCount < original.length / 8, 'a small range must not consume the complete video stream');

const audioAssetBytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]);
const audioAssetEnv = {
  ASSETS: {
    fetch: async req => new Response(audioAssetBytes, {
      status: 200,
      headers: { 'Content-Length': String(audioAssetBytes.length), 'Cache-Control': 'public, max-age=3600' },
    }),
  },
};
response = await worker.fetch(new Request('https://bakery.example/audio/al-baraka-jazz.m4a', { headers: { Range: 'bytes=2-5' } }), audioAssetEnv);
assert.equal(response.status, 206, 'background audio supports byte-range streaming');
assert.equal(response.headers.get('Content-Type'), 'audio/mp4', 'M4A audio receives its correct fallback media type');
assert.equal(response.headers.get('Content-Range'), 'bytes 2-5/8');
assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [2, 3, 4, 5]);

const otherAssetEnv = { ASSETS: { fetch: async req => new Response(`asset:${new URL(req.url).pathname}`) } };
response = await worker.fetch(new Request('https://bakery.example/css/site.css'), otherAssetEnv);
assert.equal(await response.text(), 'asset:/css/site.css');

console.log(`Worker range and streamed-read tests passed (${calls} video asset fetches plus static passthrough).`);

// The live catalogue and private owner API are exercised through the Worker + its SQLite control-plane contract.
const { BakeryControlPlane } = await import('../worker/control-plane.js');
class MemoryKV {
  #values = new Map();
  get(key) { return this.#values.get(key); }
  put(key, value) { this.#values.set(key, structuredClone(value)); }
  delete(key) { return this.#values.delete(key); }
  list({ prefix = '' } = {}) { return new Map([...this.#values.entries()].filter(([key]) => key.startsWith(prefix))); }
}
const control = new BakeryControlPlane({ storage: { kv: new MemoryKV() } }, {});
const controlStub = { fetch: request => control.fetch(request) };
const mediaObjects = new Map();
const adminAssetRequests = [];
const ownerEnv = {
  ADMIN_PIN: '5274',
  CATALOG_CONTROL: { getByName: () => controlStub },
  PRODUCT_MEDIA: {
    async put(key, value, metadata) { mediaObjects.set(key, { bytes: new Uint8Array(value), metadata }); },
    async get(key) {
      const stored = mediaObjects.get(key);
      if (!stored) return null;
      return {
        body: new Blob([stored.bytes]).stream(),
        httpEtag: '"media-v1"',
        writeHttpMetadata(headers) { headers.set('Content-Type', stored.metadata.httpMetadata.contentType); }
      };
    }
  },
  ASSETS: {
    async fetch(req) {
      const pathname = new URL(req.url).pathname;
      if (pathname.startsWith('/albaraka/mang/admin/tool')) adminAssetRequests.push(pathname);
      if (pathname === '/albaraka/mang/admin/tool/index.html') return Response.redirect('https://bakery.example/albaraka/mang/admin/tool/', 308);
      if (pathname.endsWith('/admin.js')) return new Response('/* admin js asset */', { headers: { 'Content-Type': 'text/javascript' } });
      if (pathname.endsWith('/admin.css')) return new Response('/* admin css asset */', { headers: { 'Content-Type': 'text/css' } });
      if (pathname === '/albaraka/mang/admin/tool/') return new Response('<!doctype html><meta name="robots" content="noindex"><h1>Owner console</h1>', { headers: { 'Content-Type': 'text/html' } });
      if (pathname === '/index.html') return new Response('<!doctype html><html><head><title>Al Baraka</title></head><body>public site</body></html>', { headers: { 'Content-Type': 'text/html' } });
      return new Response(`asset:${pathname}`);
    }
  }
};
const ownerRequest = (path, method = 'GET', body, headers = {}) => new Request(`https://bakery.example${path}`, {
  method,
  headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
  body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
});

response = await worker.fetch(ownerRequest('/api/catalog'), ownerEnv);
assert.equal(response.status, 200, 'public catalogue API is served by the Worker');
let liveCatalog = await response.json();
assert.equal(liveCatalog.products.length, 12, 'the live store is seeded with all 12 existing products');
assert.equal(liveCatalog.products.find(product => product.id === 'tortilla').price, 8, 'the original product price is kept when seeding');

response = await worker.fetch(ownerRequest('/api/admin/products'), ownerEnv);
assert.equal(response.status, 401, 'admin API cannot be used without a session');

const origin = { Origin: 'https://bakery.example' };
response = await worker.fetch(ownerRequest('/api/admin/login', 'POST', { pin: '0000' }, origin), ownerEnv);
assert.equal(response.status, 401, 'invalid PIN is rejected');
response = await worker.fetch(ownerRequest('/api/admin/login', 'POST', { pin: '5274' }, origin), ownerEnv);
assert.equal(response.status, 200, 'valid server-side PIN creates an owner session');
const ownerCookie1 = response.headers.get('Set-Cookie');
assert.match(ownerCookie1, /HttpOnly/);
assert.match(ownerCookie1, /Secure/);
assert.match(ownerCookie1, /SameSite=Strict/);
const cookie1 = ownerCookie1.split(';')[0];

response = await worker.fetch(ownerRequest('/api/admin/products', 'GET', undefined, { Cookie: cookie1 }), ownerEnv);
assert.equal(response.status, 200);
liveCatalog = await response.json();
const editedProduct = { ...liveCatalog.products[0], price: 8, description: { ar: 'وصف إداري محدث', en: 'Admin-updated description' } };
response = await worker.fetch(ownerRequest(`/api/admin/products/${editedProduct.id}`, 'PUT', { product: editedProduct }, { ...origin, Cookie: cookie1 }), ownerEnv);
assert.equal(response.status, 200, 'authenticated same-origin product edit is accepted');
assert.equal((await response.json()).catalog.products[0].description.ar, 'وصف إداري محدث');
response = await worker.fetch(ownerRequest(`/api/admin/products/${editedProduct.id}`, 'PUT', { product: editedProduct }, { Cookie: cookie1 }), ownerEnv);
assert.equal(response.status, 403, 'cross-origin mutation without a verified Origin is rejected');

response = await worker.fetch(ownerRequest('/api/admin/login', 'POST', { pin: '5274' }, origin), ownerEnv);
assert.equal(response.status, 200, 'a second owner session is allowed');
const ownerCookie2 = response.headers.get('Set-Cookie').split(';')[0];
response = await worker.fetch(ownerRequest('/api/admin/login', 'POST', { pin: '5274' }, origin), ownerEnv);
assert.equal(response.status, 409, 'a third concurrent owner session is rejected by the shared control plane');

const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x00, 0x00]);
const form = new FormData();
form.append('image', new Blob([pngBytes], { type: 'image/png' }), 'sample.png');
response = await worker.fetch(new Request('https://bakery.example/api/admin/upload', { method: 'POST', headers: { ...origin, Cookie: ownerCookie1 }, body: form }), ownerEnv);
assert.equal(response.status, 201, 'authenticated image uploads are stored in the R2 binding');
const uploaded = await response.json();
assert.match(uploaded.image.path, /^\/media\/products\/products\//);
response = await worker.fetch(ownerRequest(uploaded.image.path), ownerEnv);
assert.equal(response.status, 200, 'uploaded product images are served through the Worker media route');
assert.equal(response.headers.get('Content-Type'), 'image/png');

response = await worker.fetch(ownerRequest('/albaraka/mang/admin/tool/'), ownerEnv);
assert.equal(response.status, 200, 'hidden owner console is served at its dedicated path');
assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
response = await worker.fetch(ownerRequest('/albaraka/mang/admin/tool'), ownerEnv);
assert.equal(response.status, 200, 'owner console loads without a trailing slash');
assert.equal(response.headers.get('Location'), null, 'owner console never redirects between slash variants');
assert.deepEqual(adminAssetRequests, ['/albaraka/mang/admin/tool/', '/albaraka/mang/admin/tool/'], 'the admin shell is fetched by its canonical directory URL, never index.html');

response = await worker.fetch(ownerRequest('/products/tortilla/'), ownerEnv);
assert.equal(response.status, 200, 'shareable product routes fall back to the public site shell');

response = await worker.fetch(ownerRequest('/api/admin/logout', 'POST', {}, { ...origin, Cookie: cookie1 }), ownerEnv);
assert.equal(response.status, 200, 'logout clears an owner session');
response = await worker.fetch(ownerRequest('/api/admin/products', 'GET', undefined, { Cookie: cookie1 }), ownerEnv);
assert.equal(response.status, 401, 'logged-out session cannot edit or inspect products');
response = await worker.fetch(ownerRequest('/api/admin/logout', 'POST', {}, { ...origin, Cookie: ownerCookie2 }), ownerEnv);
assert.equal(response.status, 200);
assert.ok(ownerCookie2, 'second session has an independent opaque cookie');

console.log('Worker owner API tests passed (catalogue seed, PIN, CSRF, max-two sessions, CRUD, R2 upload, hidden route and logout).');
