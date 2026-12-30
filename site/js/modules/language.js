import { copy } from '../data/translations.js';

export let currentLanguage = localStorage.getItem('al-baraka-language') === 'en' ? 'en' : 'ar';

export function applyLanguage(language) {
  currentLanguage = language === 'en' ? 'en' : 'ar';
  const strings = copy[currentLanguage];
  document.documentElement.lang = currentLanguage;
  document.documentElement.dir = currentLanguage === 'ar' ? 'rtl' : 'ltr';
  document.body.classList.toggle('lang-en', currentLanguage === 'en');
  const languageToggle = document.querySelector('#language-toggle');
  const shortLanguageLabel = languageToggle?.querySelector('.language-label-short');
  if (shortLanguageLabel) shortLanguageLabel.textContent = currentLanguage === 'ar' ? 'EN' : 'AR';
  if (languageToggle) languageToggle.setAttribute('aria-label', currentLanguage === 'ar' ? 'التبديل إلى الإنجليزية' : 'Switch language to Arabic');
  document.title = currentLanguage === 'ar' ? 'البركة | الخليل – أبو كتيلة' : 'Al Baraka | Hebron – Abu Quteila';
  const description = document.querySelector('meta[name="description"]');
  const localizedDescription = currentLanguage === 'ar'
    ? 'مخبز البركة في أبو كتيلة – الخليل. اكتشفوا تشكيلة الخبز والمخبوزات والحلويات، وتعرّفوا على أسعار المنتجات ومعلومات الفرع.'
    : 'Al Baraka Bakery in Abu Quteila, Hebron. Explore breads, baked goods and sweets, view product prices and find the branch.';
  if (description) description.content = localizedDescription;
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', localizedDescription);
  document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', localizedDescription);
  document.querySelector('meta[property="og:locale"]')?.setAttribute('content', currentLanguage === 'ar' ? 'ar_PS' : 'en_US');
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', document.title);
  document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', document.title);
  document.querySelectorAll('[data-i18n]').forEach(element => {
    const key = element.dataset.i18n;
    if (strings[key] !== undefined) element.textContent = strings[key];
  });
  document.querySelectorAll('[data-i18n-multiline]').forEach(element => {
    const key = element.dataset.i18nMultiline;
    if (strings[key] !== undefined) element.textContent = strings[key];
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
    const key = element.dataset.i18nPlaceholder;
    if (strings[key] !== undefined) element.setAttribute('placeholder', strings[key]);
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach(element => {
    const key = element.dataset.i18nAriaLabel;
    if (strings[key] !== undefined) element.setAttribute('aria-label', strings[key]);
  });
  document.querySelectorAll('[data-brand-ar]').forEach(el => el.textContent = currentLanguage === 'ar' ? 'البركة' : 'Al Baraka');
  document.querySelectorAll('[data-brand-en]').forEach(el => el.textContent = currentLanguage === 'ar' ? 'AL BARAKA' : 'HEBRON · PALESTINE');
  document.querySelectorAll('[data-brand-tagline]').forEach(el => el.textContent = currentLanguage === 'ar' ? 'البركة · الخليل – أبو كتيلة' : 'Al Baraka · Hebron – Abu Quteila');
  localStorage.setItem('al-baraka-language', currentLanguage);
  return currentLanguage;
}
