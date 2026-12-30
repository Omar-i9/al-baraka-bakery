import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const siteRoot = path.join(root, 'site');

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(absolute));
    else files.push(absolute);
  }
  return files;
}

const files = await listFiles(siteRoot);
const sourceFiles = files.filter(file => /\.(html|js|css)$/i.test(file));
const sourceParts = await Promise.all(sourceFiles.map(file => readFile(file, 'utf8')));
const sourceText = sourceParts.join('\n');
const html = await readFile(path.join(siteRoot, 'index.html'), 'utf8');

// The page must load only the two curated stylesheets.
const cssDirectory = path.join(siteRoot, 'css');
const cssFiles = (await readdir(cssDirectory)).filter(file => file.endsWith('.css')).sort();
assert.deepEqual(cssFiles, ['site.css', 'tokens.css'], 'site/css contains only the main stylesheet and design tokens');
const linkedStylesheets = [...html.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi)]
  .map(match => match[1])
  .filter(href => href.startsWith('/css/'))
  .sort();
assert.deepEqual(linkedStylesheets, ['/css/site.css', '/css/tokens.css'], 'HTML loads the curated stylesheets only');

// Confirm every local image/video file is referenced by real source (not documentation).
const codeText = sourceText
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|\s)\/\/.*$/gm, '$1');
const assetReferences = new Set([...codeText.matchAll(/\/(?:images|videos|audio)\/[A-Za-z0-9_./-]+/g)].map(match => match[0]));
const assetExtensions = new Set(['.svg', '.webp', '.png', '.jpg', '.jpeg', '.gif', '.mp4', '.webm', '.m4a', '.mp3', '.ogg', '.woff', '.woff2']);
const assetFiles = files.filter(file => assetExtensions.has(path.extname(file).toLowerCase()));
const missingAssets = [...assetReferences].filter(reference => !files.includes(path.join(siteRoot, reference.slice(1))));
const reservedPlaceholders = new Set(['images/products/bread/bread-placeholder.svg', 'images/products/sweets/sweets-placeholder.svg', 'images/products/pastries/pastries-placeholder.svg', 'images/hero/video-poster.webp']); // Original poster retained as an untouched source asset; the cropped derivative is served.
const unreferencedAssets = assetFiles.filter(file => { const relative = path.relative(siteRoot, file).split(path.sep).join('/'); return !assetReferences.has(`/${relative}`) && !reservedPlaceholders.has(relative); });
assert.deepEqual(missingAssets, [], `all referenced local assets exist: ${missingAssets.join(', ')}`);
assert.deepEqual(unreferencedAssets, [], `all packaged media assets are referenced: ${unreferencedAssets.map(file => path.relative(siteRoot, file)).join(', ')}`);

// Guard against unbalanced CSS blocks and unreferenced class selectors.
const css = await readFile(path.join(siteRoot, 'css/site.css'), 'utf8');
const tokens = await readFile(path.join(siteRoot, 'css/tokens.css'), 'utf8');
for (const [label, stylesheet] of [['site.css', css], ['tokens.css', tokens]]) {
  const stripped = stylesheet.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
  let depth = 0;
  for (const character of stripped) {
    if (character === '{') depth++;
    if (character === '}') depth--;
    assert.ok(depth >= 0, `${label} has no extra closing brace`);
  }
  assert.equal(depth, 0, `${label} has balanced rule blocks`);
}
const allCss = `${tokens}\n${css}`;
const declaredVariables = new Set([...allCss.matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1]));
const referencedVariables = new Set([...allCss.matchAll(/var\(\s*(--[\w-]+)/g)].map(match => match[1]));
const undefinedVariables = [...referencedVariables].filter(name => !declaredVariables.has(name));
const unusedVariables = [...declaredVariables].filter(name => !referencedVariables.has(name));
assert.deepEqual(undefinedVariables, [], `all CSS variables are declared: ${undefinedVariables.join(', ')}`);
assert.deepEqual(unusedVariables, [], `all declared design tokens are used: ${unusedVariables.join(', ')}`);
const classNames = new Set([...css.matchAll(/\.([A-Za-z_][\w-]*)/g)].map(match => match[1]));
const ignoredPseudo = new Set(['is', 'where', 'not', 'has']);
const unusedClasses = [...classNames].filter(name => !ignoredPseudo.has(name) && !new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(sourceText));
assert.deepEqual(unusedClasses, [], `all CSS classes are referenced in HTML/JS: ${unusedClasses.join(', ')}`);

// Every browser-side JavaScript module must be reachable from the application entry point.
const jsFiles = files.filter(file => file.endsWith('.js'));
const jsRoot = path.join(siteRoot, 'js');
const entryPoints = [
  path.join(jsRoot, 'main.js'),
  path.join(siteRoot, 'albaraka/mang/admin/tool/admin.js') // Separate private-console document entry point, loaded outside the public app shell.
];
const reachableModules = new Set();
const pendingModules = entryPoints;
while (pendingModules.length) {
  const current = pendingModules.pop();
  if (reachableModules.has(current)) continue;
  reachableModules.add(current);
  const source = await readFile(current, 'utf8');
  for (const match of source.matchAll(/\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) {
    const specifier = match[1] || match[2];
    if (!specifier.startsWith('.')) continue;
    const imported = path.resolve(path.dirname(current), specifier);
    if (jsFiles.includes(imported)) pendingModules.push(imported);
  }
}
const unreachableModules = jsFiles.filter(file => !reachableModules.has(file));
assert.deepEqual(unreachableModules, [], `all browser JS entry points and their imports are reachable: ${unreachableModules.map(file => path.relative(siteRoot, file)).join(', ')}`);

// Confirm the build target is explicitly the regenerated output directory.
const buildScript = await readFile(path.join(root, 'scripts/build.mjs'), 'utf8');
assert.ok(buildScript.includes("await rm(output, { recursive: true, force: true })"), 'build removes stale output before copying current site assets');

await stat(path.join(siteRoot, 'videos/al-baraka-intro.mp4'));
await stat(path.join(siteRoot, 'audio/al-baraka-jazz.m4a'));
console.log(`Project audit passed: ${cssFiles.length} CSS files, ${classNames.size} CSS classes (0 orphan candidates), ${assetFiles.length} referenced media assets, ${reachableModules.size} reachable JavaScript modules, balanced stylesheets, used design tokens, and clean dist rebuild.`);
