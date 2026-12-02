import { CATEGORIES } from '../src/data/mockData.ts';
import { STORE_POLICIES } from '../src/data/policies.ts';
import { db, getAllProductsFromDb, getProductByIdFromDb } from './db.mjs';

function sanitizeString(val, maxLen = 120) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

const MULTILINGUAL_SYNONYMS = {
  chawal: 'rice',
  akki: 'rice',
  rice: 'rice',
  doodh: 'milk',
  haalu: 'milk',
  halu: 'milk',
  milk: 'milk',
  seb: 'apple',
  sebu: 'apple',
  apple: 'apple',
  apples: 'apple',
  kela: 'banana',
  balehannu: 'banana',
  banana: 'banana',
  bananas: 'banana',
  aalu: 'potato',
  aloo: 'potato',
  batate: 'potato',
  pyaaz: 'onion',
  pyaz: 'onion',
  eerulli: 'onion',
  tamatar: 'tomato',
  tomatoes: 'tomato',
  tel: 'oil',
  enne: 'oil',
  oil: 'oil',
  oils: 'oil',
  ghee: 'ghee',
  tuppa: 'ghee',
  atta: 'atta',
  godhi: 'atta',
  dal: 'dal',
  bele: 'dal',
  paneer: 'paneer',
  biscuit: 'cookies',
  biscuits: 'cookies',
  chai: 'tea',
  coffee: 'coffee',
  kaapi: 'coffee',
  anda: 'eggs',
  motte: 'eggs',
  eggs: 'eggs',
  bread: 'bread',
  sabzi: 'vegetables',
  tarkari: 'vegetables',
  vegetables: 'vegetables',
  phal: 'fruits',
  hannu: 'fruits',
  fruits: 'fruits',
  dahi: 'milk',
  mosaru: 'milk',
};

function expandTokens(q) {
  const tokens = q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return tokens.map((t) => MULTILINGUAL_SYNONYMS[t] || t);
}

export function searchProducts({ query = '', category = '', maxPrice = null, limit = 6 } = {}) {
  const allProducts = getAllProductsFromDb();
  const q = sanitizeString(query, 100).toLowerCase();
  const cat = sanitizeString(category, 80).toLowerCase();
  const cap = typeof maxPrice === 'number' && maxPrice > 0 ? maxPrice : null;
  const maxItems = Math.min(Math.max(Number(limit) || 6, 1), 12);

  const tokens = expandTokens(q);

  let matches = allProducts.filter((p) => {
    if (cat) {
      const catMatch =
        p.categoryName.toLowerCase().includes(cat) ||
        p.categorySlug.toLowerCase().includes(cat) ||
        p.subCategory.toLowerCase().includes(cat);
      if (!catMatch) return false;
    }
    if (cap !== null) {
      const minVarPrice = Math.min(...p.variants.map((v) => v.price));
      if (minVarPrice > cap) return false;
    }
    if (tokens.length === 0) return true;
    const hay = [
      p.name,
      p.brand,
      p.categoryName,
      p.subCategory,
      p.description,
      ...(p.keywords || []),
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every((token) => hay.includes(token));
  });

  if (cap !== null) {
    matches = matches.sort((a, b) => a.variants[0].price - b.variants[0].price);
  }

  // If no exact match (e.g., apples under 100), suggest real available alternatives
  let alternatives = [];
  if (matches.length === 0 && (tokens.length > 0 || cap !== null)) {
    const withoutCap = allProducts.filter((p) => {
      if (tokens.length === 0) return true;
      const hay = [p.name, p.brand, p.categoryName, p.subCategory, ...(p.keywords || [])]
        .join(' ')
        .toLowerCase();
      return tokens.some((t) => hay.includes(t));
    });

    const underCapInCat =
      cap !== null
        ? allProducts.filter((p) => {
            const minP = Math.min(...p.variants.map((v) => v.price));
            if (minP > cap) return false;
            if (!cat) return true;
            return (
              p.categoryName.toLowerCase().includes(cat) ||
              p.categorySlug.toLowerCase().includes(cat)
            );
          }).sort((a, b) => a.variants[0].price - b.variants[0].price)
        : [];

    const combined = [...withoutCap, ...underCapInCat];
    const seen = new Set();
    for (const item of combined) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        alternatives.push(formatProductForAssistant(item));
      }
      if (alternatives.length >= 4) break;
    }
  }

  return {
    totalMatches: matches.length,
    products: matches.slice(0, maxItems).map(formatProductForAssistant),
    alternatives,
  };
}

export function recommendForBudget({ goal = 'groceries', maxBudgetInr = 200 } = {}) {
  const budget = Math.max(20, Math.min(5000, Number(maxBudgetInr) || 200));
  const g = sanitizeString(goal, 80).toLowerCase();

  let candidates = getAllProductsFromDb().filter((p) => p.inStock !== false);
  if (g.includes('breakfast') || g.includes('morning')) {
    candidates = candidates.filter(
      (p) =>
        p.categorySlug === 'bakery-cakes-dairy' ||
        p.subCategory === 'Breakfast & Spreads' ||
        p.subCategory === 'Tea & Coffee' ||
        p.subCategory === 'Fruits' ||
        p.subCategory === 'Eggs'
    );
  } else if (g.includes('dinner') || g.includes('veg') || g.includes('sabzi')) {
    candidates = candidates.filter(
      (p) =>
        p.categorySlug === 'fruits-vegetables' ||
        p.subCategory === 'Dals & Pulses' ||
        p.subCategory === 'Rice & Rice Products' ||
        p.subCategory === 'Paneer, Cheese & Butter'
    );
  } else if (g.includes('oil') || g.includes('cooking')) {
    candidates = candidates.filter((p) => p.subCategory === 'Edible Oils & Ghee');
  } else if (g.includes('snack')) {
    candidates = candidates.filter((p) => p.categorySlug === 'snacks-branded-foods');
  }

  // Pick affordable smallest-pack variants within the exact budget
  const sorted = candidates
    .map((p) => ({ product: p, variant: p.variants[0] }))
    .sort((a, b) => a.variant.price - b.variant.price);

  const selected = [];
  let runningTotal = 0;
  for (const entry of sorted) {
    if (runningTotal + entry.variant.price <= budget) {
      selected.push({
        ...formatProductForAssistant(entry.product),
        recommendedVariant: entry.variant,
      });
      runningTotal += entry.variant.price;
    }
    if (selected.length >= 5) break;
  }

  return {
    goal: g,
    budgetInr: budget,
    totalInr: Number(runningTotal.toFixed(2)),
    remainingInr: Number((budget - runningTotal).toFixed(2)),
    itemCount: selected.length,
    products: selected,
  };
}

export function getProductDetails({ productId }) {
  const id = sanitizeString(productId, 80);
  const p = getProductByIdFromDb(id);
  if (!p) return { found: false, error: 'Product not found in DK Market catalog.' };
  return { found: true, product: formatProductForAssistant(p) };
}

export function getProductPrice({ productId }) {
  const id = sanitizeString(productId, 80);
  const p = getProductByIdFromDb(id);
  if (!p) return { found: false, error: 'Product not found.' };
  return {
    found: true,
    name: p.name,
    brand: p.brand,
    variants: p.variants.map((v) => ({ label: v.label, priceInr: v.price, mrpInr: v.mrp })),
  };
}

export function checkProductAvailability({ productId }) {
  const id = sanitizeString(productId, 80);
  const p = getProductByIdFromDb(id);
  if (!p) return { found: false, inStock: false };
  return {
    found: true,
    name: p.name,
    inStock: p.inStock !== false,
    deliveryMins: p.deliveryMins,
    variants: p.variants.map((v) => ({ label: v.label, stockQty: v.stockQty ?? 50 })),
  };
}

export function getCart({ cart = [] } = {}) {
  const safeCart = Array.isArray(cart) ? cart : [];
  const allProducts = getAllProductsFromDb();
  let total = 0;
  const items = [];
  for (const row of safeCart) {
    const p = allProducts.find((x) => x.id === row.productId);
    if (!p) continue;
    const v = p.variants.find((vr) => vr.id === row.variantId) || p.variants[0];
    const qty = Math.max(1, Math.min(99, Number(row.quantity) || 1));
    total += v.price * qty;
    items.push({
      productId: p.id,
      variantId: v.id,
      name: p.name,
      brand: p.brand,
      packSize: v.label,
      unitPriceInr: v.price,
      quantity: qty,
      lineTotalInr: Number((v.price * qty).toFixed(2)),
    });
  }
  const deliveryFeeInr =
    total === 0
      ? 0
      : total >= STORE_POLICIES.delivery.freeDeliveryThresholdInr
      ? 0
      : STORE_POLICIES.delivery.deliveryFeeBelowThresholdInr;
  return {
    itemCount: items.reduce((s, i) => s + i.quantity, 0),
    subtotalInr: Number(total.toFixed(2)),
    deliveryFeeInr,
    estimatedTotalInr: Number((total + deliveryFeeInr).toFixed(2)),
    items,
  };
}

export function proposeCartAction({ action, productId, variantId = '', quantity = 1 }) {
  const allowed = ['add', 'update', 'remove'];
  if (!allowed.includes(action)) {
    return { valid: false, error: 'Unsupported cart action.' };
  }
  const p = getProductByIdFromDb(sanitizeString(productId, 80));
  if (!p) {
    return { valid: false, error: 'Product not found in catalog.' };
  }
  if (p.inStock === false && action === 'add') {
    return { valid: false, error: `${p.name} is currently out of stock.` };
  }
  const v = p.variants.find((vr) => vr.id === variantId) || p.variants[0];
  const qty = Math.max(1, Math.min(20, Math.round(Number(quantity) || 1)));

  return {
    valid: true,
    requiresConfirmation: true,
    cartAction: {
      action,
      productId: p.id,
      variantId: v.id,
      quantity: qty,
      productName: p.name,
      brand: p.brand,
      packSize: v.label,
      unitPriceInr: v.price,
    },
  };
}

export function getCustomerOrders({ authenticated = false, userId = '' } = {}) {
  if (!authenticated || !userId) {
    return {
      authorized: false,
      error: 'Authentication required. Please sign in to view your order history.',
    };
  }
  const rows = db
    .prepare(
      'SELECT id, order_number, order_status, payment_status, payment_method, total_inr, delivery_slot, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 10'
    )
    .all(userId);
  return {
    authorized: true,
    orders: rows.map((r) => ({
      orderNumber: r.order_number,
      orderStatus: r.order_status,
      paymentStatus: r.payment_status,
      paymentMethod: r.payment_method,
      totalInr: r.total_inr,
      deliverySlot: r.delivery_slot,
      createdAt: r.created_at,
    })),
  };
}

export function getOrderStatus({ orderId = '', authenticated = false, userId = '' } = {}) {
  if (!authenticated || !userId) {
    return {
      authorized: false,
      error: 'Authentication required. Please sign in before checking order status.',
    };
  }
  const id = sanitizeString(orderId, 40).toUpperCase();
  if (!id) return { authorized: true, found: false, error: 'Please provide an order number.' };
  const row = db
    .prepare('SELECT * FROM orders WHERE (order_number = ? OR id = ?) AND user_id = ?')
    .get(id, id, userId);
  if (!row) {
    return {
      authorized: true,
      found: false,
      message: `No order found for #${id} in your account.`,
    };
  }
  const items = db
    .prepare('SELECT product_name, pack_size, quantity, line_total_inr FROM order_items WHERE order_id = ?')
    .all(row.id);
  return {
    authorized: true,
    found: true,
    order: {
      orderNumber: row.order_number,
      orderStatus: row.order_status,
      paymentStatus: row.payment_status,
      totalInr: row.total_inr,
      deliverySlot: row.delivery_slot,
      createdAt: row.created_at,
      items,
    },
  };
}

const RECIPE_MAP = {
  'dal tadka': ['toor dal', 'onion', 'tomato', 'garlic', 'ghee', 'turmeric'],
  dal: ['toor dal', 'onion', 'tomato', 'garlic', 'ghee'],
  biryani: ['basmati rice', 'onion', 'tomato', 'curd', 'ghee', 'paneer'],
  poha: ['poha', 'onion', 'potato', 'oil', 'turmeric'],
  upma: ['sooji', 'onion', 'carrot', 'oil'],
  idli: ['idli', 'rice', 'urad dal', 'oil'],
  sambar: ['toor dal', 'onion', 'tomato', 'carrot', 'drumstick'],
  paneer: ['paneer', 'onion', 'tomato', 'butter', 'garam masala'],
  khichdi: ['rice', 'moong dal', 'ghee', 'turmeric'],
  'aloo gobi': ['potato', 'cauliflower', 'onion', 'tomato', 'oil'],
  chai: ['tea', 'milk', 'sugar', 'ginger'],
  omelette: ['eggs', 'onion', 'tomato', 'bread', 'butter'],
  'curd rice': ['rice', 'curd', 'milk', 'oil'],
};

export function suggestRecipeIngredients({ recipe = '' } = {}) {
  const q = sanitizeString(recipe, 80).toLowerCase();
  const allProducts = getAllProductsFromDb().filter((p) => p.inStock !== false);
  let keywords = null;
  for (const [key, list] of Object.entries(RECIPE_MAP)) {
    if (q.includes(key)) {
      keywords = list;
      break;
    }
  }
  if (!keywords) {
    keywords = q.split(/\s+/).filter((t) => t.length >= 3);
  }
  const matched = [];
  const seen = new Set();
  for (const kw of keywords) {
    const found = allProducts.find((p) => {
      if (seen.has(p.id)) return false;
      const hay = `${p.name} ${p.subCategory} ${(p.keywords || []).join(' ')}`.toLowerCase();
      return hay.includes(kw);
    });
    if (found) {
      seen.add(found.id);
      matched.push(formatProductForAssistant(found));
    }
  }
  return {
    recipe: sanitizeString(recipe, 80),
    matchedCount: matched.length,
    products: matched,
  };
}

export function getStorePolicies() {
  return STORE_POLICIES;
}

export function listCategories() {
  return CATEGORIES.map((c) => ({ name: c.name, slug: c.slug, subCategories: c.subCategories }));
}

function formatProductForAssistant(p) {
  return {
    id: p.id,
    brand: p.brand,
    name: p.name,
    categoryName: p.categoryName,
    subCategory: p.subCategory,
    isVeg: p.isVeg,
    inStock: p.inStock !== false,
    deliveryMins: p.deliveryMins,
    image: p.image,
    description: p.description,
    variants: p.variants.map((v) => ({
      id: v.id,
      label: v.label,
      price: v.price,
      mrp: v.mrp,
    })),
  };
}
