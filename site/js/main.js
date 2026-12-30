import { business } from './data/business.js';
import { products, categories, setCatalogData } from './data/products.js';
import { copy } from './data/translations.js';
import { cart } from './modules/cart.js';
import { productMemory } from './modules/product-memory.js';
import { currentLanguage, applyLanguage } from './modules/language.js';
import { renderFilters, renderProducts, renderFeaturedProducts, renderSiteGallery, renderProductDetail, renderContactOptions, renderCartLines, money, escapeHTML } from './modules/render.js';
import { buildWhatsAppMessage } from './modules/order-message.js';
import { createReceiptImageSet } from './modules/receipt.js';
import { lineTotal } from './modules/quantities.js';
import { initIntroVideo, initReveal } from './modules/story.js';
import { initNavigation } from './modules/navigation.js';
import { initAmbientAudio } from './modules/ambience.js';

let language = currentLanguage;
let activeCategory = 'all';
let searchTerm = '';
let sortMode = 'default';
let activeProductId = null;
let productReturnScroll = 0;
let toastTimer = null;
let modalReturnFocus = null;
let productReturnFocus = null;
let catalogVersion = 0;
let progressFrame = 0;

const $ = (selector, root = document) => root.querySelector(selector);
const contactModal = $('#contact-modal');
const cartModal = $('#cart-modal');
const orderOutputModal = $('#order-output-modal');
let generatedReceipts = [];
let activeReceiptIndex = 0;
let receiptPrintTimer = null;
let receiptPrintToken = 0;
let receiptGenerationToken = 0;
let isReceiptPrinting = false;
let receiptHasPrinted = false;
const productPage = $('#product-page');
const mainContent = $('#main-content');


function updateProductMeta(product = null) {
  const defaultTitle = language === 'ar' ? 'البركة | الخليل – أبو كتيلة' : 'Al Baraka | Hebron – Abu Quteila';
  const defaultDescription = language === 'ar'
    ? 'مخبز البركة في أبو كتيلة – الخليل. اكتشفوا تشكيلة الخبز والمخبوزات والحلويات، وتعرّفوا على أسعار المنتجات ومعلومات الفرع.'
    : 'Al Baraka Bakery in Abu Quteila, Hebron. Explore breads, baked goods and sweets, view product prices and find the branch.';
  const title = product ? `${product.name[language]} | ${language === 'ar' ? 'مخبز البركة' : 'Al Baraka Bakery'}` : defaultTitle;
  const description = product?.description?.[language] || defaultDescription;
  document.title = title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', description);
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', description);
  document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', title);
  document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', description);
  if (product) {
    const canonical = new URL(`/products/${encodeURIComponent(product.id)}/`, location.origin).href;
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical);
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical);
    const image = product.image?.remote?.startsWith('https://') ? product.image.remote : new URL(product.image?.remote || '/images/hero/video-poster-clean.webp', location.origin).href;
    document.querySelector('meta[property="og:image"]')?.setAttribute('content', image);
    document.querySelector('meta[name="twitter:image"]')?.setAttribute('content', image);
  } else {
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', `${location.origin}/`);
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', `${location.origin}/`);
  }
}

function updateCatalog() {
  const hasProducts = products.length > 0;
  const hasFeatured = products.some(product => product.featured);
  const hasGallery = (Array.isArray(business.gallery) && business.gallery.length > 0) || hasFeatured;
  const categoryFilters = $('#category-filters');
  const catalogTools = $('.catalog-tools-expanded');
  const featuredSection = $('#featured');
  const gallerySection = $('#gallery');
  if (categoryFilters) categoryFilters.hidden = !hasProducts;
  if (catalogTools) catalogTools.hidden = !hasProducts;
  if (featuredSection) featuredSection.hidden = !hasFeatured;
  if (gallerySection) gallerySection.hidden = !hasGallery;
  if (hasProducts && categoryFilters) categoryFilters.innerHTML = renderFilters(activeCategory, language);
  const favorites = productMemory.getFavorites();
  $('#product-grid').innerHTML = renderProducts({ activeCategory, search: searchTerm, language, sort: sortMode, favorites });
  $('#featured-product-grid').innerHTML = renderFeaturedProducts(language, products, favorites);
  updateProductMemoryShelves(favorites);
  $('#site-gallery-grid').innerHTML = renderSiteGallery(language);
  const sortSelect = $('#product-sort');
  if (sortSelect) sortSelect.value = sortMode;
  updateSearchSuggestions();
  const count = products.filter(product => {
    const matchesCategory = activeCategory === 'all' || product.category === activeCategory;
    const term = searchTerm.trim().toLocaleLowerCase();
    const searchable = `${product.name.ar} ${product.name.en} ${product.description.ar} ${product.description.en}`.toLocaleLowerCase();
    return matchesCategory && (!term || searchable.includes(term));
  }).length;
  const resultLabel = $('#product-result-count');
  if (resultLabel) resultLabel.textContent = `${new Intl.NumberFormat(language === 'ar' ? 'ar' : 'en').format(count)} ${copy[language].resultCount}`;
}

function updateProductMemoryShelves(favorites = productMemory.getFavorites()) {
  const favoriteProducts = favorites.map(id => products.find(product => product.id === id)).filter(Boolean);
  const recentProducts = productMemory.getRecentlyViewed().map(id => products.find(product => product.id === id)).filter(Boolean);
  const favoriteShelf = $('#favorite-shelf');
  const recentShelf = $('#recent-shelf');
  if (favoriteShelf) favoriteShelf.hidden = favoriteProducts.length === 0;
  if (recentShelf) recentShelf.hidden = recentProducts.length === 0;
  $('#favorite-products').innerHTML = favoriteProducts.length
    ? renderProducts({ activeCategory: 'all', search: '', language, sort: 'default', productList: favoriteProducts, favorites })
    : `<p class="memory-shelf-empty">${escapeHTML(copy[language].favoritesEmpty)}</p>`;
  $('#recently-viewed-products').innerHTML = recentProducts.length
    ? renderProducts({ activeCategory: 'all', search: '', language, sort: 'default', productList: recentProducts, favorites })
    : `<p class="memory-shelf-empty">${escapeHTML(copy[language].recentEmpty)}</p>`;
}

function updateSearchSuggestions() {
  const input = $('#product-search');
  const panel = $('#product-search-suggestions');
  if (!input || !panel) return;
  const term = String(input.value || '').trim().toLocaleLowerCase(language === 'ar' ? 'ar' : 'en');
  const results = term ? products.filter(product => {
    const searchable = `${product.name.ar} ${product.name.en} ${product.description.ar} ${product.description.en}`.toLocaleLowerCase();
    return searchable.includes(term);
  }).slice(0, 5) : [];
  panel.innerHTML = results.map(product => `<button type="button" class="search-suggestion" role="option" data-search-suggestion="${escapeHTML(product.id)}"><span>${escapeHTML(product.name[language])}</span><small>${money(product.price)} · ${escapeHTML(product.unit[language])}</small></button>`).join('');
  panel.hidden = results.length === 0;
  input.setAttribute('aria-expanded', String(results.length > 0));
}

let lastCatalogSyncAt = 0;
async function syncCatalogFromServer() {
  try {
    const response = await fetch('/api/catalog', { cache: 'no-store', headers: { 'Accept': 'application/json' } });
    if (!response.ok) return false;
    const snapshot = await response.json();
    if (!Array.isArray(snapshot.products) || !Array.isArray(snapshot.categories)) return false;
    const nextVersion = Number(snapshot.version) || 0;
    if (nextVersion < catalogVersion || (nextVersion === catalogVersion && lastCatalogSyncAt)) return false;
    if (!setCatalogData(snapshot)) return false;
    catalogVersion = nextVersion;
    lastCatalogSyncAt = Date.now();
    if (!categories.some(category => category.id === activeCategory)) activeCategory = 'all';
    const availableIds = new Set(products.map(product => product.id));
    productMemory.prune(availableIds);
    for (const [id] of cart.items) if (!availableIds.has(id)) cart.remove(id);
    updateCatalog();
    updateCartUI();
    if (!activeProductId && /^\/products\/[^/]+\/?$/.test(location.pathname)) {
      const routeId = decodeURIComponent(location.pathname.split('/')[2] || '');
      if (availableIds.has(routeId)) openProduct(routeId, false);
    }
    if (activeProductId && !availableIds.has(activeProductId)) {
      history.replaceState({ ...(history.state || {}), alBarakaProduct: null, alBarakaDirect: false }, '', '/#catalog');
      restoreCatalog(0);
    } else if (activeProductId) {
      const product = products.find(item => item.id === activeProductId);
      $('#product-detail-content').innerHTML = renderProductDetail(product, language, productMemory.isFavorite(product.id));
      $('#product-page-breadcrumb-name').textContent = product.name[language];
      updateProductMeta(product);
    }
    return true;
  } catch {
    // Static bundled data remains available when the live catalogue API is not provisioned locally.
    return false;
  }
}

function initReadingProgress() {
  const progress = $('#reading-progress');
  const backToTop = $('#back-to-top');
  if (!progress || !backToTop) return;
  const update = () => {
    progressFrame = 0;
    const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const value = Math.min(100, Math.max(0, Math.round((window.scrollY / scrollable) * 100)));
    progress.querySelector('span').style.transform = `scaleX(${value / 100})`;
    progress.setAttribute('aria-valuenow', String(value));
    backToTop.hidden = window.scrollY < Math.max(420, window.innerHeight * .45);
  };
  window.addEventListener('scroll', () => {
    if (!progressFrame) progressFrame = window.requestAnimationFrame(update);
  }, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  update();
}

async function shareProduct(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  const url = new URL(`/products/${encodeURIComponent(id)}/`, location.origin).href;
  const payload = { title: `${product.name[language]} | ${business.name}`, text: product.description[language], url };
  try {
    if (navigator.share) {
      await navigator.share(payload);
      return;
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      showToast(copy[language].shareSuccess);
      return;
    }
    const field = document.createElement('textarea');
    field.value = url;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    showToast(copied ? copy[language].shareSuccess : copy[language].shareError);
  } catch (error) {
    if (error?.name !== 'AbortError') showToast(copy[language].shareError);
  }
}

function updateContactOptions() {
  $('#contact-options').innerHTML = renderContactOptions(language);
}

function cartTotal() {
  return [...cart.items.entries()].reduce((total, [id, quantity]) => {
    const product = products.find(item => item.id === id);
    return total + (product ? lineTotal(product, quantity) : 0);
  }, 0);
}

function updateCartUI() {
  const count = cart.count;
  const fab = $('#cart-fab');
  fab.hidden = count === 0;
  fab.setAttribute('aria-label', `${copy[language].cartButtonLabel} (${count})`);
  $('#cart-fab-count').textContent = String(count);
  document.body.classList.toggle('has-cart-items', count > 0);
  $('#cart-lines').innerHTML = renderCartLines(cart.items, language);
  $('#cart-modal-total').textContent = money(cartTotal());
  $('#send-cart-order').disabled = count === 0;
  $('#download-list-image').disabled = count === 0;
  const notes = $('#cart-order-notes');
  if (notes && document.activeElement !== notes) notes.value = cart.notes;
  const clearButton = $('#clear-cart');
  if (clearButton) clearButton.disabled = count === 0 && !cart.notes;
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2200);
}

function showModal(modal, returnFocus = document.activeElement) {
  modalReturnFocus = returnFocus instanceof HTMLElement ? returnFocus : null;
  modal.hidden = false;
  document.body.classList.add('modal-open');
  const closeButton = $('.modal-close', modal);
  window.setTimeout(() => closeButton?.focus(), 20);
}

function hideModal(modal, { restoreFocus = true } = {}) {
  modal.hidden = true;
  if (contactModal.hidden && cartModal.hidden && orderOutputModal.hidden) {
    document.body.classList.remove('modal-open');
    if (restoreFocus && modalReturnFocus?.isConnected) modalReturnFocus.focus();
    if (restoreFocus) modalReturnFocus = null;
  }
}

function showProductPage(id) {
  const product = products.find(item => item.id === id);
  if (!product) return false;
  activeProductId = id;
  productMemory.rememberViewed(id);
  $('#product-detail-content').innerHTML = renderProductDetail(product, language, productMemory.isFavorite(id));
  $('#product-page-breadcrumb-name').textContent = product.name[language];
  updateProductMeta(product);
  mainContent.hidden = true;
  productPage.hidden = false;
  document.body.classList.add('product-page-active');
  window.scrollTo({ top: 0, behavior: 'auto' });
  window.requestAnimationFrame(() => $('#product-page-heading')?.focus({ preventScroll: true }));
  return true;
}

function openProduct(id, pushHistory = true) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  if (pushHistory) {
    productReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    productReturnScroll = window.scrollY;
    history.pushState({
      ...(history.state || {}),
      alBarakaProduct: id,
      alBarakaDirect: false,
      alBarakaReturnScroll: productReturnScroll
    }, '', `/products/${encodeURIComponent(id)}/`);
  } else {
    productReturnScroll = Number(history.state?.alBarakaReturnScroll || 0);
    history.replaceState({ ...(history.state || {}), alBarakaProduct: id, alBarakaDirect: true, alBarakaReturnScroll: productReturnScroll }, '', location.href);
  }
  showProductPage(id);
}

function restoreCatalog(scrollY = productReturnScroll) {
  activeProductId = null;
  productPage.hidden = true;
  mainContent.hidden = false;
  document.body.classList.remove('product-page-active');
  updateProductMemoryShelves();
  updateProductMeta();
  window.requestAnimationFrame(() => {
    window.scrollTo({ top: Math.max(0, Number(scrollY) || 0), behavior: 'auto' });
    if (productReturnFocus?.isConnected) productReturnFocus.focus({ preventScroll: true });
    productReturnFocus = null;
  });
}

function closeProduct() {
  if (!activeProductId) return;
  if (history.state?.alBarakaProduct && !history.state?.alBarakaDirect) {
    history.back();
    return;
  }
  const directRoute = Boolean(history.state?.alBarakaDirect);
  history.replaceState({ ...(history.state || {}), alBarakaProduct: null, alBarakaDirect: false }, '', directRoute ? '/#catalog' : '#catalog');
  restoreCatalog(directRoute ? 0 : productReturnScroll);
  if (directRoute) window.requestAnimationFrame(() => $('#catalog').scrollIntoView({ block: 'start', behavior: 'auto' }));
}

function openContact(returnFocus = document.activeElement) {
  updateContactOptions();
  showModal(contactModal, returnFocus);
}

function openCart() {
  updateCartUI();
  const notesPanel = $('#cart-notes-panel');
  if (notesPanel) notesPanel.open = Boolean(cart.notes.trim());
  showModal(cartModal);
}

function buildCurrentOrderMessage() {
  return buildWhatsAppMessage({ items: cart.items, notes: cart.notes, language });
}

function resetOrderOutputPresentation() {
  const panel = $('.order-output-modal', orderOutputModal);
  panel?.classList.remove('is-receipt-mode', 'is-receipt-printed');
  const results = $('#receipt-results');
  if (results) results.hidden = true;
  const button = $('#create-order-receipts');
  if (button) button.disabled = false;
}

function openOrderOutput(returnFocus = document.activeElement) {
  if (!cart.hasItems()) {
    showToast(copy[language].emptyCart);
    return;
  }
  receiptGenerationToken += 1;
  releaseReceiptUrls();
  resetOrderOutputPresentation();
  showModal(orderOutputModal, returnFocus);
}

function closeOrderOutput() {
  receiptGenerationToken += 1;
  releaseReceiptUrls();
  resetOrderOutputPresentation();
  hideModal(orderOutputModal);
}

function releaseReceiptUrls() {
  window.clearTimeout(receiptPrintTimer);
  receiptPrintToken += 1;
  isReceiptPrinting = false;
  receiptHasPrinted = false;
  generatedReceipts.forEach(receipt => {
    if (receipt.url) URL.revokeObjectURL(receipt.url);
  });
  generatedReceipts = [];
  activeReceiptIndex = 0;
}

async function generateOrderReceipts() {
  const button = $('#create-order-receipts');
  const panel = $('.order-output-modal', orderOutputModal);
  const results = $('#receipt-results');
  if (!cart.hasItems() || button?.disabled || !panel || orderOutputModal.hidden) return;

  const generation = ++receiptGenerationToken;
  const itemsSnapshot = new Map(cart.items);
  const notesSnapshot = String(cart.notes || '');
  const languageSnapshot = language;
  button.disabled = true;
  panel.classList.add('is-receipt-mode');
  panel.classList.remove('is-receipt-printed');
  if (results) results.hidden = true;
  releaseReceiptUrls();
  showToast(copy[language].receiptWorking);

  try {
    const images = await createReceiptImageSet({
      items: itemsSnapshot,
      notes: notesSnapshot,
      language: languageSnapshot
    });
    if (generation !== receiptGenerationToken || orderOutputModal.hidden) return;

    generatedReceipts = images.map(receipt => ({
      ...receipt,
      url: URL.createObjectURL(receipt.blob)
    }));
    activeReceiptIndex = 0;
    renderReceiptImages({ animate: true });
    showToast(copy[language].receiptGenerated);
  } catch (error) {
    console.error('Receipt generation failed:', error);
    if (generation === receiptGenerationToken) {
      panel.classList.remove('is-receipt-mode', 'is-receipt-printed');
      if (results) results.hidden = true;
      showToast(copy[language].receiptError);
    }
  } finally {
    if (generation === receiptGenerationToken) button.disabled = false;
  }
}

function updateReceiptPrintState() {
  const t = copy[language];
  const printer = $('#thermal-printer');
  const status = $('#receipt-printer-status');
  const statusText = $('#receipt-printer-status-text');
  const title = $('#receipt-print-title');
  const description = $('#receipt-print-description');
  const icon = $('#receipt-state-icon');
  const savePanel = $('#receipt-save-panel');
  const progressTrack = $('#receipt-progress-track');
  const progressFill = $('#receipt-progress-fill');

  printer?.classList.toggle('is-printing', isReceiptPrinting);
  printer?.classList.toggle('is-ready', receiptHasPrinted);
  status?.classList.toggle('is-printing', isReceiptPrinting);
  status?.classList.toggle('is-ready', receiptHasPrinted);
  if (statusText) statusText.textContent = isReceiptPrinting ? t.receiptStationPrinting : t.receiptStationReady;
  if (title) title.textContent = isReceiptPrinting ? t.receiptPrinting : t.receiptReady;
  if (description) description.textContent = isReceiptPrinting ? t.receiptPrintingDescription : t.receiptReadyDescription;
  if (icon) {
    icon.classList.toggle('is-printing', isReceiptPrinting);
    icon.classList.toggle('is-ready', receiptHasPrinted);
    icon.innerHTML = receiptHasPrinted
      ? '<svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.64 5.64l2.12 2.12m8.48 8.48 2.12 2.12m0-12.72-2.12 2.12m-8.48 8.48-2.12 2.12" /></svg>';
  }
  if (savePanel) savePanel.hidden = !receiptHasPrinted;
  if (progressTrack) progressTrack.setAttribute('aria-valuenow', receiptHasPrinted ? '100' : '0');
  if (progressFill && receiptHasPrinted) progressFill.style.width = '100%';
}

function finishReceiptAnimation(token) {
  if (token !== receiptPrintToken || !generatedReceipts.length) return;
  window.clearTimeout(receiptPrintTimer);
  isReceiptPrinting = false;
  receiptHasPrinted = true;
  $('#receipt-paper')?.classList.remove('is-printing');
  $('#receipt-paper')?.classList.add('is-printed');
  $('#receipt-paper-window')?.classList.add('has-printed');
  $('.order-output-modal', orderOutputModal)?.classList.add('is-receipt-printed');
  const progressFill = $('#receipt-progress-fill');
  if (progressFill) {
    progressFill.style.transition = 'width .22s ease';
    progressFill.style.width = '100%';
  }
  updateReceiptPrintState();
}

async function startReceiptAnimation() {
  if (!generatedReceipts.length) return;
  window.clearTimeout(receiptPrintTimer);
  const token = ++receiptPrintToken;
  isReceiptPrinting = true;
  receiptHasPrinted = false;
  const paper = $('#receipt-paper');
  const image = $('#receipt-printer-image');
  const paperWindow = $('#receipt-paper-window');
  const progressTrack = $('#receipt-progress-track');
  const progressFill = $('#receipt-progress-fill');

  $('.order-output-modal', orderOutputModal)?.classList.remove('is-receipt-printed');
  paper?.classList.remove('is-printing', 'is-printed');
  paperWindow?.classList.remove('has-printed');
  if (progressTrack) progressTrack.setAttribute('aria-valuenow', '0');
  if (progressFill) {
    progressFill.style.transition = 'none';
    progressFill.style.width = '0';
  }
  updateReceiptPrintState();

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) {
    finishReceiptAnimation(token);
    return;
  }

  try {
    if (image?.decode) await image.decode();
  } catch {
    // A browser may not expose decode for every blob URL; the image can still render normally.
  }
  if (token !== receiptPrintToken || !paper) return;

  void paper.offsetWidth;
  window.requestAnimationFrame(() => {
    if (token !== receiptPrintToken) return;
    paper.classList.add('is-printing');
    if (progressFill) {
      progressFill.style.transition = 'width 2.55s cubic-bezier(.22,1,.36,1)';
      progressFill.style.width = '100%';
    }
    receiptPrintTimer = window.setTimeout(() => finishReceiptAnimation(token), 2700);
  });
}

function renderReceiptImages({ animate = false } = {}) {
  const results = $('#receipt-results');
  if (!generatedReceipts.length) {
    results.hidden = true;
    return;
  }
  results.hidden = false;
  activeReceiptIndex = Math.max(0, Math.min(activeReceiptIndex, generatedReceipts.length - 1));
  const receipt = generatedReceipts[activeReceiptIndex];
  const image = $('#receipt-printer-image');
  const isNewReceipt = image.dataset.receiptId !== receipt.id;
  if (isNewReceipt) {
    image.src = receipt.url;
    image.dataset.receiptId = receipt.id;
  }
  image.alt = `${receipt.id} · ${language === 'ar' ? `الصورة ${receipt.page} من ${receipt.totalPages}` : `Image ${receipt.page} of ${receipt.totalPages}`}`;

  $('#receipt-order-context').textContent = receipt.orderId;
  $('#receipt-active-image-id').textContent = receipt.id;
  $('#receipt-active-page').textContent = language === 'ar'
    ? `الصورة ${receipt.page} من ${receipt.totalPages}`
    : `Image ${receipt.page} of ${receipt.totalPages}`;
  $('#receipt-page-label').textContent = `${receipt.page} / ${receipt.totalPages}`;

  const navigation = $('#receipt-page-navigation');
  navigation.hidden = generatedReceipts.length <= 1;
  $('#receipt-prev-page').disabled = activeReceiptIndex === 0;
  $('#receipt-next-page').disabled = activeReceiptIndex === generatedReceipts.length - 1;
  $('#receipt-prev-page').setAttribute('aria-label', copy[language].receiptPrevious);
  $('#receipt-next-page').setAttribute('aria-label', copy[language].receiptNext);

  const strip = $('#receipt-page-strip');
  strip.hidden = generatedReceipts.length <= 1;
  strip.innerHTML = generatedReceipts.map((item, index) => `
    <button type="button" class="receipt-page-tab" data-receipt-page="${index}" aria-pressed="${index === activeReceiptIndex}">
      <span>${language === 'ar' ? `الصورة ${item.page}` : `IMAGE ${item.page}`}</span>
      <strong>${escapeHTML(item.id)}</strong>
    </button>`).join('');

  if (animate || isNewReceipt) startReceiptAnimation();
  else updateReceiptPrintState();
}

function selectReceiptPage(index) {
  if (!Number.isInteger(index) || index < 0 || index >= generatedReceipts.length) return;
  activeReceiptIndex = index;
  renderReceiptImages({ animate: true });
}

function downloadReceipt(index) {
  const receipt = generatedReceipts[index];
  if (!receipt) return;
  const link = document.createElement('a');
  link.href = receipt.url;
  link.download = receipt.filename;
  document.body.append(link);
  link.click();
  link.remove();
}

async function shareReceipt(index) {
  const receipt = generatedReceipts[index];
  if (!receipt) return;
  try {
    if (navigator.share && typeof File === 'function') {
      const file = new File([receipt.blob], receipt.filename, { type: 'image/png' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: language === 'ar' ? 'قائمة منتجات البركة' : 'Al Baraka product list' });
        return;
      }
    }
    downloadReceipt(index);
    showToast(copy[language].receiptShareUnsupported);
  } catch (error) {
    if (error?.name !== 'AbortError') showToast(copy[language].receiptShareUnsupported);
  }
}

function printReceipts() {
  if (!generatedReceipts.length) return;
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    showToast(language === 'ar' ? 'اسمح بفتح النافذة لطباعة الصور.' : 'Allow the print window to open.');
    return;
  }
  const images = generatedReceipts.map(receipt => `<img src="${receipt.dataUrl}" alt="${escapeHTML(receipt.id)}" />`).join('');
  printWindow.document.open();
  printWindow.document.write(`<!doctype html><html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Al Baraka - Thermal Receipts</title><style>@page{size:80mm auto;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}body{width:80mm}img{display:block;width:80mm;height:auto;max-width:100%;page-break-after:always;break-after:page}img:last-child{page-break-after:auto;break-after:auto}@media screen{body{margin:20px auto}img{margin:0 auto 16px;box-shadow:0 3px 15px #0002}}</style></head><body>${images}<script>window.addEventListener('load',()=>setTimeout(()=>window.print(),250));</script></body></html>`);
  printWindow.document.close();
}

async function copyOrderText() {
  const value = buildCurrentOrderMessage();
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
    } else {
      const field = document.createElement('textarea');
      field.value = value;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.append(field);
      field.select();
      const copied = document.execCommand('copy');
      field.remove();
      if (!copied) throw new Error('copy command failed');
    }
    showToast(copy[language].copySuccess);
  } catch {
    showToast(copy[language].copyError);
  }
}

function shareOrderWhatsApp() {
  const url = `https://wa.me/?text=${encodeURIComponent(buildCurrentOrderMessage())}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

let cartAnimationTimer = 0;
function animateProductAddition(button) {
  if (button) {
    button.classList.remove('is-adding');
    void button.offsetWidth;
    button.classList.add('is-adding');
    window.setTimeout(() => button.classList.remove('is-adding'), 650);
  }
  const fab = $('#cart-fab');
  const count = $('#cart-fab-count');
  if (fab) {
    fab.classList.remove('is-cart-adding');
    void fab.offsetWidth;
    fab.classList.add('is-cart-adding');
    window.clearTimeout(cartAnimationTimer);
    cartAnimationTimer = window.setTimeout(() => fab.classList.remove('is-cart-adding'), 760);
  }
  if (count) {
    count.classList.remove('is-count-bumping');
    void count.offsetWidth;
    count.classList.add('is-count-bumping');
    window.setTimeout(() => count.classList.remove('is-count-bumping'), 480);
  }
}

function addProduct(id, button = null) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  cart.add(id);
  updateCartUI();
  animateProductAddition(button);
  showToast(language === 'ar' ? `تمت إضافة ${product.name.ar} إلى قائمتك` : `${product.name.en} added to your list`);
}

function handleImageFallback(event) {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  image.classList.remove('image-is-loading');
  if (!image.dataset.fallback || image.src.endsWith(image.dataset.fallback)) return;
  image.src = image.dataset.fallback;
  image.classList.add('product-image-failed');
}

function switchLanguage() {
  const main = $('#main-content');
  const header = $('.site-header');
  const page = $('#product-page');
  main.classList.add('language-fading');
  header.classList.add('language-fading');
  page.classList.add('language-fading');
  window.setTimeout(() => {
    language = applyLanguage(language === 'ar' ? 'en' : 'ar');
    updateCatalog();
    updateContactOptions();
    updateCartUI();
    if (activeProductId) {
      const product = products.find(item => item.id === activeProductId);
      if (product) {
        $('#product-detail-content').innerHTML = renderProductDetail(product, language, productMemory.isFavorite(product.id));
        $('#product-page-breadcrumb-name').textContent = product.name[language];
        updateProductMeta(product);
      }
    }
    if (generatedReceipts.length) renderReceiptImages();
    main.classList.remove('language-fading');
    header.classList.remove('language-fading');
    page.classList.remove('language-fading');
  }, 190);
}

// Use manual scroll restoration so product routes can return to the exact catalog position.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

// Initial browser history state keeps product details inside the site.
history.replaceState({ ...(history.state || {}), alBarakaHome: true }, '', location.href);
applyLanguage(language);
updateCatalog();
void syncCatalogFromServer();
window.setInterval(() => { if (document.visibilityState === 'visible') void syncCatalogFromServer(); }, 15000);
window.addEventListener('focus', () => void syncCatalogFromServer());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void syncCatalogFromServer(); });
initReadingProgress();
updateContactOptions();
updateCartUI();
$('#current-year').textContent = String(new Date().getFullYear());
$('#branch-map').src = business.mapEmbed;
$('#map-open-link').href = business.mapLink;
$('#facebook-link').href = business.facebook;
$('#footer-facebook-link').href = business.facebook;
$('#developer-link').href = business.developer.url;
$('#developer-name').textContent = language === 'en' ? 'Omar' : business.developer.name;
initNavigation();
initIntroVideo();
initAmbientAudio();
initReveal();

// Restore direct product links and forward navigation to a product detail route.
const pathProduct = location.pathname.match(/^\/products\/([^/]+)\/?$/);
const legacyHashProduct = location.hash.match(/^#product\/([^/?#]+)/);
if (pathProduct) openProduct(decodeURIComponent(pathProduct[1]), false);
else if (legacyHashProduct) {
  const id = decodeURIComponent(legacyHashProduct[1]);
  history.replaceState({ ...(history.state || {}), alBarakaDirect: true }, '', `/products/${encodeURIComponent(id)}/`);
  openProduct(id, false);
}

// Image errors fall back to local category illustrations; native lazy loading limits initial mobile downloads.
document.addEventListener('error', handleImageFallback, true);
document.addEventListener('load', event => { if (event.target instanceof HTMLImageElement) event.target.classList.remove('image-is-loading'); }, true);

document.addEventListener('click', async event => {
  const target = event.target;
  if (!(target instanceof Element)) return;

  const favoriteButton = target.closest('[data-favorite-toggle]');
  if (favoriteButton) {
    const id = favoriteButton.dataset.favoriteToggle;
    const added = productMemory.toggleFavorite(id);
    updateCatalog();
    if (activeProductId === id) $('#product-detail-content').innerHTML = renderProductDetail(products.find(item => item.id === id), language, added);
    showToast(added ? copy[language].addFavorite : copy[language].removeFavorite);
    return;
  }

  const shareButton = target.closest('[data-share-product]');
  if (shareButton) { await shareProduct(shareButton.dataset.shareProduct); return; }

  const suggestionButton = target.closest('[data-search-suggestion]');
  if (suggestionButton) {
    const product = products.find(item => item.id === suggestionButton.dataset.searchSuggestion);
    if (product) {
      searchTerm = product.name[language];
      $('#product-search').value = searchTerm;
      updateCatalog();
      $('#product-search').focus();
      $('#product-search-suggestions').hidden = true;
      $('#product-search').setAttribute('aria-expanded', 'false');
    }
    return;
  }

  const memoryClear = target.closest('[data-memory-clear]');
  if (memoryClear) {
    if (memoryClear.dataset.memoryClear === 'favorites') productMemory.clearFavorites();
    else productMemory.clearRecentlyViewed();
    updateCatalog();
    return;
  }

  if (target.closest('#copy-address')) {
    const address = language === 'ar' ? 'الخليل – أبو كتيلة' : 'Abu Quteila, Hebron, Palestine';
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(address);
      else {
        const field = document.createElement('textarea');
        field.value = address; field.setAttribute('readonly', ''); field.style.position = 'fixed'; field.style.opacity = '0';
        document.body.append(field); field.select();
        const copied = document.execCommand('copy'); field.remove();
        if (!copied) throw new Error('Copy unavailable');
      }
      showToast(copy[language].addressCopied);
    } catch {
      showToast(copy[language].shareError);
    }
    return;
  }

  const categoryButton = target.closest('[data-category]');
  if (categoryButton) {
    activeCategory = categoryButton.dataset.category || 'all';
    updateCatalog();
    return;
  }

  const addButton = target.closest('[data-add-product]');
  if (addButton) {
    addProduct(addButton.dataset.addProduct, addButton);
    return;
  }

  const detailButton = target.closest('[data-product-detail]');
  if (detailButton) {
    openProduct(detailButton.dataset.productDetail);
    return;
  }

  const changeButton = target.closest('[data-cart-change]');
  if (changeButton) {
    cart.change(changeButton.dataset.cartChange, Number(changeButton.dataset.delta || 0));
    updateCartUI();
    return;
  }

  const removeButton = target.closest('[data-cart-remove]');
  if (removeButton) {
    cart.remove(removeButton.dataset.cartRemove);
    updateCartUI();
    return;
  }

  if (target.closest('[data-clear-search]')) {
    searchTerm = '';
    activeCategory = 'all';
    sortMode = 'default';
    $('#product-search').value = '';
    updateCatalog();
    $('#product-search').focus();
    return;
  }

  const galleryButton = target.closest('[data-gallery-image]');
  if (galleryButton) {
    const detail = $('#product-detail-content');
    const mainImage = $('[data-detail-main-image]', detail);
    if (mainImage) {
      mainImage.src = galleryButton.dataset.gallerySrc;
      mainImage.dataset.fallback = galleryButton.dataset.galleryFallback || '';
      mainImage.classList.remove('product-image-failed');
    }
    detail.querySelectorAll('[data-gallery-image]').forEach(button => {
      const active = button === galleryButton;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    return;
  }

  if (target.closest('[data-open-contact]')) { openContact(); return; }
  if (target.closest('#cart-fab')) { openCart(); return; }
  if (target.closest('#download-list-image')) {
    if (!cart.hasItems()) { showToast(copy[language].emptyCart); return; }
    const returnFocus = $('#cart-fab');
    hideModal(cartModal, { restoreFocus: false });
    openOrderOutput(returnFocus);
    await generateOrderReceipts();
    return;
  }
  if (target.closest('#send-cart-order')) {
    if (!cart.hasItems()) { showToast(copy[language].emptyCart); return; }
    const returnFocus = $('#cart-fab');
    hideModal(cartModal, { restoreFocus: false });
    openOrderOutput(returnFocus);
    return;
  }
  if (target.closest('#clear-cart')) {
    cart.clear();
    const notesPanel = $('#cart-notes-panel');
    if (notesPanel) notesPanel.open = false;
    updateCartUI();
    showToast(copy[language].cartCleared);
    return;
  }
  if (target.closest('#create-order-receipts')) { await generateOrderReceipts(); return; }
  if (target.closest('#copy-order-text')) { await copyOrderText(); return; }
  if (target.closest('#share-order-whatsapp')) { shareOrderWhatsApp(); return; }
  if (target.closest('#receipt-prev-page')) { selectReceiptPage(activeReceiptIndex - 1); return; }
  if (target.closest('#receipt-next-page')) { selectReceiptPage(activeReceiptIndex + 1); return; }
  const receiptPageButton = target.closest('[data-receipt-page]');
  if (receiptPageButton) { selectReceiptPage(Number(receiptPageButton.dataset.receiptPage)); return; }
  if (target.closest('#receipt-download-current')) {
    if (receiptHasPrinted) downloadReceipt(activeReceiptIndex);
    return;
  }
  if (target.closest('#receipt-share-current')) {
    if (receiptHasPrinted) await shareReceipt(activeReceiptIndex);
    return;
  }
  if (target.closest('#receipt-replay')) { startReceiptAnimation(); return; }
  if (target.closest('#print-all-receipts')) { printReceipts(); return; }
  if (target.closest('[data-close-modal]')) { hideModal(contactModal); return; }
  if (target.closest('[data-close-order-output]')) { closeOrderOutput(); return; }
  if (target.closest('[data-close-cart]')) { hideModal(cartModal); return; }
  if (target.closest('[data-product-back]')) { closeProduct(); return; }
  if (target.closest('[data-home-link]') && activeProductId) { event.preventDefault(); closeProduct(); return; }
});

$('#product-search').addEventListener('input', event => {
  searchTerm = event.target.value || '';
  updateCatalog();
});

$('#product-search').addEventListener('focus', updateSearchSuggestions);
$('#product-search').addEventListener('keydown', event => {
  if (event.key === 'ArrowDown') {
    const first = $('#product-search-suggestions button');
    if (first) { event.preventDefault(); first.focus(); }
  }
});
$('#product-search-suggestions').addEventListener('keydown', event => {
  const options = [...$('#product-search-suggestions').querySelectorAll('button')];
  const index = options.indexOf(document.activeElement);
  if (event.key === 'ArrowDown' && index >= 0) { event.preventDefault(); options[Math.min(index + 1, options.length - 1)]?.focus(); }
  if (event.key === 'ArrowUp' && index >= 0) { event.preventDefault(); if (index === 0) $('#product-search').focus(); else options[index - 1]?.focus(); }
  if (event.key === 'Escape') { $('#product-search-suggestions').hidden = true; $('#product-search').setAttribute('aria-expanded', 'false'); $('#product-search').focus(); }
});
$('#product-sort').addEventListener('change', event => {
  sortMode = ['price-asc', 'price-desc', 'name-asc'].includes(event.target.value) ? event.target.value : 'default';
  updateCatalog();
});

$('#cart-order-notes').addEventListener('input', event => {
  cart.setNotes(event.target.value);
});

$('#language-toggle').addEventListener('click', switchLanguage);

window.addEventListener('popstate', event => {
  const pathMatch = location.pathname.match(/^\/products\/([^/]+)\/?$/);
  const hashMatch = location.hash.match(/^#product\/([^/?#]+)/);
  const match = pathMatch || hashMatch;
  if (match) {
    productReturnScroll = Number(event.state?.alBarakaReturnScroll ?? productReturnScroll);
    showProductPage(decodeURIComponent(match[1]));
    return;
  }
  if (activeProductId) restoreCatalog(productReturnScroll);
});

window.addEventListener('keydown', event => {
  const activeModal = !contactModal.hidden ? contactModal : (!orderOutputModal.hidden ? orderOutputModal : (!cartModal.hidden ? cartModal : null));
  if (activeModal && event.key === 'Tab') {
    const focusable = [...activeModal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter(element => !element.hidden && element.getClientRects().length);
    if (!focusable.length) { event.preventDefault(); return; }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    return;
  }
  if (event.key === 'Escape') {
    const suggestions = $('#product-search-suggestions');
    if (suggestions && !suggestions.hidden) { suggestions.hidden = true; $('#product-search').setAttribute('aria-expanded', 'false'); $('#product-search').focus(); return; }
    if (!contactModal.hidden) hideModal(contactModal);
    else if (!orderOutputModal.hidden) hideModal(orderOutputModal);
    else if (!cartModal.hidden) hideModal(cartModal);
    else if (activeProductId) closeProduct();
  }
});
