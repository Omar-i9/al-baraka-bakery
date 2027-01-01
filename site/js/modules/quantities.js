/** Quantity helpers shared by the basket, message and receipt renderers.
 * Weighted products may opt in with quantityMode: 'weight', defaultGrams and stepGrams.
 * Their price is interpreted per kilogram; quantities are stored as integer grams.
 */
export function isWeightProduct(product) {
  return product?.quantityMode === 'weight';
}

export function quantityStep(product) {
  return isWeightProduct(product) ? Math.max(1, Math.round(Number(product.stepGrams) || 250)) : 1;
}

export function defaultQuantity(product) {
  return isWeightProduct(product) ? Math.max(1, Math.round(Number(product.defaultGrams) || 500)) : 1;
}

export function lineTotal(product, quantity) {
  const count = Math.max(0, Number(quantity) || 0);
  return Number(product?.price || 0) * (isWeightProduct(product) ? count / 1000 : count);
}

export function formatQuantity(product, quantity, language = 'ar') {
  const count = Math.max(0, Math.round(Number(quantity) || 0));
  if (!isWeightProduct(product)) {
    const unit = product?.unit?.[language] || product?.unit?.ar || '';
    return `${count} ${unit}`.trim();
  }

  const unit = language === 'ar' ? 'غ' : 'g';
  const kilo = language === 'ar' ? 'كغ' : 'kg';
  if (count >= 1000) {
    const kilograms = count / 1000;
    const value = Number.isInteger(kilograms) ? String(kilograms) : kilograms.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return `${value} ${kilo}`;
  }
  return `${count} ${unit}`;
}

export function formatUnitPrice(product, language = 'ar') {
  const unit = product?.unit?.[language] || product?.unit?.ar || '';
  return `${unit}`;
}
