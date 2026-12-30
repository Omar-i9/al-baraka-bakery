import { products } from '../data/products.js';
import { defaultQuantity, isWeightProduct, quantityStep } from './quantities.js';

const STORAGE_KEY = 'al-baraka-order-v2';
const LEGACY_STORAGE_KEY = 'al-baraka-order-v1';

function normalizeItems(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return new Map();
  return new Map(Object.entries(value).filter(([id, quantity]) =>
    typeof id === 'string' && id.length > 0 && products.some(product => product.id === id) && Number.isSafeInteger(quantity) && quantity > 0
  ));
}

function readInitial() {
  try {
    const current = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (current && typeof current === 'object' && !Array.isArray(current) && ('items' in current || 'notes' in current)) {
      return {
        items: normalizeItems(current.items),
        notes: typeof current.notes === 'string' ? current.notes.slice(0, 1200) : ''
      };
    }

    // Migrate the previous v1 item-only basket without losing its contents.
    const legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || '{}');
    return { items: normalizeItems(legacy), notes: '' };
  } catch {
    return { items: new Map(), notes: '' };
  }
}

const initial = readInitial();
let items = initial.items;
let notes = initial.notes;

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      items: Object.fromEntries(items),
      notes
    }));
  } catch {
    // The basket remains usable for this page even when storage is unavailable.
  }
}

export const cart = {
  get items() { return new Map(items); },
  get notes() { return notes; },
  get count() {
    return [...items.entries()].reduce((sum, [id, quantity]) => {
      const product = products.find(item => item.id === id);
      return sum + (isWeightProduct(product) ? 1 : quantity);
    }, 0);
  },
  add(id, quantity) {
    const product = products.find(item => item.id === id);
    const amount = quantity == null ? defaultQuantity(product) : quantity;
    if (!id || !Number.isSafeInteger(amount) || amount < 1) return;
    items.set(id, (items.get(id) || 0) + amount);
    persist();
  },
  change(id, delta) {
    if (!id || !Number.isSafeInteger(delta) || delta === 0) return;
    const product = products.find(item => item.id === id);
    const step = isWeightProduct(product) ? quantityStep(product) : 1;
    const next = (items.get(id) || 0) + delta;
    if (next < (isWeightProduct(product) ? step : 1)) items.delete(id);
    else items.set(id, next);
    persist();
  },
  remove(id) {
    if (!id || !items.has(id)) return;
    items.delete(id);
    persist();
  },
  setNotes(value) {
    notes = String(value ?? '').slice(0, 1200);
    persist();
  },
  clear() {
    items = new Map();
    notes = '';
    persist();
  },
  hasItems() { return items.size > 0; }
};
