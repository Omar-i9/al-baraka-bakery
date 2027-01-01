# Al Baraka Bakery Website

المصدر الحالي: **V2.9.5**. ابدأ من `README_AR.md` لدليل التشغيل والصيانة والنشر، ومن `docs/OWNER_CONSOLE_SETUP_AR.md` لإعداد لوحة إدارة المنتجات على Cloudflare. يحافظ الإصدار على المنتجات الاثني عشر وأسمائها ووحداتها وأسعارها الحالية، وفيديو المقدمة والموسيقى، ويضيف صفحات منتجات قابلة للمشاركة ومفضلة وسجل تصفح محلياً وكتالوجاً حياً ولوحة إدارة خاصة.

الموقع ليس متجراً إلكترونياً: لا توجد حسابات عملاء أو مدفوعات أو توصيل أو Checkout. القائمة تساعد الزائر على تذكّر ما يريد الاطلاع عليه عند زيارة الفرع، ويمكن تنزيلها كصورة أو نسخها أو مشاركتها.

- واجهة الموقع وأصوله المنشورة: `site/`
- دليل الصور والفيديو: `docs/assets/`
- سجل التغييرات: `CHANGELOG_AR.md`
- مصادر الصور الخارجية: `IMAGE_SOURCES.md`
- Cloudflare Worker: `worker/`
- اختبارات الموقع وفحص تنظيم الملفات: `scripts/` و`tests/e2e/`

الأوامر الأساسية: `npm test` ثم `npm run build`.


## V2.9.5 refinement

- Added direct, shareable product routes with per-product metadata and a live sitemap.
- Added device-local favourites and recently viewed products, keyboard-accessible search suggestions, reading progress and back-to-top controls.
- Added a private Cloudflare-backed product console, a two-session cap, server-side PIN validation, Durable Object catalogue storage and private R2 image uploads.
- Reframed the basket as a visit list with image download as its primary action; no customer accounts, checkout, delivery or online ordering.
- Preserved all 12 product names, prices and units, plus the existing intro video and background music.

## V2.9.4 refinement

- Preserved all 12 current product names, units and prices while removing customer-facing preview warnings.
- Refined the featured-products layout and created a separate editorial product gallery.
- Updated bilingual storefront copy and consolidated design tokens; retained the existing intro video, background music, basket and thermal receipt flow.

## V2.9.3 refinement

- Restored the original editorial image from V2.8.4 with a local fallback.
- Positioned the ambient-audio control to the right of the language switch, with a transparent, integrated header treatment and a 30% target volume.
- Moved the FAQ location CTA below its description, updated the hero heading and opening-hours hierarchy, and refreshed the developer credit without a separate panel background.
- Cropped the video viewport to hide its baked lower-right logo and enlarged the stepped pixel corners; added a smaller mobile video encode and responsive editorial image sizing. The original video and poster are preserved, with a clean cropped poster and a smaller mobile encode.
