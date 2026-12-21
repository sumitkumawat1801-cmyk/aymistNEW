import fs from 'node:fs';

const cache = new Map();

/**
 * Loads the catalog JSON file and caches it until its mtime changes,
 * so edits to data/products.json (e.g. updating prices) take effect immediately.
 */
export function loadCatalog(dataFile) {
  const stat = fs.statSync(dataFile);
  const cached = cache.get(dataFile);
  if (cached && cached.mtimeMs === stat.mtimeMs) {
    return cached.data;
  }

  const raw = fs.readFileSync(dataFile, 'utf8');
  const parsed = JSON.parse(raw);

  if (!parsed || !parsed.store || !Array.isArray(parsed.products)) {
    throw new Error('Invalid catalog format: expected { store, products[] }');
  }

  cache.set(dataFile, { mtimeMs: stat.mtimeMs, data: parsed });
  return parsed;
}

export function getCategories(catalog) {
  const seen = new Set();
  const categories = [];
  for (const product of catalog.products) {
    if (product.cat && !seen.has(product.cat)) {
      seen.add(product.cat);
      categories.push(product.cat);
    }
  }
  return categories;
}

export function filterProducts(catalog, { category = '', q = '' } = {}) {
  const normalizedCat = category.trim();
  const query = q.trim().toLowerCase();

  return catalog.products.filter((product) => {
    const matchesCategory =
      !normalizedCat || normalizedCat === 'All' || product.cat === normalizedCat;
    if (!matchesCategory) return false;
    if (!query) return true;
    const haystack = `${product.name} ${product.cat} ${product.short || ''} ${product.info || ''}`.toLowerCase();
    return haystack.includes(query);
  });
}

export function findProductById(catalog, id) {
  return catalog.products.find((product) => product.id === id) || null;
}

export function formatMoney(price, symbol = '₹') {
  return price > 0 ? `${symbol}${price}` : 'Price on request';
}

/**
 * Validates requested order items against the authoritative server catalog
 * and builds a pre-filled WhatsApp order URL.
 */
export function buildWhatsAppOrder(catalog, payload = {}) {
  const { items, name = '', address = '' } = payload;

  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error('Cart must contain at least one item.');
    err.statusCode = 400;
    throw err;
  }

  const symbol = catalog.store.currencySymbol || '₹';
  const normalizedItems = [];

  for (const entry of items) {
    if (!entry || typeof entry.id !== 'string') {
      const err = new Error('Each item must include a valid product id.');
      err.statusCode = 400;
      throw err;
    }
    const qty = Number(entry.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
      const err = new Error(`Invalid quantity for product "${entry.id}".`);
      err.statusCode = 400;
      throw err;
    }
    const product = findProductById(catalog, entry.id);
    if (!product) {
      const err = new Error(`Product not found: "${entry.id}".`);
      err.statusCode = 404;
      throw err;
    }

    normalizedItems.push({
      id: product.id,
      name: product.name,
      qty,
      unitPrice: Number(product.price) || 0,
      lineTotal: (Number(product.price) || 0) * qty,
    });
  }

  const allPriced = normalizedItems.every((item) => item.unitPrice > 0);
  const total = allPriced
    ? normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0)
    : null;

  const lines = [
    `Hello ${catalog.store.name}, mujhe yeh order karna hai:`,
    ...normalizedItems.map((item) => `• ${item.name} × ${item.qty}`),
  ];

  if (total !== null) {
    lines.push(`Total: ${symbol}${total}`);
  }

  const cleanName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
  const cleanAddress = typeof address === 'string' ? address.trim().slice(0, 300) : '';

  lines.push('');
  lines.push(`Name:${cleanName ? ' ' + cleanName : ''}`);
  lines.push(`Delivery address:${cleanAddress ? ' ' + cleanAddress : ''}`);

  const message = lines.join('\n');
  const whatsappNumber = String(catalog.store.whatsappNumber || '').replace(/\D/g, '');
  const url = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;

  return {
    items: normalizedItems,
    total,
    currency: catalog.store.currency || 'INR',
    currencySymbol: symbol,
    message,
    url,
  };
}
