import { business } from '../data/business.js';
import { products } from '../data/products.js';
import { copy } from '../data/translations.js';
import { formatQuantity, lineTotal } from './quantities.js';
import { money } from './order-message.js';

const COUNTER_KEY = 'al-baraka-receipt-counter-v1';
const RECEIPT_WIDTH = 640;
const MAX_RECEIPT_HEIGHT = 1480;
const MEMORY_COUNTERS = { orders: 0, images: 0 };

function readCounters() {
  try {
    const parsed = JSON.parse(localStorage.getItem(COUNTER_KEY) || 'null');
    return {
      orders: Number.isSafeInteger(parsed?.orders) && parsed.orders >= 0 ? parsed.orders : MEMORY_COUNTERS.orders,
      images: Number.isSafeInteger(parsed?.images) && parsed.images >= 0 ? parsed.images : MEMORY_COUNTERS.images
    };
  } catch {
    return { ...MEMORY_COUNTERS };
  }
}

function writeCounters(counters) {
  MEMORY_COUNTERS.orders = counters.orders;
  MEMORY_COUNTERS.images = counters.images;
  try {
    localStorage.setItem(COUNTER_KEY, JSON.stringify(counters));
  } catch {
    // The current page can still produce receipts; persistent numbering is best-effort.
  }
}

function serial(prefix, value) {
  return `${prefix}-${String(value).padStart(6, '0')}`;
}

function setFont(ctx, size, weight = 500) {
  ctx.font = `${weight} ${size}px Alexandria, Tahoma, Arial, sans-serif`;
}

function splitLongWord(ctx, word, maxWidth) {
  const parts = [];
  let part = '';
  for (const char of word) {
    const candidate = part + char;
    if (part && ctx.measureText(candidate).width > maxWidth) {
      parts.push(part);
      part = char;
    } else part = candidate;
  }
  if (part) parts.push(part);
  return parts;
}

function wrapText(ctx, value, maxWidth) {
  const normalized = String(value ?? '').trim();
  if (!normalized) return [];
  const words = normalized.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const segments = ctx.measureText(word).width > maxWidth ? splitLongWord(ctx, word, maxWidth) : [word];
    for (const segment of segments) {
      const candidate = line ? `${line} ${segment}` : segment;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = segment;
      } else line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function direction(language) {
  return language === 'ar' ? 'rtl' : 'ltr';
}

function alignText(ctx, language, x, y, text, options = {}) {
  const rtl = direction(language) === 'rtl';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = options.align || (rtl ? 'right' : 'left');
  ctx.fillStyle = options.color || '#171512';
  if (options.fontSize) setFont(ctx, options.fontSize, options.weight || 500);
  ctx.fillText(String(text), x, y, options.maxWidth || undefined);
}

function centeredText(ctx, y, text, fontSize, weight = 500, color = '#171512', language = 'ar') {
  ctx.direction = direction(language);
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  setFont(ctx, fontSize, weight);
  ctx.fillText(String(text), RECEIPT_WIDTH / 2, y);
}

function drawRule(ctx, y, dotted = true) {
  ctx.save();
  ctx.strokeStyle = '#35312b';
  ctx.lineWidth = 2;
  ctx.setLineDash(dotted ? [3, 7] : []);
  ctx.beginPath();
  ctx.moveTo(42, y);
  ctx.lineTo(RECEIPT_WIDTH - 42, y);
  ctx.stroke();
  ctx.restore();
}

function formatDate(language, date = new Date()) {
  const locale = language === 'ar' ? 'ar-PS' : 'en-GB';
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: true
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function productRows(entries, ctx, language, fontSize) {
  const rows = [];
  const nameSize = fontSize;
  const detailSize = Math.max(14, fontSize - 4);
  const nameWidth = 420;
  for (const [id, quantity] of entries) {
    const product = products.find(item => item.id === id);
    if (!product || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1) continue;
    setFont(ctx, nameSize, 700);
    const nameLines = wrapText(ctx, product.name[language] || product.name.ar, nameWidth);
    const safeNameLines = nameLines.slice(0, 4);
    setFont(ctx, detailSize, 500);
    const detail = `${formatQuantity(product, quantity, language)} × ${money(product.price)} / ${product.unit[language] || product.unit.ar}`;
    const detailLines = wrapText(ctx, detail, 520).slice(0, 2);
    const height = Math.max(86, safeNameLines.length * Math.round(nameSize * 1.42) + detailLines.length * Math.round(detailSize * 1.35) + 35);
    rows.push({ product, quantity, nameLines: safeNameLines, detailLines, height, total: lineTotal(product, quantity) });
  }
  return rows;
}

function splitRows(rows, noteLineCount, fontSize) {
  const notesReserve = noteLineCount ? 43 + Math.min(noteLineCount, 5) * 26 : 0;
  const available = MAX_RECEIPT_HEIGHT - 632 - notesReserve;
  const pages = [];
  let page = [];
  let used = 0;
  for (const row of rows) {
    if (page.length && used + row.height > available) {
      pages.push(page);
      page = [];
      used = 0;
    }
    page.push(row);
    used += row.height;
  }
  if (page.length) pages.push(page);
  return pages.length ? pages : [[]];
}

function chooseLayout(entries, notes, language) {
  const probe = document.createElement('canvas').getContext('2d');
  const fonts = [24, 22, 20, 18, 16];
  const noteFontSize = 17;
  setFont(probe, noteFontSize, 500);
  const noteLines = wrapText(probe, notes, 535);
  const pagesForNotes = noteLines.length > 5 ? Math.ceil((noteLines.length - 5) / 7) : 0;
  let best = null;
  for (const fontSize of fonts) {
    const rows = productRows(entries, probe, language, fontSize);
    const pages = splitRows(rows, noteLines.length, fontSize);
    const candidate = { fontSize, rows, pages, noteLines, noteFontSize, pagesForNotes };
    if (!best || pages.length < best.pages.length || (pages.length === best.pages.length && fontSize < best.fontSize)) {
      best = candidate;
    }
    // First try every readable font size. Use one page when it can fit; otherwise
    // retain the smallest readable size and split cleanly into separate receipts.
    if (pages.length === 1) return candidate;
  }
  return best;
}

function drawHeader(ctx, meta, language) {
  const t = copy[language] || copy.ar;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, RECEIPT_WIDTH, MAX_RECEIPT_HEIGHT);
  centeredText(ctx, 68, language === 'ar' ? 'مخبز البركة' : 'AL BARAKA BAKERY', 33, 800, '#171512', language);
  centeredText(ctx, 103, language === 'ar' ? business.tagline : 'Fresh bakery selection', 18, 600, '#44403a', language);
  centeredText(ctx, 140, language === 'ar' ? 'قائمة البركة' : 'THERMAL RECEIPT', 14, 700, '#55504a', language);
  drawRule(ctx, 166, false);
  centeredText(ctx, 207, `${t.receiptOrderId}: ${meta.orderId}`, 18, 700, '#171512', language);
  centeredText(ctx, 239, `${t.receiptImageId}: ${meta.imageId}`, 16, 600, '#171512', language);
  centeredText(ctx, 270, `${t.receiptPage}: ${meta.page}/${meta.totalPages}`, 16, 600, '#171512', language);
  centeredText(ctx, 299, formatDate(language, meta.createdAt), 15, 500, '#48433c', language);
  drawRule(ctx, 326);
}

function drawItemRows(ctx, rows, language, fontSize, startY) {
  const rtl = direction(language) === 'rtl';
  const right = rtl ? RECEIPT_WIDTH - 44 : 44;
  const left = rtl ? 44 : RECEIPT_WIDTH - 44;
  let y = startY;
  for (const row of rows) {
    setFont(ctx, fontSize, 700);
    row.nameLines.forEach((line, index) => {
      alignText(ctx, language, right, y + index * Math.round(fontSize * 1.42), line, { fontSize, weight: 700, maxWidth: 430 });
    });
    const detailsTop = y + row.nameLines.length * Math.round(fontSize * 1.42) + 4;
    setFont(ctx, Math.max(14, fontSize - 4), 500);
    row.detailLines.forEach((line, index) => {
      alignText(ctx, language, right, detailsTop + index * 23, line, { fontSize: Math.max(14, fontSize - 4), weight: 500, color: '#37332e', maxWidth: 500 });
    });
    alignText(ctx, language, left, y + 3, money(row.total), { align: rtl ? 'left' : 'right', fontSize: fontSize, weight: 700 });
    y += row.height;
    drawRule(ctx, y - 10);
  }
  return y;
}

function drawNotes(ctx, noteLines, language, startY, fontSize = 17) {
  if (!noteLines.length) return startY;
  let y = startY + 12;
  const label = copy[language].orderNotesLabel;
  alignText(ctx, language, RECEIPT_WIDTH - 44, y, `${label}:`, { fontSize: 18, weight: 800 });
  y += 31;
  for (const line of noteLines) {
    alignText(ctx, language, RECEIPT_WIDTH - 44, y, line, { fontSize, weight: 500, maxWidth: 535 });
    y += Math.round(fontSize * 1.55);
  }
  return y;
}

function drawTotals(ctx, total, language, startY, continued = false) {
  let y = startY + 15;
  drawRule(ctx, y);
  y += 40;
  const label = copy[language].cartTotal;
  const rtl = direction(language) === 'rtl';
  alignText(ctx, language, rtl ? RECEIPT_WIDTH - 44 : 44, y, label, { fontSize: 22, weight: 800 });
  alignText(ctx, language, rtl ? 44 : RECEIPT_WIDTH - 44, y, money(total), { align: rtl ? 'left' : 'right', fontSize: 25, weight: 800 });
  y += 46;
  if (continued) {
    centeredText(ctx, y, copy[language].receiptContinued, 15, 700, '#44403a', language);
    y += 28;
  }
  return y;
}

function drawFooter(ctx, language, startY) {
  let y = startY + 24;
  drawRule(ctx, y);
  y += 35;
  centeredText(ctx, y, copy[language].receiptFooterText, 14, 700, '#403b35', language);
  y += 27;
  centeredText(ctx, y, `${business.city} · ${business.area}`, 14, 500, '#55504a', language);
  y += 25;
  return y + 22;
}

function drawPage({ rows, noteLines = [], meta, language, fontSize, total, notesOnly = false }) {
  const headerHeight = 326;
  const itemRowsHeight = rows.reduce((sum, row) => sum + row.height, 0);
  const noteHeight = noteLines.length ? 55 + noteLines.length * 27 : 0;
  const contentHeight = notesOnly ? 100 + noteHeight : itemRowsHeight + 45 + (meta.isFinalItemsPage ? 120 + noteHeight : 70);
  const estimatedHeight = Math.min(MAX_RECEIPT_HEIGHT, headerHeight + contentHeight + 160);
  const canvas = document.createElement('canvas');
  canvas.width = RECEIPT_WIDTH;
  canvas.height = Math.max(700, estimatedHeight);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawHeader(ctx, meta, language);
  let y = headerHeight + 40;
  if (notesOnly) {
    centeredText(ctx, y, copy[language].receiptNotesAppendix, 22, 800, '#171512', language);
    y += 48;
    y = drawNotes(ctx, noteLines, language, y, 17);
  } else {
    y = drawItemRows(ctx, rows, language, fontSize, y);
    if (meta.isFinalItemsPage) {
      y = drawTotals(ctx, total, language, y, false);
      y = drawNotes(ctx, noteLines, language, y, 17);
    } else {
      y += 20;
      centeredText(ctx, y, copy[language].receiptContinued, 16, 700, '#44403a', language);
      y += 35;
    }
  }
  y = drawFooter(ctx, language, y);
  if (y > canvas.height) {
    const expanded = document.createElement('canvas');
    expanded.width = RECEIPT_WIDTH;
    expanded.height = Math.min(MAX_RECEIPT_HEIGHT, y + 25);
    const expandedCtx = expanded.getContext('2d');
    expandedCtx.drawImage(canvas, 0, 0);
    return expanded;
  }
  return canvas;
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('تعذر تجهيز صورة الإيصال.')), 'image/png');
  });
}

export async function createReceiptImageSet({ items, notes = '', language = 'ar' }) {
  const entries = items instanceof Map ? [...items.entries()] : Object.entries(items || {});
  const validEntries = entries.filter(([id, quantity]) => products.some(product => product.id === id) && Number.isSafeInteger(Number(quantity)) && Number(quantity) > 0);
  if (!validEntries.length) throw new Error(copy[language].emptyCart);

  if (document.fonts?.ready) await document.fonts.ready;
  const layout = chooseLayout(validEntries, String(notes || ''), language);
  const itemPages = layout.pages.map((rows, index) => ({
    rows,
    noteLines: index === layout.pages.length - 1 ? layout.noteLines.slice(0, 5) : [],
    isFinalItemsPage: index === layout.pages.length - 1,
    notesOnly: false
  }));
  const remainingNotes = layout.noteLines.slice(5);
  const notePages = [];
  for (let index = 0; index < remainingNotes.length; index += 7) {
    notePages.push({ rows: [], noteLines: remainingNotes.slice(index, index + 7), notesOnly: true, isFinalItemsPage: false });
  }
  const pages = [...itemPages, ...notePages];
  const counters = readCounters();
  const orderNumber = counters.orders + 1;
  const imageStart = counters.images + 1;
  const orderId = serial('LIST', orderNumber);
  const createdAt = new Date();
  const total = validEntries.reduce((sum, [id, quantity]) => {
    const product = products.find(item => item.id === id);
    return sum + lineTotal(product, Number(quantity));
  }, 0);

  const receipts = [];
  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index];
    const imageId = serial('IMG', imageStart + index);
    const canvas = drawPage({
      ...page,
      meta: { orderId, imageId, page: index + 1, totalPages: pages.length, createdAt, isFinalItemsPage: page.isFinalItemsPage },
      language,
      fontSize: layout.fontSize,
      total
    });
    const blob = await canvasToBlob(canvas);
    receipts.push({
      id: imageId,
      orderId,
      page: index + 1,
      totalPages: pages.length,
      blob,
      dataUrl: canvas.toDataURL('image/png'),
      filename: `${imageId}-${orderId}.png`
    });
  }

  writeCounters({ orders: orderNumber, images: counters.images + receipts.length });
  return receipts;
}

export function getReceiptCounters() {
  return readCounters();
}
