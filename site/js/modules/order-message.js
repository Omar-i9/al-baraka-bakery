import { business } from '../data/business.js';
import { products } from '../data/products.js';
import { copy } from '../data/translations.js';
import { formatQuantity, isWeightProduct, lineTotal } from './quantities.js';

export function money(amount) {
  return `${business.currency}${Number(amount).toFixed(2)}`;
}

export function buildWhatsAppMessage({ items, notes = '', language = 'ar' }) {
  const text = copy[language] || copy.ar;
  const entries = items instanceof Map ? [...items.entries()] : Object.entries(items || {});
  const lines = entries.map(([id, quantity]) => {
    const product = products.find(item => item.id === id);
    if (!product || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1) return '';
    const count = Number(quantity);
    const unit = product.unit[language] || product.unit.ar;
    const quantityLabel = formatQuantity(product, count, language);
    const lineAmount = lineTotal(product, count);
    const itemLabel = isWeightProduct(product) ? `${product.name[language]} — ${quantityLabel}` : `${product.name[language]} × ${count}`;
    return `• ${itemLabel} — ${money(product.price)} / ${unit} = ${money(lineAmount)}`;
  }).filter(Boolean);

  if (!lines.length) return `${text.generalInquiry}\n${text.orderMessageEnd}`;

  const noteText = String(notes || '').trim();
  const noteSection = noteText ? `\n\n${text.orderNotesLabel}:\n${noteText}` : '';
  const total = entries.reduce((sum, [id, quantity]) => {
    const product = products.find(item => item.id === id);
    return sum + (product ? lineTotal(product, Number(quantity)) : 0);
  }, 0);

  return [
    text.orderMessageIntro,
    '',
    ...lines,
    '',
    `${text.cartTotal}: ${money(total)}`,
    noteSection,
    '',
    text.orderMessageEnd
  ].filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== '')).join('\n').trim();
}
