import assert from 'node:assert/strict';
import { BakeryControlPlane, validateProduct } from '../worker/control-plane.js';

class MemoryKV {
  #values = new Map();
  get(key) { return this.#values.get(key); }
  put(key, value) { this.#values.set(key, structuredClone(value)); }
  delete(key) { return this.#values.delete(key); }
  list({ prefix = '' } = {}) {
    return new Map([...this.#values.entries()].filter(([key]) => key.startsWith(prefix)));
  }
}

const validationSample = {
  id: 'test-bread', name: { ar: 'خبز', en: 'Bread' }, description: { ar: '', en: '' },
  unit: { ar: 'رغيف', en: 'Loaf' }, price: 4, category: 'bread', featured: false,
  image: { path: '/images/products/bread/bread-placeholder.svg', remote: '/images/products/bread/bread-placeholder.svg' }
};
const validationCategories = [{ id: 'bread' }];
assert.equal(validateProduct(validationSample, 'test-bread', validationCategories), null);
assert.ok(validateProduct({ ...validationSample, image: { path: '//evil.example/image.png', remote: '//evil.example/image.png' } }, 'test-bread', validationCategories), 'protocol-relative image URLs are rejected');
assert.ok(validateProduct({ ...validationSample, image: { path: 'javascript:alert(1)', remote: 'javascript:alert(1)' } }, 'test-bread', validationCategories), 'script URLs are rejected');
assert.ok(validateProduct({ ...validationSample, name: { ar: 'x'.repeat(121), en: 'Bread' } }, 'test-bread', validationCategories), 'oversized product names are rejected');
assert.ok(validateProduct({ ...validationSample, gallery: Array.from({ length: 9 }, () => validationSample.image) }, 'test-bread', validationCategories), 'galleries larger than the editor limit are rejected');

const kv = new MemoryKV();
const control = new BakeryControlPlane({ storage: { kv } }, {});
const call = async (path, method = 'GET', body) => control.fetch(new Request(`https://control.internal${path}`, {
  method,
  headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body)
}));
const initial = {
  products: [
    { id: 'tortilla', name: { ar: 'خبز تورتيلا', en: 'Tortilla Bread' }, price: 8, unit: { ar: 'عبوة', en: 'Pack' }, category: 'bread', featured: false, image: { path: '/images/products/bread.svg', remote: '/images/products/bread.svg' } },
    { id: 'barazek', name: { ar: 'برازق', en: 'Barazek' }, price: 12, unit: { ar: 'علبة', en: 'Box' }, category: 'sweets', featured: false, image: { path: '/images/products/sweets.svg', remote: '/images/products/sweets.svg' } }
  ],
  categories: [{ id: 'bread', ar: 'الخبز', en: 'Bread' }, { id: 'sweets', ar: 'الحلويات', en: 'Sweets' }]
};

let response = await call('/seed', 'POST', initial);
assert.equal(response.status, 200, 'first seed initializes catalogue storage');
response = await call('/catalog');
let catalog = await response.json();
assert.deepEqual(catalog.products.map(product => product.id), ['tortilla', 'barazek']);
assert.equal(catalog.version, 1);

response = await call('/seed', 'POST', { products: [{ id: 'tampered', price: 1 }], categories: [] });
assert.equal(response.status, 200);
catalog = await (await call('/catalog')).json();
assert.deepEqual(catalog.products.map(product => product.id), ['tortilla', 'barazek'], 'seed never overwrites an existing owner-edited catalogue');

const edited = { ...catalog.products[0], description: { ar: 'وصف محدث', en: 'Updated description' }, price: 9 };
response = await call('/products/tortilla', 'PUT', { product: edited });
assert.equal(response.status, 200);
catalog = await (await call('/catalog')).json();
assert.equal(catalog.products[0].price, 9);
assert.equal(catalog.products[0].description.ar, 'وصف محدث');
assert.equal(catalog.version, 2);

response = await call('/products/fresh-bread', 'POST', { product: {
  id: 'fresh-bread', name: { ar: 'خبز جديد', en: 'New Bread' }, description: { ar: '', en: '' },
  unit: { ar: 'رغيف', en: 'Loaf' }, price: 3, category: 'bread', featured: false, image: { path: '/images/products/bread/bread-placeholder.svg', remote: '/images/products/bread/bread-placeholder.svg' }
} });
assert.equal(response.status, 201);
catalog = await (await call('/catalog')).json();
assert.ok(catalog.products.some(product => product.id === 'fresh-bread'));

response = await call('/products/fresh-bread', 'DELETE');
assert.equal(response.status, 200);
catalog = await (await call('/catalog')).json();
assert.ok(!catalog.products.some(product => product.id === 'fresh-bread'));

response = await call('/sessions/create', 'POST', { tokenHash: '1'.repeat(64), expiresAt: Date.now() + 60_000 });
assert.equal(response.status, 201);
response = await call('/sessions/create', 'POST', { tokenHash: '2'.repeat(64), expiresAt: Date.now() + 60_000 });
assert.equal(response.status, 201);
response = await call('/sessions/create', 'POST', { tokenHash: '3'.repeat(64), expiresAt: Date.now() + 60_000 });
assert.equal(response.status, 409, 'a third concurrent admin session is rejected');
response = await call('/sessions/validate', 'POST', { tokenHash: '1'.repeat(64) });
assert.equal((await response.json()).valid, true);
response = await call('/sessions/delete', 'POST', { tokenHash: '1'.repeat(64) });
assert.equal(response.status, 200);
response = await call('/sessions/create', 'POST', { tokenHash: '3'.repeat(64), expiresAt: Date.now() + 60_000 });
assert.equal(response.status, 201, 'an available session slot can be reused');

for (let i = 0; i < 5; i++) await call('/auth/failure', 'POST', { ipKey: 'a'.repeat(64) });
response = await call('/auth/status', 'POST', { ipKey: 'a'.repeat(64) });
assert.equal(response.status, 429, 'repeated failed PIN attempts trigger a server-side cooldown');
response = await call('/auth/status', 'POST', { ipKey: 'b'.repeat(64) });
assert.equal(response.status, 200, 'the cooldown is scoped to the visitor key');

console.log('Control-plane tests passed (seed integrity, live CRUD, two-session cap and login throttling).');
