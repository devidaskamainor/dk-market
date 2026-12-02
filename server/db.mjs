import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { BB_PRODUCTS } from '../src/data/mockData.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.join(__dirname, 'data', 'dkmarket.db');
const DB_PATH = process.env.DB_PATH || DEFAULT_DB_PATH;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    brand TEXT NOT NULL,
    category_slug TEXT NOT NULL,
    category_name TEXT NOT NULL,
    sub_category TEXT NOT NULL,
    image TEXT NOT NULL,
    image_fit TEXT,
    description TEXT,
    is_veg INTEGER NOT NULL DEFAULT 1,
    in_stock INTEGER NOT NULL DEFAULT 1,
    delivery_mins INTEGER NOT NULL DEFAULT 10,
    rating REAL NOT NULL DEFAULT 4.4,
    rating_count INTEGER NOT NULL DEFAULT 100,
    har_din_sasta INTEGER NOT NULL DEFAULT 0,
    keywords_json TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS product_variants (
    id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    label TEXT NOT NULL,
    price REAL NOT NULL,
    mrp REAL NOT NULL,
    stock_qty INTEGER NOT NULL DEFAULT 50,
    PRIMARY KEY (product_id, id),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE,
    phone TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS addresses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    label TEXT NOT NULL,
    recipient_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    line1 TEXT NOT NULL,
    line2 TEXT,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    pincode TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS carts (
    user_id TEXT PRIMARY KEY,
    items_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    order_number TEXT UNIQUE NOT NULL,
    user_id TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_email TEXT,
    address_json TEXT NOT NULL,
    delivery_slot TEXT NOT NULL,
    coupon_code TEXT,
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL,
    razorpay_order_id TEXT,
    razorpay_payment_id TEXT,
    order_status TEXT NOT NULL,
    subtotal_inr REAL NOT NULL,
    discount_inr REAL NOT NULL,
    delivery_fee_inr REAL NOT NULL,
    tax_inr REAL NOT NULL,
    total_inr REAL NOT NULL,
    idempotency_key TEXT UNIQUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    variant_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    brand TEXT NOT NULL,
    pack_size TEXT NOT NULL,
    unit_price_inr REAL NOT NULL,
    unit_mrp_inr REAL NOT NULL,
    quantity INTEGER NOT NULL,
    line_total_inr REAL NOT NULL,
    image TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  );
`);

function ensureAddressColumns() {
  const cols = db.prepare('PRAGMA table_info(addresses)').all().map((c) => c.name);
  const additions = [
    ['house_no', 'TEXT'],
    ['street', 'TEXT'],
    ['area', 'TEXT'],
    ['latitude', 'REAL'],
    ['longitude', 'REAL'],
    ['address_type', "TEXT DEFAULT 'Home'"],
    ['delivery_instructions', 'TEXT'],
  ];
  for (const [colName, colType] of additions) {
    if (!cols.includes(colName)) {
      db.exec(`ALTER TABLE addresses ADD COLUMN ${colName} ${colType};`);
    }
  }
}

ensureAddressColumns();

function ensureUserColumnsAndAuthTables() {
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userCols.includes('email_verified')) {
    db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;');
  }
  if (!userCols.includes('onboarding_completed')) {
    db.exec('ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0;');
  }
  if (!userCols.includes('deleted_at')) {
    db.exec('ALTER TABLE users ADD COLUMN deleted_at TEXT;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_verification_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
}

ensureUserColumnsAndAuthTables();
db.exec(
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_rzp_payment_id ON orders(razorpay_payment_id) WHERE razorpay_payment_id IS NOT NULL;'
);
db.exec(`
  CREATE TABLE IF NOT EXISTS payment_webhook_events (
    event_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    razorpay_order_id TEXT,
    razorpay_payment_id TEXT,
    payload_status TEXT,
    received_at TEXT NOT NULL
  );
`);

function ensureOrderAndInvoiceTables() {
  const orderCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
  if (!orderCols.includes('delivery_date')) {
    db.exec('ALTER TABLE orders ADD COLUMN delivery_date TEXT;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT UNIQUE NOT NULL,
      order_id TEXT UNIQUE NOT NULL,
      customer_id TEXT NOT NULL,
      invoice_date TEXT NOT NULL,
      delivery_date TEXT NOT NULL,
      subtotal REAL NOT NULL,
      discount_amount REAL NOT NULL,
      delivery_charge REAL NOT NULL,
      tax_amount REAL NOT NULL,
      total_amount REAL NOT NULL,
      amount_paid REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      razorpay_payment_id TEXT,
      pdf_storage_path TEXT,
      email_status TEXT NOT NULL DEFAULT 'pending',
      email_attempt_count INTEGER NOT NULL DEFAULT 0,
      last_email_attempt_at TEXT,
      email_sent_at TEXT,
      email_error TEXT,
      resend_email_id TEXT,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (customer_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON invoices(customer_id);

    CREATE TABLE IF NOT EXISTS demo_tracking (
      order_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      partner_name TEXT NOT NULL DEFAULT 'Ravi Kumar',
      vehicle_type TEXT NOT NULL DEFAULT 'Delivery Scooter (Demo)',
      vehicle_number TEXT NOT NULL DEFAULT 'Demo Vehicle',
      partner_rating REAL NOT NULL DEFAULT 4.8,
      store_name TEXT NOT NULL,
      store_lat REAL NOT NULL,
      store_lng REAL NOT NULL,
      dest_lat REAL NOT NULL,
      dest_lng REAL NOT NULL,
      dest_is_demo INTEGER NOT NULL DEFAULT 0,
      route_json TEXT NOT NULL,
      progress_pct REAL NOT NULL DEFAULT 0,
      sim_stage_index INTEGER NOT NULL DEFAULT 0,
      sim_status TEXT NOT NULL DEFAULT 'idle',
      delay_mins INTEGER NOT NULL DEFAULT 0,
      total_eta_mins INTEGER NOT NULL DEFAULT 18,
      timestamps_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
  `);
}

ensureOrderAndInvoiceTables();

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function seedProductsIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM products').get();
  if (row && row.cnt > 0) return;

  const insertProd = db.prepare(`
    INSERT INTO products (
      id, name, brand, category_slug, category_name, sub_category,
      image, image_fit, description, is_veg, in_stock, delivery_mins,
      rating, rating_count, har_din_sasta, keywords_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertVar = db.prepare(`
    INSERT INTO product_variants (id, product_id, label, price, mrp, stock_qty)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const p of BB_PRODUCTS) {
      insertProd.run(
        p.id,
        p.name,
        p.brand,
        p.categorySlug,
        p.categoryName,
        p.subCategory,
        p.image,
        p.imageFit || 'cover',
        p.description || '',
        p.isVeg ? 1 : 0,
        p.inStock === false ? 0 : 1,
        p.deliveryMins || 10,
        p.rating || 4.4,
        p.ratingCount || 100,
        p.harDinSasta ? 1 : 0,
        JSON.stringify(p.keywords || [])
      );
      for (const v of p.variants || []) {
        insertVar.run(
          v.id,
          p.id,
          v.label,
          v.price,
          v.mrp,
          p.inStock === false ? 0 : 50
        );
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function seedAdminFromEnv() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = (process.env.ADMIN_PASSWORD || '').trim();
  if (!email || !password) return;

  const existing = db.prepare('SELECT id, role FROM users WHERE email = ?').get(email);
  const now = new Date().toISOString();
  if (!existing) {
    db.prepare(
      'INSERT INTO users (id, name, email, phone, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      'usr_admin_' + crypto.randomBytes(6).toString('hex'),
      process.env.ADMIN_NAME || 'DK Market Admin',
      email,
      process.env.ADMIN_PHONE || null,
      hashPassword(password),
      'admin',
      now
    );
  } else if (existing.role !== 'admin') {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run('admin', existing.id);
  }
}

seedProductsIfEmpty();
seedAdminFromEnv();

export function getAllProductsFromDb() {
  const prods = db.prepare('SELECT * FROM products').all();
  const vars = db.prepare('SELECT * FROM product_variants').all();
  const varMap = new Map();
  for (const v of vars) {
    if (!varMap.has(v.product_id)) varMap.set(v.product_id, []);
    varMap.get(v.product_id).push({
      id: v.id,
      label: v.label,
      price: v.price,
      mrp: v.mrp,
      stockQty: v.stock_qty,
    });
  }
  return prods.map((p) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    categorySlug: p.category_slug,
    categoryName: p.category_name,
    subCategory: p.sub_category,
    image: p.image,
    imageFit: p.image_fit || 'cover',
    description: p.description || '',
    isVeg: Boolean(p.is_veg),
    inStock: Boolean(p.in_stock),
    deliveryMins: p.delivery_mins,
    rating: p.rating,
    ratingCount: p.rating_count,
    harDinSasta: Boolean(p.har_din_sasta),
    keywords: JSON.parse(p.keywords_json || '[]'),
    variants: varMap.get(p.id) || [],
  }));
}

export function getProductByIdFromDb(productId) {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!p) return null;
  const vars = db
    .prepare('SELECT * FROM product_variants WHERE product_id = ?')
    .all(productId)
    .map((v) => ({
      id: v.id,
      label: v.label,
      price: v.price,
      mrp: v.mrp,
      stockQty: v.stock_qty,
    }));
  return {
    id: p.id,
    name: p.name,
    brand: p.brand,
    categorySlug: p.category_slug,
    categoryName: p.category_name,
    subCategory: p.sub_category,
    image: p.image,
    imageFit: p.image_fit || 'cover',
    description: p.description || '',
    isVeg: Boolean(p.is_veg),
    inStock: Boolean(p.in_stock),
    deliveryMins: p.delivery_mins,
    rating: p.rating,
    ratingCount: p.rating_count,
    harDinSasta: Boolean(p.har_din_sasta),
    keywords: JSON.parse(p.keywords_json || '[]'),
    variants: vars,
  };
}
