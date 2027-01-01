import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('al-baraka-order-v1');
    localStorage.removeItem('al-baraka-order-v2');
    localStorage.removeItem('al-baraka-receipt-counter-v1');
    localStorage.setItem('al-baraka-language', 'ar');
    localStorage.setItem('al-baraka-ambience-enabled', 'false');
    // Keep the smoke test deterministic and avoid downloading the 30-minute track.
    HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
  });
  await page.goto('/');
});

test('home page exposes the current product catalog and working product detail pages', async ({ page }) => {
  await expect(page.locator('#product-grid .product-card')).toHaveCount(12);
  await expect(page.locator('#product-grid .product-preview-label')).toHaveCount(0);
  await expect(page.locator('.catalog-preview-notice')).toHaveCount(0);
  await expect(page.locator('#featured')).toBeVisible();
  await expect(page.locator('#gallery')).toBeVisible();
  await expect(page.locator('#category-filters')).toBeVisible();
  await expect(page.locator('.catalog-tools-expanded')).toBeVisible();
  await expect(page.locator('.hours-note-row')).toContainText('متوفر على مدار اليوم');
  await expect(page.locator('.hours-note-row .hours-247')).toHaveText('24/7');
  await page.locator('#product-grid [data-product-detail="tortilla"]').click();
  await expect(page.locator('#product-page')).toBeVisible();
  await expect(page.locator('#product-page-heading')).toHaveText('خبز تورتيلا');
  await expect(page.locator('#product-page')).toContainText('₪8.00');
  await expect(page.locator('#product-page')).not.toContainText('للمعاينة فقط');
  await page.locator('#product-page [data-product-back]').first().click();
  await expect(page.locator('#product-page')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'الأسئلة الشائعة' })).toBeVisible();
  await page.locator('.faq-item summary').first().click();
  await expect(page.locator('.faq-item').first().locator('p')).toBeVisible();
  await expect(page.locator('#branch-map')).toHaveAttribute('title', /مخبز البركة/);
  await expect(page.locator('.developer-signature-kicker')).toHaveCount(0);
});

test('sound control sits beside the language switch and animates between play and pause states', async ({ page }) => {
  const button = page.locator('#ambience-toggle');
  await expect(button).toBeVisible();
  await expect(page.locator('.header-actions #ambience-toggle')).toHaveCount(1);
  await expect(page.locator('#language-toggle + #ambience-toggle')).toHaveCount(1);
  await expect(page.locator('.header-actions')).toHaveCSS('direction', 'ltr');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).toHaveClass(/is-playing/);
  await expect(button).toHaveClass(/is-transitioning/);
  await page.waitForTimeout(700);
  await expect(button).not.toHaveClass(/is-transitioning/);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(button).toHaveClass(/is-muted/);
});

test('language switch stays compact on mobile and full on desktop', async ({ page, isMobile }) => {
  const full = page.locator('.language-label-full');
  const short = page.locator('.language-label-short');
  if (isMobile) {
    await expect(full).toBeHidden();
    await expect(short).toBeVisible();
    await expect(short).toHaveText('EN');
    await page.locator('#language-toggle').click();
    await expect(short).toHaveText('AR');
    await page.locator('#language-toggle').click();
    await expect(short).toHaveText('EN');
  } else {
    await expect(full).toBeVisible();
    await expect(short).toBeHidden();
  }
});

test('introduction video retains its accessible click-to-play control', async ({ page }) => {
  const video = page.locator('#al-baraka-intro-video');
  const hero = page.locator('[data-intro-hero]');
  const frame = page.locator('[data-video-frame]');
  const playButton = page.locator('[data-video-play-toggle]');
  await expect(video).toBeAttached();
  await expect(hero).toHaveAttribute('data-intro-video-initialized', 'true');
  await expect(playButton).toBeVisible();
  await expect(frame).toHaveAttribute('aria-label', /فيديو مقدمة مخبز البركة/);
});
