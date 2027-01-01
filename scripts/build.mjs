import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'site');
const output = path.join(root, 'dist');

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });

const publicSiteUrl = (process.env.PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '');
if (publicSiteUrl) {
  let parsed;
  try { parsed = new URL(publicSiteUrl); }
  catch { throw new Error('PUBLIC_SITE_URL must be a valid absolute URL, e.g. https://example.com'); }
  if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error('PUBLIC_SITE_URL must use http or https.');
  if (parsed.pathname !== '/') throw new Error('PUBLIC_SITE_URL must be the site origin only, without a path.');
  const normalizedOrigin = parsed.origin;
  const indexPath = path.join(output, 'index.html');
  let html = await readFile(indexPath, 'utf8');
  const canonical = `${normalizedOrigin}${parsed.pathname === '/' ? '' : parsed.pathname}`;
  if (!/<link\s+rel=["']canonical["']/i.test(html)) html = html.replace('</head>', `  <link rel="canonical" href="${canonical}" />\n</head>`);
  html = html.replace(/(<link\s+rel=["']canonical["']\s+href=["'])[^"']*(["']\s*\/?\s*>)/i, `$1${canonical}$2`);
  if (!/<meta\s+property=["']og:url["']/i.test(html)) html = html.replace('</head>', `  <meta property="og:url" content="${canonical}" />\n</head>`);
  else html = html.replace(/(<meta\s+property=["']og:url["']\s+content=["'])[^"']*(["']\s*\/?\s*>)/i, `$1${canonical}$2`);
  html = html.replace(/(<meta property="og:image" content=")[^"]+(" \/>)/, `$1${normalizedOrigin}/images/hero/video-poster-clean.webp$2`);
  html = html.replace(/(<meta name="twitter:image" content=")[^"]+(" \/>)/, `$1${normalizedOrigin}/images/hero/video-poster-clean.webp$2`);
  await writeFile(indexPath, html);
  await writeFile(path.join(output, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${canonical}</loc></url></urlset>\n`);
  const robotsPath = path.join(output, 'robots.txt');
  await writeFile(robotsPath, `User-agent: *\nAllow: /\nSitemap: ${normalizedOrigin}/sitemap.xml\n`);
} else {
  console.log('PUBLIC_SITE_URL is not set: skipped canonical URL and absolute sitemap generation.');
}

console.log('تم تجهيز الموقع داخل dist/ بنجاح.');
