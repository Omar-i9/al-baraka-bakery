const DEFAULT_FAVORITES_KEY = 'al-baraka-favorites-v1';
const DEFAULT_RECENT_KEY = 'al-baraka-recent-v1';

function readIds(storage, key, maxItems = Infinity) {
  try {
    const raw = JSON.parse(storage?.getItem(key) || '[]');
    if (!Array.isArray(raw)) return [];
    return [...new Set(raw.filter(value => typeof value === 'string' && value.length > 0))].slice(0, maxItems);
  } catch {
    return [];
  }
}

function writeIds(storage, key, values) {
  try { storage?.setItem(key, JSON.stringify(values)); return true; }
  catch { return false; }
}

export function createProductMemory(storage = globalThis.localStorage, options = {}) {
  const favoritesKey = options.favoritesKey || DEFAULT_FAVORITES_KEY;
  const recentKey = options.recentKey || DEFAULT_RECENT_KEY;
  const maxRecent = Math.max(1, Math.min(30, Number(options.maxRecent) || 8));
  const isValidProduct = typeof options.isValidProduct === 'function' ? options.isValidProduct : () => true;
  let favorites = readIds(storage, favoritesKey).filter(isValidProduct);
  let recentlyViewed = readIds(storage, recentKey, maxRecent).filter(isValidProduct);
  writeIds(storage, favoritesKey, favorites);
  writeIds(storage, recentKey, recentlyViewed);

  return {
    getFavorites() { return [...favorites]; },
    isFavorite(id) { return favorites.includes(id); },
    toggleFavorite(id) {
      if (!isValidProduct(id)) return false;
      const existing = favorites.indexOf(id);
      if (existing >= 0) favorites.splice(existing, 1);
      else favorites.unshift(id);
      writeIds(storage, favoritesKey, favorites);
      return existing < 0;
    },
    removeFavorite(id) {
      const next = favorites.filter(value => value !== id);
      if (next.length === favorites.length) return false;
      favorites = next;
      writeIds(storage, favoritesKey, favorites);
      return true;
    },
    clearFavorites() { favorites = []; writeIds(storage, favoritesKey, favorites); },
    prune(validIds) {
      const allowed = validIds instanceof Set ? validIds : new Set(validIds || []);
      const nextFavorites = favorites.filter(id => allowed.has(id));
      const nextRecent = recentlyViewed.filter(id => allowed.has(id));
      const changed = nextFavorites.length !== favorites.length || nextRecent.length !== recentlyViewed.length;
      favorites = nextFavorites;
      recentlyViewed = nextRecent;
      if (changed) { writeIds(storage, favoritesKey, favorites); writeIds(storage, recentKey, recentlyViewed); }
      return changed;
    },
    getRecentlyViewed() { return [...recentlyViewed]; },
    rememberViewed(id) {
      if (!isValidProduct(id)) return false;
      recentlyViewed = [id, ...recentlyViewed.filter(value => value !== id)].slice(0, maxRecent);
      writeIds(storage, recentKey, recentlyViewed);
      return true;
    },
    clearRecentlyViewed() { recentlyViewed = []; writeIds(storage, recentKey, recentlyViewed); }
  };
}

let browserStorage = null;
try { browserStorage = globalThis.localStorage; } catch { /* Storage can be disabled by browser privacy settings. */ }
export const productMemory = createProductMemory(browserStorage);
