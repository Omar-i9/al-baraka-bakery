import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { business } from '../site/js/data/business.js';
import { products, categories } from '../site/js/data/products.js';
import { copy } from '../site/js/data/translations.js';
import { renderCartLines, renderProductDetail, renderProducts, renderSiteGallery } from '../site/js/modules/render.js';
import { buildWhatsAppMessage } from '../site/js/modules/order-message.js';
import { formatQuantity, lineTotal } from '../site/js/modules/quantities.js';

assert.equal(products.length, 12, 'all 12 current products remain available');
assert.deepEqual(products.map(product => product.id), [
  'tortilla', 'whole-wheat', 'white-bread', 'pita', 'taboon', 'kaak',
  'barazek', 'maamoul', 'ghraybeh', 'croissant', 'sesame-rusks', 'assorted-sweets'
]);
assert.deepEqual(products.map(product => [product.id, product.name.ar, product.unit.ar, product.price]), [
  ['tortilla', 'خبز تورتيلا', 'عبوة', 8], ['whole-wheat', 'خبز قمح', 'رغيف', 5], ['white-bread', 'خبز أبيض', 'رغيف', 4],
  ['pita', 'خبز عربي', 'ربطة', 3], ['taboon', 'خبز طابون', 'قطعة', 4], ['kaak', 'كعك محلي', 'قطعة', 3],
  ['barazek', 'برازق', 'علبة', 12], ['maamoul', 'معمول', 'علبة', 15], ['ghraybeh', 'غريبة', 'علبة', 10],
  ['croissant', 'كرواسون', 'قطعة', 5], ['sesame-rusks', 'قرشلة بالسمسم', 'كيس', 8], ['assorted-sweets', 'حلويات مشكلة', 'علبة', 18]
], 'product names, units and prices are preserved exactly');

const storage = new Map();
globalThis.localStorage = {
  getItem(key) { return storage.get(key) ?? null; },
  setItem(key, value) { storage.set(key, String(value)); },
  removeItem(key) { storage.delete(key); }
};
const { cart } = await import('../site/js/modules/cart.js');
cart.clear();
cart.add('tortilla');
cart.add('tortilla', 2);
assert.equal(cart.items.get('tortilla'), 3);
cart.change('tortilla', -1);
assert.equal(cart.items.get('tortilla'), 2);
cart.setNotes('يرجى الاتصال قبل التجهيز');
assert.equal(cart.notes, 'يرجى الاتصال قبل التجهيز');
assert.equal(JSON.parse(storage.get('al-baraka-order-v2')).items.tortilla, 2);
assert.equal(JSON.parse(storage.get('al-baraka-order-v2')).notes, 'يرجى الاتصال قبل التجهيز');
cart.remove('tortilla');
assert.equal(cart.hasItems(), false, 'the remove action deletes the entire line item');
const renderedCart = renderCartLines(new Map([['barazek', 2]]), 'ar');
assert.ok(renderedCart.includes('data-cart-remove="barazek"'));
assert.ok(renderedCart.includes('data-cart-change="barazek" data-delta="1"'));
assert.ok(renderedCart.includes('data-cart-change="barazek" data-delta="-1"'));

// Backward-compatible migration of the v1 item-only basket.
storage.delete('al-baraka-order-v2');
storage.set('al-baraka-order-v1', JSON.stringify({ barazek: 2, croissant: 1, invalid: -4 }));
const migrated = await import('../site/js/modules/cart.js?migration-test');
assert.equal(migrated.cart.items.get('barazek'), 2);
assert.equal(migrated.cart.items.get('croissant'), 1);
assert.equal(migrated.cart.items.has('invalid'), false);

const message = buildWhatsAppMessage({ items: new Map([['barazek', 2], ['croissant', 1]]), notes: 'اتصال قبل التجهيز', language: 'ar' });
assert.ok(!message.includes('معاينة') && !message.includes('غير معتمدة'));
assert.ok(message.includes('برازق × 2'));
assert.ok(message.includes('كرواسون × 1'));
assert.ok(message.includes('₪12.00 / علبة = ₪24.00'));
assert.ok(message.includes('₪5.00 / قطعة = ₪5.00'));
assert.ok(message.includes('₪29.00'));
assert.ok(message.includes('المجموع'));
assert.ok(!message.includes('تقديري') && !message.includes('تقريبي')); 
assert.ok(message.includes('اتصال قبل التجهيز'));
assert.ok(!message.includes('تأكيد المخبز')); 
const englishMessage = buildWhatsAppMessage({ items: { tortilla: 1 }, notes: 'Call first', language: 'en' });
assert.ok(englishMessage.includes('Tortilla Bread'));
assert.ok(englishMessage.includes('List notes'));

const weightedFixture = {
  id: 'weighted-fixture', category: 'sweets',
  name: { ar: 'منتج بالوزن', en: 'Weighted product' },
  description: { ar: 'اختبار', en: 'Test' },
  unit: { ar: 'كغ', en: 'kg' }, price: 20,
  quantityMode: 'weight', defaultGrams: 500, stepGrams: 250,
  image: { path: '/images/products/sweets/sweets-placeholder.svg', remote: '/images/products/sweets/sweets-placeholder.svg' }
};
products.push(weightedFixture);
cart.clear();
cart.add(weightedFixture.id);
assert.equal(cart.items.get(weightedFixture.id), 500, 'weighted products default to half a kilogram');
assert.equal(cart.count, 1, 'weighted quantity does not inflate the basket badge');
cart.change(weightedFixture.id, 250);
assert.equal(cart.items.get(weightedFixture.id), 750);
assert.equal(formatQuantity(weightedFixture, 750, 'ar'), '750 غ');
assert.equal(formatQuantity(weightedFixture, 1000, 'en'), '1 kg');
assert.equal(lineTotal(weightedFixture, 750), 15);
assert.ok(renderCartLines(cart.items, 'ar').includes('750 غ'));
assert.ok(buildWhatsAppMessage({ items: cart.items, language: 'ar' }).includes('750 غ'));
cart.clear();
products.pop();

assert.equal(copy.ar.sendOrder, 'تجهيز القائمة');
assert.equal(copy.en.sendOrder, 'Prepare list');
assert.equal(copy.ar.hoursTitle, 'يعمل المخبز على مدار الساعة');
assert.equal(copy.ar.hoursNote, 'متوفر على مدار اليوم');
assert.equal(copy.ar.hoursValue, '24/7');
assert.equal(copy.ar.branchTitle, 'لدينا فرع واحد');
assert.equal(copy.ar.branchValue, 'أبو كتيلة · الخليل');
assert.ok(!Object.hasOwn(copy.ar, 'orderFlowTitle'), 'the redundant order guide section is removed');
assert.ok(!Object.hasOwn(copy.ar, 'orderOutputHelper'), 'the redundant checkout disclaimer is removed');
const receiptSource = await readFile(new URL('../site/js/modules/receipt.js', import.meta.url), 'utf8');
assert.ok(receiptSource.includes('business.tagline'), 'thermal receipt uses the centralized corrected Arabic tagline');
assert.ok(receiptSource.includes("serial('LIST'"), 'the visible list identifier no longer uses an order identifier');

assert.equal(business.name, 'البركة');
assert.equal(business.tagline, 'الخبز ع أصوله');
assert.equal(business.city, 'الخليل');
assert.equal(business.area, 'أبو كتيلة');
assert.ok(!Object.hasOwn(business, 'phones'), 'the site does not store or expose a phone number');
assert.deepEqual(business.gallery, [], 'real bakery and oven photos will be added by the owner');
assert.equal(business.location.zoom, 15, 'map is intentionally left unchanged until owner verifies the entrance');
assert.match(business.mapEmbed, /z=15/);
assert.match(business.mapEmbed, /maps\.google\.com\/maps\?q=31\.553712956102235%2C35\.083963690248396/);
assert.match(business.mapLink, /destination=31\.553712956102235%2C35\.083963690248396/);
assert.match(business.mapLink, /\/dir\//, 'map action opens directions');
assert.equal(business.developer.url, 'https://omar-i9.github.io/omar-i9/');
assert.equal(business.developer.role, 'مبرمج ومطور مواقع ويب وبرامج وتطبيقات متقدمة');

assert.equal(products.length, 12, 'the full catalogue remains loaded after temporary test fixtures are removed');
assert.equal(new Set(products.map(product => product.id)).size, products.length, 'product IDs must be unique');
assert.ok(products.every(product => Number.isFinite(product.price) && product.price >= 0));
assert.ok(products.every(product => product.image.path.startsWith('/images/')));
assert.ok(categories.some(category => category.id === 'sweets'));
assert.ok(products.some(product => product.id === 'barazek'));
assert.ok(!renderProductDetail(products[0], 'ar').includes('للمعاينة فقط'));
assert.ok(!renderProductDetail(products[0], 'en').includes('PREVIEW ONLY'));
assert.ok(!renderProducts({ activeCategory: 'all', search: '', language: 'ar' }).includes('product-preview-label'));
const ascending = [...renderProducts({ activeCategory: 'all', search: '', language: 'ar', sort: 'price-asc', productList: products }).matchAll(/data-product-card="([^"]+)"/g)].map(match => match[1]);
assert.equal(products.find(product => product.id === ascending[0]).price, Math.min(...products.map(product => product.price)));
const descending = [...renderProducts({ activeCategory: 'all', search: '', language: 'ar', sort: 'price-desc', productList: products }).matchAll(/data-product-card="([^"]+)"/g)].map(match => match[1]);
assert.equal(products.find(product => product.id === descending[0]).price, Math.max(...products.map(product => product.price)));
assert.ok(renderProducts({ activeCategory: 'all', search: '', language: 'ar', productList: [] }).includes('catalog-empty-state'));
assert.equal(renderSiteGallery('ar', products).match(/class="gallery-tile /g).length, 5, 'the gallery uses five products outside the featured selection');
business.gallery = [{ id: 'oven', ar: 'الفرن', en: 'The oven', image: { path: '/images/editorial/editorial-placeholder.svg', remote: '/images/editorial/editorial-placeholder.svg' } }];
const bakeryGalleryHTML = renderSiteGallery('ar', products);
assert.equal((bakeryGalleryHTML.match(/class="gallery-tile /g) || []).length, 6, 'bakery photos are added to the editorial gallery when supplied');
assert.ok(bakeryGalleryHTML.includes('الفرن'));
business.gallery = [];
const detailFixture = { ...products[0], gallery: [{ path: '/images/products/bread/bread-placeholder.svg', remote: 'https://example.com/second.webp' }] };
assert.equal((renderProductDetail(detailFixture, 'ar').match(/data-gallery-image=/g) || []).length, 2, 'detail view supports optional multi-image gallery');

for (const language of ['ar', 'en']) {
  for (const key of [
    'mapDirections', 'back', 'cartTotal', 'add', 'cartRemove', 'cartIncrease', 'cartDecrease', 'cartButtonLabel', 'cartHelper',
    'featuredTitle', 'galleryTitle', 'faqTitle', 'faqLocationQ', 'faqHoursQ', 'faqOrderQ', 'faqOutputQ', 'faqDeliveryQ', 'faqHoursA', 'faqOrderA', 'faqOutputA', 'faqDeliveryA', 'cartNotesLabel', 'cartNotesToggle', 'cartNotesPlaceholder',
    'sortLabel', 'sortDefault', 'sortPriceAsc', 'sortPriceDesc', 'resetFilters', 'ingredientsLabel', 'weightLabel', 'allergensLabel',
    'orderNotesLabel', 'generalInquiry', 'orderOutputTitle', 'receiptImage', 'copyOrderText', 'shareWhatsApp', 'receiptImageId', 'receiptPage', 'receiptPrinting', 'receiptPrintingDescription', 'receiptReady', 'receiptReadyDescription', 'receiptReplay', 'receiptPrevious', 'receiptNext', 'receiptFooterText'
  ]) assert.ok(copy[language][key], `${language}.${key} translation exists`);
}

const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
const story = await readFile(new URL('../site/js/modules/story.js', import.meta.url), 'utf8');
const ambience = await readFile(new URL('../site/js/modules/ambience.js', import.meta.url), 'utf8');
const translationsSource = await readFile(new URL('../site/js/data/translations.js', import.meta.url), 'utf8');
const main = await readFile(new URL('../site/js/main.js', import.meta.url), 'utf8');
const render = await readFile(new URL('../site/js/modules/render.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../site/css/site.css', import.meta.url), 'utf8');
const tokensCss = await readFile(new URL('../site/css/tokens.css', import.meta.url), 'utf8');
const receiptModule = await readFile(new URL('../site/js/modules/receipt.js', import.meta.url), 'utf8');
const languageModule = await readFile(new URL('../site/js/modules/language.js', import.meta.url), 'utf8');
const navigationModule = await readFile(new URL('../site/js/modules/navigation.js', import.meta.url), 'utf8');
const cartModule = await readFile(new URL('../site/js/modules/cart.js', import.meta.url), 'utf8');
const robots = await readFile(new URL('../site/robots.txt', import.meta.url), 'utf8');
const introVideo = await readFile(new URL('../site/videos/al-baraka-intro.mp4', import.meta.url));
const introVideoMobile = await readFile(new URL('../site/videos/al-baraka-intro-mobile.mp4', import.meta.url));
const originalPoster = await readFile(new URL('../site/images/hero/video-poster.webp', import.meta.url));
const croppedPoster = await readFile(new URL('../site/images/hero/video-poster-clean.webp', import.meta.url));
const ambienceAudio = await readFile(new URL('../site/audio/al-baraka-jazz.m4a', import.meta.url));
const wranglerConfig = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
assert.ok(ambienceAudio.length > 1_000_000, 'the user-supplied background music asset is included');
assert.ok(wranglerConfig.includes('"/audio/*"'), 'audio is routed through the Worker for byte-range streaming');
assert.equal(introVideo.toString('ascii', 4, 8), 'ftyp', 'intro video is a valid MP4 container');
assert.ok(introVideo.includes(Buffer.from('moov')), 'MP4 metadata atom is present for browser decoding');
assert.equal(introVideoMobile.toString('ascii', 4, 8), 'ftyp', 'mobile MP4 is valid');
assert.ok(introVideoMobile.length < introVideo.length, 'mobile video is encoded smaller for reduced mobile transfer and decode cost');
assert.ok(originalPoster.length > 1000 && croppedPoster.length > 1000, 'the untouched original poster and cropped presentation poster are both retained');

for (const selector of ['id="product-page"', 'id="cart-fab"', 'id="branch-map"', 'class="map-marker-label"', 'id="developer-link"', 'class="developer-signature"', 'id="featured-product-grid"', 'id="site-gallery-grid"', 'id="cart-order-notes"', 'id="product-sort"', 'id="faq"']) {
  assert.ok(html.includes(selector), `HTML contains ${selector}`);
}
const desktopNav = html.match(/<nav class=\"desktop-nav\"[\s\S]*?<\/nav>/)?.[0] || '';
const mobileNav = html.match(/<nav class=\"mobile-nav\"[\s\S]*?<\/nav>/)?.[0] || '';
for (const nav of [desktopNav, mobileNav]) {
  const order = ['navHome', 'navStory', 'navProducts', 'navVisit'].map(key => nav.indexOf(`data-i18n=\"${key}\"`));
  assert.ok(order.every((position, index) => position >= 0 && (index === 0 || position > order[index - 1])), 'navigation order is Home, About, Products, Location');
}
assert.ok(story.includes("document.querySelector('[data-intro-hero]')"));
assert.ok(story.includes("frame.addEventListener('click', event =>"), 'the full video card toggles playback');
assert.ok(story.includes("playButton.addEventListener('click'"), 'the central play button has its own direct click handler');
assert.ok(story.includes('playRequest = video.play()'), 'video playback starts synchronously inside the click gesture');
assert.ok(story.includes("hero.classList.add('has-video-frame', 'is-video-playing')"));
assert.ok(story.includes("video.preload = 'metadata'"));
assert.ok(story.includes('languageObserver'), 'playback label follows the selected language');
assert.ok(story.includes("video.removeAttribute('controls')"));
assert.ok(!story.includes('currentTime = alignedTime') && !story.includes('requestSeek'), 'video time is no longer tied to page scrolling');
assert.ok(!story.includes("addEventListener('scroll'"), 'intro has no page-scroll event listeners');
assert.ok(css.includes('.intro-hero.is-video-playing .video-play-toggle') && css.includes('visibility: hidden !important'), 'play affordance is fully hidden while playback is active');
assert.ok(css.includes('grid-template-columns: minmax(0, .78fr) minmax(460px, 1.22fr)'), 'desktop intro gives the video more visual space');
assert.ok(css.includes('aspect-ratio: 16 / 9'), 'video frame keeps its 16:9 ratio');
assert.ok(!/650svh|360svh|baraka-scroll-cue/.test(css), 'legacy scroll scene sizing and scroll cue animation are removed');
assert.ok(!html.includes('scroll-video') && !html.includes('data-scroll-video'));
assert.ok(html.includes('class="video-play-toggle"') && html.includes('data-video-play-toggle') && html.includes('class="sr-only" data-video-toggle-label') && !html.includes('data-video-visible-label') && !html.includes('intro-video-brand'), 'the video keeps the accessible play control without a duplicated corner brand overlay');
assert.ok(!html.includes('intro-brandline') && !html.includes('intro-logo'), 'duplicate logo and brandline are removed from the hero');
assert.ok(html.includes('class="language-label-full"') && html.includes('class="language-label-short"'), 'language toggle provides full desktop and compact mobile labels');
assert.ok(languageModule.includes("shortLanguageLabel.textContent = currentLanguage === 'ar' ? 'EN' : 'AR'"), 'compact language code updates with the selected language');
assert.ok(html.indexOf('class="intro-video-frame"') < html.indexOf('class="container intro-hero-layout"'), 'video frame remains a distinct layout item');
assert.ok(!html.includes('video-progress') && !html.includes('data-video-stage'), 'obsolete progress and stage widgets are removed');
assert.ok(!html.includes('scroll-video-mobile-hint') && !html.includes('scroll-video-desktop-hint'));
assert.ok(!translationsSource.includes('scrollToExplore') && !translationsSource.includes('mobileVideoHint'));
assert.ok(!translationsSource.includes('videoStageOne') && !translationsSource.includes('videoStageThree'));
assert.ok(render.includes('data-add-product=') && !render.includes('product-add-icon') && !render.includes('product-add-arrow'), 'product action contains only its short text label');
assert.equal(copy.ar.add, 'أضف للقائمة');
assert.equal(copy.en.add, 'Add to list');
assert.ok(html.includes('preload="metadata"') && !/<video[^>]*\scontrols(?:\s|>)/i.test(html), 'video loads metadata only and has no native playback controls');
assert.ok(html.indexOf('id="language-toggle"') < html.indexOf('id="ambience-toggle"') && html.indexOf('id="ambience-toggle"') < html.indexOf('class="header-order-link"'), 'sound control sits directly beside the language switch in DOM order');
assert.ok(css.includes('.header-actions { direction: ltr; }') && css.includes('html[dir="rtl"] .header-actions .language-switch'), 'the sound button is visually positioned to the right of the language button in both languages');
assert.ok(/id="language-toggle"[\s\S]*?<\/button>\s*<button class="ambience-toggle[^>]*id="ambience-toggle"/.test(html), 'sound control immediately follows the language switch in the header actions');
assert.ok(html.includes('photo-1772758631635-38a71c3516de') && html.includes('video-poster-clean.webp') && html.includes('al-baraka-logo.webp'), 'the original editorial photo, video poster and logo assets remain available');
assert.ok(html.includes('id="al-baraka-ambience"') && html.includes('preload="none"'), 'ambient audio is deferred until playback is attempted');
assert.ok(ambience.includes('TARGET_VOLUME = 0.30') && ambience.includes('STEP = 0.05'), 'ambient volume rises by five percentage points per second to 30 percent');
assert.ok(ambience.includes("window.addEventListener('wheel'") && ambience.includes("window.addEventListener('pointerdown'"), 'autoplay retries from user interactions');
assert.ok(ambience.includes('ambience-bread') || html.includes('ambience-icon-bread'), 'sound control uses the bread transition icon');
assert.ok(css.includes('border: 0 !important') && css.includes('background: transparent !important'), 'sound control is visually integrated without a separate boxed surface');
assert.ok(css.includes('@keyframes cart-icon-travel') && css.includes('@keyframes product-add-press'), 'product-add and cart motion are present');
assert.ok(main.includes('alBarakaReturnScroll'));
assert.ok(main.includes('money(cartTotal())'));
assert.ok(main.includes('cart.setNotes(event.target.value)'));
assert.ok(main.includes('cart.clear()'));
assert.ok(main.includes('createReceiptImageSet'));
assert.ok(main.includes('https://wa.me/?text='));
assert.ok(main.includes('Al Baraka product list') && !main.includes('Al Baraka order list'), 'shared list images use non-order wording');

assert.ok(!main.includes('sendToContact'));
assert.ok(main.includes('productReturnFocus'));
assert.ok(main.includes('event.key === \'Tab\''));
assert.ok(render.includes('data-product-detail'));
assert.ok(render.includes('https://wa.me/'));
assert.ok(!render.includes('data-contact-id'));
assert.ok(render.includes('product.gallery'));
assert.ok(css.includes('.filter-chip-mark svg'));
assert.ok(css.includes('.intro-hero-inner'));
assert.ok(css.includes('.cart-fab {'));
assert.ok(css.includes('.cart-modal-layer .cart-sheet'));
assert.ok(css.includes('.cart-modal-layer {inset: calc(var(--header-height) + 1px) 0 0; z-index: 100;'), 'cart layer starts below the visible header and stays above it');
assert.ok(css.includes('.order-output-layer {inset: calc(var(--header-height) + 1px) 0 0; z-index: 101;'), 'order output choices stay below the header, not behind it');
assert.ok(css.includes('background: #f2b200;') && css.includes('.video-play-toggle-icon'), 'the centered play control has a full yellow surface');
assert.ok(css.includes('.language-label-full {display: none;}') && css.includes('.language-label-short {display: inline;'), 'mobile language switch uses a compact code');
assert.ok(css.includes('.product-gallery-thumb'));
assert.ok(!css.includes('.catalog-reset-button') && !html.includes('reset-catalog-filters'), 'the catalogue reset button is removed from the UI and styles');
assert.ok(css.includes('.product-gallery-thumb[aria-pressed="true"]'));
assert.ok(css.includes('html[dir="rtl"] .faq-item summary'));
assert.ok(css.includes('.faq-item[open] summary::before'));
assert.ok(!/\{\}|NoneNone/.test(css), 'merged CSS has no malformed attribute selectors');
assert.ok(css.includes('.faq-item summary:focus-visible'));
assert.ok(css.includes('.receipt-print-all'));
assert.ok(css.includes('.developer-signature-title'));
assert.ok(tokensCss.includes('--cream') && tokensCss.includes('--brown'));
assert.ok(!/mobile-order-shortcut|product-add-icon|product-add-arrow|contact-pending-note|\.receipt-download(?![-\w])|\.receipt-share(?![-\w])|eyebrow-light|stageReveal/.test(css), 'confirmed unused selectors and animation were removed');
assert.ok(!css.includes('.cart-estimate-notice') && !html.includes('cart-estimate-notice'), 'basket has no estimate disclaimer');
assert.ok(html.includes('<details class="cart-notes-panel"') && html.includes('<summary class="cart-notes-toggle"'), 'order notes are collapsed behind a button-like disclosure');
assert.ok(css.includes('grid-template-columns: minmax(0,1fr) auto'), 'basket footer actions stay within a two-column mobile layout');
assert.ok(css.includes('.developer-signature-title {'));
assert.ok(css.includes('.developer-signature-role {'));
assert.ok(css.includes('.developer-signature-link {'));
assert.ok(html.indexOf('id="product-grid"') < html.indexOf('id="favorite-shelf"'), 'the primary product catalogue appears before the favorites shelf');
assert.ok(html.indexOf('id="favorite-shelf"') < html.indexOf('id="recent-shelf"'), 'the favorites shelf remains above recently viewed products');
assert.ok(html.includes('data-memory-clear="favorites"'), 'the favorites shelf keeps its clear-favorites action');
assert.ok(css.includes('.header-actions .mobile-menu-toggle { order: -1; }'), 'the mobile hamburger is visually first at the far-left end of the action row');
assert.ok(css.includes('grid-template-columns: auto minmax(0, 1fr);'), 'the mobile header reserves a flexible action row beside the brand');
assert.ok(css.includes('.map-open-link { left: 12px; right: auto; inset-inline-start: auto; }'), 'map directions stay at the physical lower-left corner in RTL and LTR');
assert.ok(css.includes('.featured-product-grid .product-card .product-media,') && css.includes('aspect-ratio: 1.25 / 1;'), 'featured product cards use a compact, even mobile image ratio');
assert.ok(css.includes('.developer-signature-inner::before { display: none; }'), 'the developer credit uses the simplified signature treatment');
assert.ok(ambience.includes('if (enabled) {\n    attemptPlayback();\n    addInteractionFallback();\n  }'), 'ambient music attempts autoplay on entry and registers the gesture fallback');
assert.ok(html.includes('/css/site.css'));
assert.ok(!html.includes('aria-hidden="true" inert>') && !css.includes('visibility: hidden;\n  transform: translateY(-105%)'), 'header is visible without intro scroll reveal');
assert.ok(!/href="\/css\/(?!tokens\.css|site\.css)[^"]+/.test(html), 'only the central stylesheet and token sheet are loaded');
assert.ok(css.includes('.order-output-modal'));
assert.ok(css.includes('.thermal-printer-paper.is-printing'));
assert.ok(css.includes('@keyframes thermal-paper-feed'));
assert.ok(css.includes('.order-output-modal.is-receipt-printed .thermal-printer-paper')); // Receipt print morph remains wired to the real receipt state.
assert.ok(css.includes('.order-output-modal.is-receipt-printed .thermal-printer-paper')); 
assert.ok(html.includes('id="receipt-printer-image"'));
assert.ok(html.includes('id="receipt-save-panel"'));
assert.ok(html.includes('id="receipt-download-current"'));
assert.ok(main.includes('async function generateOrderReceipts()'));
assert.ok(main.includes('createReceiptImageSet({'));
assert.ok(main.includes('is-receipt-mode'));
assert.ok(main.includes('is-receipt-printed'));
assert.ok(main.includes('startReceiptAnimation'));
assert.ok(main.includes('selectReceiptPage'));
assert.ok(receiptModule.includes('COUNTER_KEY'));
assert.ok(receiptModule.includes('MAX_RECEIPT_HEIGHT'));
assert.ok(receiptModule.includes("serial('IMG'"));
assert.ok(css.includes('grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)'));
assert.ok(css.includes('.mobile-nav:not([hidden])'));
assert.ok(html.indexOf('developer-signature') < html.indexOf('<footer class="site-footer">'));
assert.ok(html.includes('data-i18n="developerByline"'));
assert.ok(html.includes('data-i18n="developerRole"'));
assert.ok(html.includes('data-i18n="developerVisit"'));
assert.ok(html.includes('data-i18n-aria-label="developerVisit"'));
assert.ok(languageModule.includes('[data-i18n-aria-label]'));
assert.ok(languageModule.includes('og:description'));
assert.ok(navigationModule.includes('.desktop-nav .nav-link, .mobile-nav a'));
assert.ok(navigationModule.includes("event.key !== 'Escape'"));
assert.ok(navigationModule.includes("setAttribute('aria-current', 'location')"));
assert.ok(!html.includes('developer-credit-panel') && !html.includes('developer-credit-mark'));
assert.ok(copy.ar.faqDeliveryA && copy.ar.faqOutputA, 'the FAQ keeps delivery and list-output guidance');
assert.ok(!Object.hasOwn(copy.ar, 'faqPaymentQ') && !Object.hasOwn(copy.en, 'faqPaymentQ') && !Object.hasOwn(copy.ar, 'faqConfirmQ') && !Object.hasOwn(copy.en, 'faqConfirmQ'), 'the two unwanted FAQ entries are removed in both languages');
assert.ok(!Object.hasOwn(copy.ar, 'orderOutputHelper') && !Object.hasOwn(copy.en, 'orderOutputHelper'));
assert.ok(!Object.hasOwn(copy.ar, 'serviceModeNote') && !Object.hasOwn(copy.en, 'serviceModeNote'));
assert.ok(copy.ar.developerName === 'عمر' && copy.en.developerName === 'Omar');
assert.ok(copy.ar.developerVisit.includes('موقعي الشخصي'));
assert.ok(copy.en.developerVisit.includes('personal website'));
assert.ok(css.includes('background: linear-gradient(180deg, #fbf8f1 0%, #f8f3e9 100%)'));
assert.ok(render.includes('data-cart-remove="'));
assert.ok(cartModule.includes('LEGACY_STORAGE_KEY'));
assert.ok(cartModule.includes('setNotes(value)'));
assert.ok(main.includes('cart.remove(removeButton.dataset.cartRemove)'));
assert.ok(!html.includes('id="cart-dock"') && !html.includes('id="mobile-order-shortcut"'));
assert.ok(html.includes('FAQPage'));
assert.ok(!html.includes('id="order-guide"') && !html.includes('orderFlowStepThreeText'), 'the redundant order-list explainer is removed');
assert.equal((html.match(/class=\"faq-item\"/g) || []).length, 5, 'the visible FAQ contains five practical questions');
const faqSchema = [...html.matchAll(/<script type=\"application\/ld\+json\">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1])).find(schema => schema['@type'] === 'FAQPage');
assert.equal(faqSchema.mainEntity?.length, 5, 'FAQ structured data mirrors the five visible questions');
assert.ok(html.includes('data-i18n=\"faqDeliveryQ\"') && !html.includes('data-i18n=\"faqPaymentQ\"') && !html.includes('data-i18n=\"faqConfirmQ\"'));
assert.ok(!html.includes('24/7 <i aria-hidden=\"true\"></i> Hebron · Palestine') && !html.includes('intro-hero-location'), 'the redundant hero location line is removed');
assert.ok(css.includes('.intro-video-frame::after') && css.includes('clip-path: polygon(') && css.includes('--pixel-gap: 14px') && css.includes('transform-origin: 50% 0%'), 'the video uses enlarged stepped corners and an upper-anchored crop to cover the baked lower-right logo');
assert.ok(!copy.ar.hoursTitle.includes('24/7') && copy.ar.branchTitle === 'لدينا فرع واحد', 'profile cards separate the open-hours headline from the 24/7 badge');
assert.ok(html.includes('class=\"sort-select-wrap\"') && html.includes('class=\"sort-field-chevron\"'));
assert.ok(html.includes('data-i18n=\"hoursNote\"') && html.includes('أبو كتيلة · الخليل'));
assert.ok(html.includes('class=\"hours-note-row\"') && html.includes('class=\"hours-247\"'), '24/7 sits beside the always-open label below the opening-hours headline');
assert.ok(html.includes('faq-visit-cta') && html.indexOf('data-i18n=\"faqText\"') < html.indexOf('faq-visit-cta') && html.indexOf('faq-visit-cta') < html.indexOf('<div class=\"faq-list'), 'Find us CTA sits beneath the FAQ description');
assert.ok(html.includes('مخبز البركة،') && translationsSource.includes("heroTitle:'مخبز البركة،\\nمن قلب الخليل'"), 'hero title names the bakery directly');
assert.ok(html.includes('al-baraka-intro-mobile.mp4') && html.includes('media=\"(max-width: 780px)\"'), 'mobile intro uses a smaller video encode');
assert.ok(css.includes('object-fit: cover !important') && css.includes('background: var(--cream)'), 'editorial image fills its profile and developer section inherits the page background');
assert.ok(css.includes('.catalog-tools-expanded .sort-field {') && css.includes('.sort-field-chevron'));
assert.ok(html.includes('preload="metadata"'), 'the hero video does not preload the full media file');
assert.ok(html.includes('name="robots"'));
assert.ok(robots.includes('User-agent: *'));
assert.ok(!/previewOnly|previewOrderDisclaimer|غير معتمدة|معاينة فقط|للمعاينة فقط/i.test(`${html}\n${translationsSource}\n${render}`), 'the storefront and product interactions do not show preview or unconfirmed-price labels');
assert.ok(!translationsSource.includes('orderEstimateNotice') && !translationsSource.includes('orderMessageEstimate'), 'estimate disclaimers were removed from UI copy');
assert.ok(!translationsSource.includes('faqAvailabilityQ') && !translationsSource.includes('availabilityLabel'), 'availability labels were removed from UI copy');
console.log(`Site tests passed (${products.length} products; details, exact prices, basket + notes, list outputs, gallery, sorting, ambience controls, bilingual copy, FAQ, a11y hooks, SEO and map).`);

// Product memory is intentionally local-only: no customer accounts or remote tracking.
const memoryModule = await import('../site/js/modules/product-memory.js');
const memoryStore = memoryModule.createProductMemory({
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key)
}, { maxRecent: 3, isValidProduct: id => products.some(product => product.id === id) });
assert.equal(memoryStore.toggleFavorite('barazek'), true);
assert.equal(memoryStore.isFavorite('barazek'), true);
assert.deepEqual(memoryStore.getFavorites(), ['barazek']);
assert.equal(memoryStore.toggleFavorite('barazek'), false);
assert.equal(memoryStore.isFavorite('barazek'), false);
for (const id of ['tortilla', 'pita', 'croissant', 'maamoul']) memoryStore.rememberViewed(id);
assert.deepEqual(memoryStore.getRecentlyViewed(), ['maamoul', 'croissant', 'pita']);
assert.equal(memoryStore.rememberViewed('not-a-product'), false);
assert.equal(memoryStore.getRecentlyViewed().includes('not-a-product'), false);
memoryStore.toggleFavorite('barazek');
memoryStore.rememberViewed('barazek');
assert.equal(memoryStore.prune(new Set(['tortilla', 'pita'])), true, 'deleted products are pruned from local memory');
assert.deepEqual(memoryStore.getFavorites(), []);
assert.ok(!memoryStore.getRecentlyViewed().includes('barazek'));

// Live catalog setter updates the same imported bindings without changing initial data.
const dataModule = await import('../site/js/data/products.js');
assert.equal(typeof dataModule.setCatalogData, 'function');
const originalSnapshot = structuredClone(products);
dataModule.setCatalogData({ products: [...products], categories });
assert.deepEqual(products, originalSnapshot);

const featuredHTML = renderProducts({ activeCategory: 'all', search: '', language: 'ar', sort: 'name-asc' });
assert.ok(featuredHTML.includes('data-favorite-toggle='), 'product cards expose favorite actions');
const detailHTML = renderProductDetail(products[0], 'ar');
assert.ok(detailHTML.includes('data-share-product='), 'product detail exposes a share action');
assert.ok(detailHTML.includes('data-favorite-toggle='), 'product detail exposes a favorite action');

const adminHtml = await readFile(new URL('../site/albaraka/mang/admin/tool/index.html', import.meta.url), 'utf8');
const adminScript = await readFile(new URL('../site/albaraka/mang/admin/tool/admin.js', import.meta.url), 'utf8');
assert.ok(adminHtml.includes('name="robots" content="noindex, nofollow, noarchive"'));
assert.ok(adminHtml.includes('href="/css/tokens.css"'), 'the private console loads the same shared design tokens as the public site');
assert.ok(adminHtml.includes('id="admin-pin"') && adminHtml.includes('inputmode="numeric"'));
assert.ok(adminScript.includes('/api/admin/login') && adminScript.includes('/api/admin/products'));
assert.ok(!adminScript.includes([1, 5, 9, 3].join('')), 'the administrator PIN is never shipped in frontend source');
assert.ok(!html.includes('/albaraka/mang/admin/tool'), 'the hidden owner route is not linked from the public storefront');
assert.ok(!robots.includes('/albaraka/mang/admin/tool'), 'robots.txt does not reveal the private owner route');

assert.ok(html.includes('id="download-list-image"'), 'the receipt image is the primary basket action');
assert.ok(html.includes('id="send-cart-order"'), 'the secondary prepare-list action remains available');
assert.ok(html.indexOf('id="download-list-image"') < html.indexOf('id="send-cart-order"'), 'download-image action precedes prepare-list action');
assert.ok(html.includes('id="reading-progress"') && html.includes('id="back-to-top"'));
assert.ok(html.includes('id="favorite-products"') && html.includes('id="recently-viewed-products"'));
assert.ok(main.includes('syncCatalogFromServer') && main.includes('productMemory.rememberViewed'));
assert.ok(main.includes('data-share-product') && main.includes('data-favorite-toggle'));
assert.ok(css.includes('.product-favorite-toggle') && css.includes('.reading-progress-bar') && css.includes('.back-to-top'));
assert.ok(css.includes('.image-is-loading') && css.includes('.cart-prepare-secondary'));
assert.ok(wranglerConfig.includes('CATALOG_CONTROL') && wranglerConfig.includes('PRODUCT_MEDIA') && wranglerConfig.includes('/api/*') && wranglerConfig.includes('/products/*'));
console.log('Product memory, direct product routes, owner console, list hierarchy and small UX feature tests passed.');
