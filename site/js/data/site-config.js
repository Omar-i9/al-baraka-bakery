/**
 * إعدادات البركة المركزية
 * عدّل بيانات العلامة والفرع والتواصل والخريطة والأسعار والصور من هذا الملف.
 * لا يُخزّن الموقع رقم هاتف أو رقم WhatsApp؛ يختار الزائر جهة المحادثة داخل WhatsApp.
 */
const branchLocation = { latitude: 31.553712956102235, longitude: 35.083963690248396, zoom: 15 };
const mapCoordinates = `${branchLocation.latitude},${branchLocation.longitude}`;
const image = (path, remote) => ({ path, remote });

export const business = {
  name: 'البركة',
  englishName: 'Al Baraka',
  tagline: 'الخبز ع أصوله',
  city: 'الخليل',
  area: 'أبو كتيلة',
  hours: 'مفتوح على مدار الساعة',
  // Add confirmed bakery / oven photographs here when the owner supplies them.
  // Example: { id: 'oven', ar: 'الفرن', en: 'The oven', image: image('/images/gallery/oven.webp', 'https://...') }
  gallery: [],
  facebook: 'https://www.facebook.com/alaaaljabaree',
  location: branchLocation,
  mapEmbed: `https://maps.google.com/maps?q=${encodeURIComponent(mapCoordinates)}&z=${branchLocation.zoom}&output=embed`,
  mapLink: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapCoordinates)}`,
  currency: '₪',
  developer: { name: 'عمر', url: 'https://omar-i9.github.io/omar-i9/', role: 'مبرمج ومطور مواقع ويب وبرامج وتطبيقات متقدمة' }
};

export let categories = [
  { id: 'all', ar: 'الكل', en: 'All products' },
  { id: 'bread', ar: 'الخبز', en: 'Bread' },
  { id: 'local', ar: 'الخبز المحلي', en: 'Local bread' },
  { id: 'sweets', ar: 'الحلويات', en: 'Sweets' },
  { id: 'pastries', ar: 'المعجنات', en: 'Pastries' }
];

// Product names, units and prices are maintained as supplied. Replace image sources when the bakery photos arrive.
export let products = [
  { id:'tortilla', category:'bread', name:{ar:'خبز تورتيلا',en:'Tortilla Bread'}, description:{ar:'خبز رقيق مناسب للّف والسندويشات.',en:'Thin flatbread for wraps and sandwiches.'}, unit:{ar:'عبوة',en:'Pack'}, price:8, image:image('/images/products/bread/bread-placeholder.svg','https://images.unsplash.com/photo-1599232288126-7dbd2127db14?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200'), featured:true },
  { id:'whole-wheat', category:'bread', name:{ar:'خبز قمح',en:'Whole Wheat Bread'}, description:{ar:'خيار من الخبز المحضّر بدقيق القمح.',en:'A bread option made with wheat flour.'}, unit:{ar:'رغيف',en:'Loaf'}, price:5, image:image('/images/products/bread/bread-placeholder.svg','https://images.unsplash.com/photo-1693480532368-de842fb9dcf4?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200'), featured:true },
  { id:'white-bread', category:'bread', name:{ar:'خبز أبيض',en:'White Bread'}, description:{ar:'خبز يومي للاستخدامات المختلفة.',en:'Everyday bread for a range of uses.'}, unit:{ar:'رغيف',en:'Loaf'}, price:4, image:image('/images/products/bread/bread-placeholder.svg','https://images.unsplash.com/photo-1562099870-a3c3f2f3b44d?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200'), featured:true },
  { id:'pita', category:'bread', name:{ar:'خبز عربي',en:'Pita Bread'}, description:{ar:'خبز دائري مناسب للوجبات اليومية.',en:'Round bread for everyday meals.'}, unit:{ar:'ربطة',en:'Bundle'}, price:3, image:image('/images/products/bread/bread-placeholder.svg','https://images.unsplash.com/photo-1560336749-ad3058381e3f?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200') },
  { id:'taboon', category:'local', name:{ar:'خبز طابون',en:'Taboon Bread'}, description:{ar:'أحد أصناف الخبز المحلي.',en:'A traditional local bread option.'}, unit:{ar:'قطعة',en:'Piece'}, price:4, image:image('/images/products/bread/bread-placeholder.svg','https://images.unsplash.com/photo-1772758631635-38a71c3516de?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200') },
  { id:'kaak', category:'local', name:{ar:'كعك محلي',en:'Local Ka’ak'}, description:{ar:'كعك بطابع محلي ضمن تشكيلة المخبوزات.',en:'Local-style ka’ak from the bakery selection.'}, unit:{ar:'قطعة',en:'Piece'}, price:3, image:image('/images/products/bread/bread-placeholder.svg','https://images.unsplash.com/photo-1695298242998-6d0ad6a79a14?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200') },
  { id:'barazek', category:'sweets', name:{ar:'برازق',en:'Barazek'}, description:{ar:'قطع من البرازق بالسمسم.',en:'Sesame-coated Barazek biscuits.'}, unit:{ar:'علبة',en:'Box'}, price:12, image:image('/images/products/sweets/sweets-placeholder.svg','https://images.unsplash.com/photo-1765099271847-a05ae8e2cd0c?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200'), featured:true },
  { id:'maamoul', category:'sweets', name:{ar:'معمول',en:'Maamoul'}, description:{ar:'معمول بحشوة تقليدية.',en:'Traditional filled maamoul.'}, unit:{ar:'علبة',en:'Box'}, price:15, image:image('/images/products/sweets/sweets-placeholder.svg','https://images.unsplash.com/photo-1772729294786-7a264601887b?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200') },
  { id:'ghraybeh', category:'sweets', name:{ar:'غريبة',en:'Ghraybeh'}, description:{ar:'قطع غريبة ناعمة.',en:'Delicate, crumbly ghraybeh biscuits.'}, unit:{ar:'علبة',en:'Box'}, price:10, image:image('/images/products/sweets/sweets-placeholder.svg','https://images.unsplash.com/photo-1695298242998-6d0ad6a79a14?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200') },
  { id:'croissant', category:'pastries', name:{ar:'كرواسون',en:'Croissant'}, description:{ar:'قطعة مخبوزة بطبقات هشة.',en:'A flaky, layered pastry.'}, unit:{ar:'قطعة',en:'Piece'}, price:5, image:image('/images/products/pastries/pastries-placeholder.svg','https://images.unsplash.com/photo-1695298242998-6d0ad6a79a14?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200'), featured:true },
  { id:'sesame-rusks', category:'pastries', name:{ar:'قرشلة بالسمسم',en:'Sesame Rusks'}, description:{ar:'مخبوزات مقرمشة بالسمسم.',en:'Crunchy sesame-baked bites.'}, unit:{ar:'كيس',en:'Bag'}, price:8, image:image('/images/products/pastries/pastries-placeholder.svg','https://images.unsplash.com/photo-1599232288126-7dbd2127db14?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200') },
  { id:'assorted-sweets', category:'sweets', name:{ar:'حلويات مشكلة',en:'Mixed Sweets'}, description:{ar:'تشكيلة متنوعة من الحلويات.',en:'A mixed selection of sweets.'}, unit:{ar:'علبة',en:'Box'}, price:18, image:image('/images/products/sweets/sweets-placeholder.svg','https://images.unsplash.com/photo-1772729294786-7a264601887b?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=60&w=1200') }
];


/** Replace the public catalogue with the latest server snapshot. */
export function setCatalogData(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.products) || !Array.isArray(snapshot.categories)) return false;
  const ids = new Set();
  for (const product of snapshot.products) {
    if (!product || typeof product.id !== 'string' || ids.has(product.id)) return false;
    ids.add(product.id);
  }
  products = snapshot.products;
  categories = snapshot.categories;
  return true;
}
