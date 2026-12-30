const $ = (selector, root = document) => root.querySelector(selector);
const loginPanel = $('#login-panel');
const dashboard = $('#dashboard');
const loginForm = $('#login-form');
const loginPin = $('#admin-pin');
const loginError = $('#login-error');
const productForm = $('#product-form');
const productList = $('#product-list');
const editorEmpty = $('#editor-empty');
const saveMessage = $('#save-message');
const imageInput = $('#product-images');
const imagePreview = $('#image-preview-grid');
const removeExistingImages = $('#remove-existing-images');
let catalog = { products: [], categories: [], version: 0 };
let editingId = null;
let pendingFiles = [];
let previewObjectUrls = [];
let toastTimer = 0;

function setMessage(node, message, type = '') {
  node.textContent = message;
  node.className = `admin-message${type ? ` is-${type}` : ''}`;
}
function toast(message) {
  const node = $('#admin-toast');
  node.textContent = message;
  node.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('is-visible'), 2600);
}
async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: { Accept: 'application/json', ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `تعذر إكمال العملية (${response.status}).`);
  return data;
}
function showDashboard() {
  loginPanel.hidden = true;
  dashboard.hidden = false;
}
function showLogin() {
  dashboard.hidden = true;
  loginPanel.hidden = false;
  loginPin.value = '';
  loginPin.focus();
}
function safeText(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
function productLabel(product) { return product.name?.ar || product.name?.en || product.id; }
function renderList() {
  $('#product-count').textContent = `${catalog.products.length} صنف`;
  $('#session-count').textContent = `جلسات نشطة: ${catalog.activeSessions ?? '—'} / 2`;
  productList.innerHTML = catalog.products.map(product => `
    <button type="button" class="admin-product-row ${editingId === product.id ? 'is-active' : ''}" data-edit-product="${safeText(product.id)}">
      <span class="admin-product-thumb"><img src="${safeText(product.image?.remote || product.image?.path || '')}" alt="" loading="lazy" /></span>
      <span class="admin-product-copy"><strong>${safeText(productLabel(product))}</strong><small>${safeText(product.id)} · ₪${Number(product.price || 0).toFixed(2)}</small></span>
      <span class="admin-row-arrow" aria-hidden="true">←</span>
    </button>`).join('') || '<p class="admin-list-empty">لا توجد أصناف في الكتالوج حالياً.</p>';
}
function renderCategoryOptions(selected = 'bread') {
  $('#product-category').innerHTML = catalog.categories.filter(category => category.id !== 'all').map(category =>
    `<option value="${safeText(category.id)}">${safeText(category.ar || category.en || category.id)}</option>`
  ).join('');
  $('#product-category').value = selected;
}
function placeholderFor(category) {
  if (category === 'sweets') return '/images/products/sweets/sweets-placeholder.svg';
  if (category === 'pastries') return '/images/products/pastries/pastries-placeholder.svg';
  if (category === 'local') return '/images/products/bread/bread-placeholder.svg';
  return '/images/products/bread/bread-placeholder.svg';
}
function clearPreviewObjectUrls() {
  previewObjectUrls.forEach(url => URL.revokeObjectURL(url));
  previewObjectUrls = [];
}
function previewImages(images = []) {
  imagePreview.innerHTML = images.map(image => `<img src="${safeText(image.remote || image.path)}" alt="صورة الصنف" loading="lazy" />`).join('');
}
function openEditor(product = null) {
  clearPreviewObjectUrls();
  editingId = product?.id || null;
  pendingFiles = [];
  imageInput.value = '';
  removeExistingImages.checked = false;
  productForm.hidden = false;
  editorEmpty.hidden = true;
  $('#delete-product').hidden = !product;
  $('#editor-title').textContent = product ? `تعديل: ${productLabel(product)}` : 'إضافة صنف جديد';
  $('#editor-subtitle').textContent = product ? `آخر إصدار محفوظ: ${catalog.version}` : 'أدخل معلومات الصنف الجديدة.';
  $('#product-id').readOnly = Boolean(product);
  $('#product-id').value = product?.id || '';
  renderCategoryOptions(product?.category || catalog.categories.find(category => category.id !== 'all')?.id);
  $('#product-name-ar').value = product?.name?.ar || '';
  $('#product-name-en').value = product?.name?.en || '';
  $('#product-description-ar').value = product?.description?.ar || '';
  $('#product-description-en').value = product?.description?.en || '';
  $('#product-price').value = product?.price ?? '';
  $('#product-unit-ar').value = product?.unit?.ar || '';
  $('#product-unit-en').value = product?.unit?.en || '';
  $('#product-weight-ar').value = product?.weight?.ar || product?.weight || '';
  $('#product-weight-en').value = product?.weight?.en || product?.weight?.ar || product?.weight || '';
  $('#product-ingredients-ar').value = product?.ingredients?.ar || product?.ingredients || '';
  $('#product-ingredients-en').value = product?.ingredients?.en || '';
  $('#product-allergens-ar').value = product?.allergens?.ar || product?.allergens || '';
  $('#product-allergens-en').value = product?.allergens?.en || ''; 
  $('#product-featured').checked = Boolean(product?.featured);
  previewImages(product ? [product.image, ...(product.gallery || [])].filter(Boolean) : []);
  setMessage(saveMessage, '');
  productForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function readForm() {
  const id = $('#product-id').value.trim().toLowerCase();
  const category = $('#product-category').value;
  const prior = catalog.products.find(product => product.id === editingId);
  const resetImages = removeExistingImages.checked;
  const image = resetImages || !prior ? { path: placeholderFor(category), remote: placeholderFor(category) } : prior.image;
  const gallery = resetImages || !prior ? [] : [...(prior.gallery || [])];
  const weightAr = $('#product-weight-ar').value.trim();
  const weightEn = $('#product-weight-en').value.trim();
  const ingredientsAr = $('#product-ingredients-ar').value.trim();
  const ingredientsEn = $('#product-ingredients-en').value.trim();
  const allergensAr = $('#product-allergens-ar').value.trim();
  const allergensEn = $('#product-allergens-en').value.trim();
  return {
    id,
    category,
    name: { ar: $('#product-name-ar').value.trim(), en: $('#product-name-en').value.trim() },
    description: { ar: $('#product-description-ar').value.trim(), en: $('#product-description-en').value.trim() },
    unit: { ar: $('#product-unit-ar').value.trim(), en: $('#product-unit-en').value.trim() },
    price: Number($('#product-price').value),
    image,
    gallery,
    featured: $('#product-featured').checked,
    ...(weightAr || weightEn ? { weight: { ar: weightAr, en: weightEn } } : {}),
    ...(ingredientsAr || ingredientsEn ? { ingredients: { ar: ingredientsAr, en: ingredientsEn } } : {}),
    ...(allergensAr || allergensEn ? { allergens: { ar: allergensAr, en: allergensEn } } : {})
  };
}
async function uploadSelectedImages(product) {
  if (!pendingFiles.length) return product;
  const uploaded = [];
  for (const file of pendingFiles) {
    const body = new FormData();
    body.append('image', file, file.name);
    const result = await api('/api/admin/upload', { method: 'POST', body });
    uploaded.push(result.image);
  }
  product.image = uploaded[0];
  product.gallery = uploaded.slice(1);
  return product;
}
async function refreshCatalog() {
  catalog = await api('/api/admin/products');
  const session = await api('/api/admin/session');
  catalog.activeSessions = session.activeSessions;
  renderList();
}
async function authenticate() {
  const result = await api('/api/admin/session');
  if (!result.authenticated) return false;
  await refreshCatalog();
  showDashboard();
  return true;
}

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  loginError.textContent = '';
  $('#login-submit').disabled = true;
  try {
    const result = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ pin: loginPin.value }) });
    if (!result.authenticated) throw new Error('تعذر تسجيل الدخول.');
    await refreshCatalog();
    showDashboard();
    toast('تم فتح لوحة الإدارة.');
  } catch (error) {
    setMessage(loginError, error.message, 'error');
  } finally {
    $('#login-submit').disabled = false;
  }
});

$('#refresh-catalog').addEventListener('click', async () => {
  try { await refreshCatalog(); toast('تم تحديث الكتالوج.'); }
  catch (error) { toast(error.message); }
});
$('#logout-button').addEventListener('click', async () => {
  try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); }
  finally { showLogin(); }
});
$('#new-product').addEventListener('click', () => openEditor());
productList.addEventListener('click', event => {
  const row = event.target.closest('[data-edit-product]');
  if (!row) return;
  const product = catalog.products.find(item => item.id === row.dataset.editProduct);
  if (product) { openEditor(product); renderList(); }
});
imageInput.addEventListener('change', () => {
  clearPreviewObjectUrls();
  if (imageInput.files.length > 9) { imageInput.value = ''; pendingFiles = []; previewImages([]); toast('يمكن اختيار 9 صور كحد أقصى.'); return; }
  pendingFiles = [...imageInput.files];
  previewObjectUrls = pendingFiles.map(file => URL.createObjectURL(file));
  previewImages(previewObjectUrls.map(remote => ({ remote })));
});
removeExistingImages.addEventListener('change', () => {
  if (pendingFiles.length) previewImages(previewObjectUrls.map(remote => ({ remote })));
  else if (removeExistingImages.checked) previewImages([]);
  else if (editingId) {
    const product = catalog.products.find(item => item.id === editingId);
    if (product) previewImages([product.image, ...(product.gallery || [])].filter(Boolean));
  }
});
productForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('#save-product');
  button.disabled = true;
  setMessage(saveMessage, 'جارٍ حفظ بيانات الصنف وصوره…');
  try {
    let product = readForm();
    product = await uploadSelectedImages(product);
    const isNew = !editingId;
    const result = await api(isNew ? '/api/admin/products' : `/api/admin/products/${encodeURIComponent(editingId)}`, {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify({ product })
    });
    catalog = result.catalog || await api('/api/admin/products');
    editingId = product.id;
    catalog.activeSessions = (await api('/api/admin/session')).activeSessions;
    renderList();
    openEditor(catalog.products.find(item => item.id === editingId));
    setMessage(saveMessage, 'تم الحفظ. سيظهر التحديث للزوار عند مزامنة الموقع.', 'success');
    toast('تم حفظ الصنف بنجاح.');
  } catch (error) {
    setMessage(saveMessage, error.message, 'error');
  } finally {
    button.disabled = false;
  }
});
$('#delete-product').addEventListener('click', async () => {
  if (!editingId || !confirm('هل تريد حذف هذا الصنف من الكتالوج؟')) return;
  const deleting = editingId;
  try {
    const result = await api(`/api/admin/products/${encodeURIComponent(deleting)}`, { method: 'DELETE' });
    catalog = result.catalog || await api('/api/admin/products');
    editingId = null;
    productForm.hidden = true;
    editorEmpty.hidden = false;
    $('#delete-product').hidden = true;
    renderList();
    toast('تم حذف الصنف.');
  } catch (error) { setMessage(saveMessage, error.message, 'error'); }
});

(async () => {
  try { await authenticate(); }
  catch { showLogin(); }
})();
