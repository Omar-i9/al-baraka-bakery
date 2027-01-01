import { products, categories } from '../data/products.js';
import { business } from '../data/business.js';
import { copy } from '../data/translations.js';
import { formatQuantity, lineTotal, quantityStep } from './quantities.js';

export const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
export const money = amount => `${business.currency}${Number(amount).toFixed(2)}`;

const arrowIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M12 5l7 7-7 7"/></svg>';
const bagIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l1 12H4L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></svg>';
const facebookIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M13.6 21v-8.2h2.8l.42-3.2H13.6V7.55c0-.93.26-1.56 1.6-1.56h1.72V3.13c-.3-.04-1.34-.13-2.55-.13-2.52 0-4.25 1.54-4.25 4.36V9.6H7.26v3.2h2.86V21h3.48Z"/></svg>';
const whatsappIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.3 11.8a8.3 8.3 0 0 1-12.2 7.3L4 20l1-4a8.3 8.3 0 1 1 15.3-4.2Z"/><path d="M9 8.3c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.7 1.6c.1.2.1.4 0 .6l-.5.7c-.1.1-.2.3 0 .5.5.9 1.2 1.5 2.1 1.9.2.1.4.1.5-.1l.7-.8c.2-.2.4-.2.6-.1l1.6.7c.2.1.4.2.4.4 0 .3-.2 1.2-.8 1.6-.5.4-1.2.6-1.9.4-1.2-.3-2.7-1-4.1-2.3-1.2-1.1-2-2.5-2.2-3.6-.2-.7.1-1.3.4-1.6Z"/></svg>';

const productImagePlaceholders = {
  bread: '/images/products/bread/bread-placeholder.svg',
  local: '/images/products/bread/bread-placeholder.svg',
  sweets: '/images/products/sweets/sweets-placeholder.svg',
  pastries: '/images/products/pastries/pastries-placeholder.svg'
};

const imageList = product => {
  const fallback = productImagePlaceholders[product?.category] || productImagePlaceholders.bread;
  const primary = product?.image?.path && product?.image?.remote
    ? product.image
    : { path: fallback, remote: fallback };
  return [primary, ...(Array.isArray(product?.gallery) ? product.gallery : [])]
    .filter(item => item && item.path && item.remote);
};

function localized(value, language) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(item => localized(item, language)).filter(Boolean).join(language === 'ar' ? '، ' : ', ');
  if (typeof value === 'object') return localized(value[language] ?? value.ar ?? value.en, language);
  return String(value);
}

const categoryIcons = {
  all: '<svg viewBox="0 0 24 24"><path d="M12 3.5 14 9l5.5 2-5.5 2-2 5.5-2-5.5L4.5 11 10 9l2-5.5Z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/></svg>',
  bread: '<svg viewBox="0 0 24 24"><path d="M4 10.5c0-3.5 3.5-6 8-6s8 2.5 8 6v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7Z"/><path d="M8 8.5v3M12 7.5v3M16 8.5v3"/></svg>',
  local: '<svg viewBox="0 0 24 24"><path d="M3 11.5 12 5l9 6.5V20H3v-8.5Z"/><path d="M8 20v-5h8v5M7 11h.01M12 10h.01M17 11h.01"/></svg>',
  sweets: '<svg viewBox="0 0 24 24"><path d="M5 14.5c0-4.1 3.1-7.5 7-7.5s7 3.4 7 7.5v2.2A2.3 2.3 0 0 1 16.7 19H7.3A2.3 2.3 0 0 1 5 16.7v-2.2Z"/><path d="M8.5 12.5c.8-1.8 2.1-2.7 3.5-2.7 1.8 0 3.1 1 3.8 2.7M9 19v1M15 19v1"/></svg>',
  pastries: '<svg viewBox="0 0 24 24"><path d="M4 17.5 7 8c.5-1.7 2.3-2.6 4-2l2 .8 2-.8c1.7-.6 3.5.3 4 2l3 9.5H4Z"/><path d="M7 14c2-1 3.7-1 5 0 1.3-1 3-1 5 0M9 9.5l1 1M15 9.5l-1 1"/></svg>'
};

export function renderFilters(activeCategory, language) {
  const labels = copy[language].categories;
  return categories.map(category => `
    <button type="button" class="filter-chip ${activeCategory === category.id ? 'is-active' : ''}" data-category="${escapeHTML(category.id)}" aria-pressed="${activeCategory === category.id}">
      <span class="filter-chip-mark" aria-hidden="true">${categoryIcons[category.id] || categoryIcons.all}</span>
      <span>${escapeHTML(labels[category.id] || category[language])}</span>
    </button>`).join('');
}

function productCard(product, language, favorites = []) {
  const isFavorite = favorites.includes(product.id);
  const images = imageList(product);
  const mainImage = images[0];
  const galleryCount = images.length;
  return `
    <article class="product-card" data-product-card="${escapeHTML(product.id)}">
      <button type="button" class="product-favorite-toggle ${isFavorite ? 'is-active' : ''}" data-favorite-toggle="${escapeHTML(product.id)}" aria-pressed="${isFavorite}" aria-label="${escapeHTML(isFavorite ? copy[language].removeFavorite : copy[language].addFavorite)}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.7c0 5.1-8.8 11-8.8 11S3.2 13.8 3.2 8.7A4.7 4.7 0 0 1 12 6.1a4.7 4.7 0 0 1 8.8 2.6Z"/></svg>
      </button>
      <button class="product-media" type="button" data-product-detail="${escapeHTML(product.id)}" aria-label="${escapeHTML(copy[language].details)}: ${escapeHTML(product.name[language])}">
        <img class="image-is-loading" src="${escapeHTML(mainImage.remote)}" data-fallback="${escapeHTML(mainImage.path)}" alt="${escapeHTML(product.name[language])}" loading="lazy" decoding="async" width="640" height="560" sizes="(max-width: 560px) 48vw, (max-width: 980px) 32vw, 25vw" />
        <span class="product-category-tag">${escapeHTML(copy[language].categories[product.category])}</span>
        ${product.featured ? `<span class="product-featured" aria-label="${escapeHTML(copy[language].featuredTitle)}">✦</span>` : ''}
        ${galleryCount > 1 ? `<span class="product-photo-count" aria-label="${galleryCount} ${escapeHTML(copy[language].morePhotos)}">▧ ${galleryCount}</span>` : ''}
        <span class="product-view-arrow" aria-hidden="true">${arrowIcon}</span>
      </button>
      <div class="product-info">
        <div class="product-title-row"><h3>${escapeHTML(product.name[language])}</h3><strong class="product-price">${money(product.price)}</strong></div>
        <p class="product-description">${escapeHTML(product.description[language])}</p>
        <div class="product-card-actions">
          <span class="product-unit">${escapeHTML(product.unit[language])}</span>
          <button type="button" class="product-add" data-add-product="${escapeHTML(product.id)}">${escapeHTML(copy[language].add)}</button>
        </div>
      </div>
    </article>`;
}

export function renderProducts({ activeCategory, search, language, sort = 'default', limit = Infinity, productList = products, favorites = [] }) {
  if (!productList.length) return `<div class="catalog-empty-state"><span class="catalog-empty-mark" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M7 23c0-8 7-14 17-14s17 6 17 14v12a4 4 0 0 1-4 4H11a4 4 0 0 1-4-4V23Z"/><path d="M17 19v7m7-10v8m7-5v7"/></svg></span><h3>${escapeHTML(copy[language].catalogPendingTitle)}</h3><p>${escapeHTML(copy[language].catalogPendingText)}</p></div>`;
  const term = search.trim().toLocaleLowerCase(language === 'ar' ? 'ar' : 'en');
  let visible = productList.filter(product => {
    const categoryMatch = activeCategory === 'all' || product.category === activeCategory;
    const searchable = `${product.name.ar} ${product.name.en} ${product.description.ar} ${product.description.en}`.toLocaleLowerCase();
    return categoryMatch && (!term || searchable.includes(term));
  });
  if (sort === 'price-asc') visible.sort((a, b) => a.price - b.price || a.name[language].localeCompare(b.name[language]));
  if (sort === 'price-desc') visible.sort((a, b) => b.price - a.price || a.name[language].localeCompare(b.name[language]));
  if (sort === 'name-asc') visible.sort((a, b) => a.name[language].localeCompare(b.name[language], language === 'ar' ? 'ar' : 'en'));
  if (Number.isFinite(limit)) visible = visible.slice(0, limit);
  if (!visible.length) return `<div class="empty-results"><p>${escapeHTML(copy[language].noResults)}</p><button type="button" data-clear-search>${escapeHTML(copy[language].resetFilters)}</button></div>`;
  return visible.map(product => productCard(product, language, favorites)).join('');
}

export function renderFeaturedProducts(language, productList = products, favorites = []) {
  const featured = productList.filter(product => product.featured).slice(0, 4);
  return featured.map(product => productCard(product, language, favorites)).join('');
}

export function renderSiteGallery(language, productList = products, bakeryGallery = business.gallery) {
  const bakeryPhotos = Array.isArray(bakeryGallery) ? bakeryGallery.filter(item => item?.image?.path && item?.image?.remote) : [];
  // Keep the editorial gallery distinct from the featured row by showing a varied set of other products.
  const productPhotos = productList.filter(product => !product.featured).slice(0, 5).map(product => ({
    id: product.id,
    title: product.name[language],
    image: product.image,
    productId: product.id
  }));
  const tiles = [
    ...bakeryPhotos.map(item => ({ id: item.id, title: localized({ ar: item.ar, en: item.en }, language) || item.id, image: item.image })),
    ...productPhotos
  ];
  return tiles.map((item, index) => `
    <article class="gallery-tile gallery-tile-${index + 1}">
      ${item.productId ? `<button type="button" class="gallery-tile-button" data-product-detail="${escapeHTML(item.productId)}" aria-label="${escapeHTML(copy[language].details)}: ${escapeHTML(item.title)}">` : '<div class="gallery-tile-image">'}
        <img class="image-is-loading" src="${escapeHTML(item.image.remote)}" data-fallback="${escapeHTML(item.image.path)}" alt="${escapeHTML(item.title)}" loading="lazy" decoding="async" width="800" height="900" />
        <span>${escapeHTML(item.title)}</span>
      ${item.productId ? '</button>' : '</div>'}
    </article>`).join('');
}

export function renderProductDetail(product, language, isFavorite = false) {
  const images = imageList(product);
  const mainImage = images[0];
  const gallery = images.length > 1 ? `
    <div class="product-gallery-thumbs" role="group" aria-label="${escapeHTML(copy[language].productGalleryLabel)}">
      ${images.map((item, index) => `<button type="button" class="product-gallery-thumb ${index === 0 ? 'is-active' : ''}" data-gallery-image="${index}" data-gallery-src="${escapeHTML(item.remote)}" data-gallery-fallback="${escapeHTML(item.path)}" aria-pressed="${index === 0}" aria-label="${escapeHTML(copy[language].productGalleryLabel)} ${index + 1}"><img class="image-is-loading" src="${escapeHTML(item.remote)}" data-fallback="${escapeHTML(item.path)}" alt="" loading="lazy" decoding="async" width="110" height="90" /></button>`).join('')}
    </div>` : '';
  const facts = [
    ['ingredients', copy[language].ingredientsLabel],
    ['weight', copy[language].weightLabel],
    ['allergens', copy[language].allergensLabel]
  ].map(([key, label]) => {
    const value = localized(product[key], language);
    return value ? `<div class="product-fact"><dt>${escapeHTML(label)}</dt><dd>${escapeHTML(value)}</dd></div>` : '';
  }).join('');

  return `
    <div class="product-detail-layout product-page-detail">
      <div class="product-detail-visual">
        <div class="product-detail-photo"><img class="image-is-loading" data-detail-main-image src="${escapeHTML(mainImage.remote)}" data-fallback="${escapeHTML(mainImage.path)}" alt="${escapeHTML(product.name[language])}" loading="eager" decoding="async" fetchpriority="high" width="900" height="900" /></div>
        ${gallery}
      </div>
      <div class="product-detail-copy">
        <span class="product-category-tag">${escapeHTML(copy[language].categories[product.category])}</span>
        <h1 id="product-page-heading">${escapeHTML(product.name[language])}</h1>
        <p>${escapeHTML(product.description[language])}</p>
        <div class="product-detail-price">${money(product.price)} <span class="product-detail-unit">/ ${escapeHTML(product.unit[language])}</span></div>
        ${facts ? `<dl class="product-facts">${facts}</dl>` : ''}
        <div class="product-detail-actions">
          <button class="button button-gold" type="button" data-add-product="${escapeHTML(product.id)}"><span>${escapeHTML(copy[language].add)}</span><span class="button-arrow">${bagIcon}</span></button>
          <button type="button" class="product-favorite-detail ${isFavorite ? 'is-active' : ''}" data-favorite-toggle="${escapeHTML(product.id)}" aria-pressed="${isFavorite}">${escapeHTML(isFavorite ? copy[language].removeFavorite : copy[language].addFavorite)}</button>
          <button type="button" class="product-share-button" data-share-product="${escapeHTML(product.id)}">${escapeHTML(copy[language].shareProduct)}</button>
          <button class="detail-back" type="button" data-product-back>${escapeHTML(copy[language].back)}</button>
        </div>
      </div>
    </div>`;
}

export function renderContactOptions(language) {
  const whatsappLabel = language === 'ar' ? 'مشاركة عبر WhatsApp' : 'Continue with WhatsApp';
  const whatsappDescription = language === 'ar' ? 'فتح واتساب واختيار المحادثة المناسبة' : 'Open WhatsApp and choose a conversation';
  const facebookLabel = language === 'ar' ? 'صفحة البركة على Facebook' : 'Al Baraka on Facebook';
  const facebookDescription = language === 'ar' ? 'فتح الصفحة والتواصل مع المخبز' : 'Open the page and contact the bakery';
  return `<a class="contact-option whatsapp-contact-option" href="https://wa.me/" target="_blank" rel="noopener noreferrer">
      <span class="contact-option-icon whatsapp-option-icon">${whatsappIcon}</span>
      <span><strong>${escapeHTML(whatsappLabel)}</strong><small>${escapeHTML(whatsappDescription)}</small></span>
      <span class="contact-option-arrow">${arrowIcon}</span>
    </a>
    <a class="contact-option facebook-contact-option" href="${escapeHTML(business.facebook)}" target="_blank" rel="noopener noreferrer">
      <span class="contact-option-icon facebook-option-icon">${facebookIcon}</span>
      <span><strong>${escapeHTML(facebookLabel)}</strong><small>${escapeHTML(facebookDescription)}</small></span>
      <span class="contact-option-arrow">${arrowIcon}</span>
    </a>`;
}

export function renderCartLines(cartItems, language) {
  const entries = [...cartItems.entries()];
  if (!entries.length) return `<div class="cart-empty"><span class="cart-empty-icon">${bagIcon}</span><strong>${escapeHTML(copy[language].cartEmpty)}</strong><a href="#catalog" data-close-cart>${escapeHTML(copy[language].browse)}</a></div>`;
  return entries.map(([id, quantity]) => {
    const product = products.find(item => item.id === id);
    if (!product) return '';
    return `<article class="cart-line" data-cart-line="${escapeHTML(id)}">
      <div class="cart-line-thumb"><img class="image-is-loading" src="${escapeHTML(product.image.remote)}" data-fallback="${escapeHTML(product.image.path)}" alt="" loading="lazy" decoding="async" width="120" height="120" /></div>
      <div class="cart-line-info"><strong>${escapeHTML(product.name[language])}</strong><small>${money(product.price)} · ${escapeHTML(product.unit[language])}</small></div>
      <button class="cart-line-remove" type="button" data-cart-remove="${escapeHTML(id)}" aria-label="${escapeHTML(copy[language].cartRemove)}">×</button>
      <div class="cart-line-controls" aria-label="${escapeHTML(copy[language].quantity)}">
        <button class="qty-button qty-decrease" type="button" data-cart-change="${escapeHTML(id)}" data-delta="-${quantityStep(product)}" aria-label="${escapeHTML(copy[language].cartDecrease)}">−</button>
        <span class="qty-value" aria-live="polite">${escapeHTML(formatQuantity(product, quantity, language))}</span>
        <button class="qty-button qty-increase" type="button" data-cart-change="${escapeHTML(id)}" data-delta="${quantityStep(product)}" aria-label="${escapeHTML(copy[language].cartIncrease)}">+</button>
      </div>
      <strong class="cart-line-price">${money(lineTotal(product, quantity))}</strong>
    </article>`;
  }).join('');
}
