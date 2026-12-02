import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import {
  validatePaymentVerification,
  validateWebhookSignature,
} from 'razorpay/dist/utils/razorpay-utils.js';
import {
  db,
  getAllProductsFromDb,
  getProductByIdFromDb,
  hashPassword,
  hashToken,
  verifyPassword,
} from './db.mjs';
import { STORE_POLICIES } from '../src/data/policies.ts';
import {
  checkDeliveryServiceability,
  haversineKm,
  reverseGeocodeCoordinates,
  STORE_HUBS,
} from './locationService.mjs';
import { sendTransactionalEmail } from './emailService.mjs';
import {
  createOrGetInvoiceForOrder,
  ensureInvoicePdfBuffer,
  generateDemoSampleInvoicePdfBuffer,
  hydrateInvoiceRow,
  sendInvoiceEmail,
} from './invoiceService.mjs';

const authRateBuckets = new Map();

function checkEndpointRateLimit(ip, bucket, maxReq, windowMs) {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const list = (authRateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= maxReq) {
    const retryAfterSec = Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  list.push(now);
  authRateBuckets.set(key, list);
  return { allowed: true, retryAfterSec: 0 };
}

function getFrontendOrigin(req) {
  const configured = (process.env.FRONTEND_URL || process.env.ALLOWED_ORIGIN || '').split(',')[0].trim();
  if (configured && !configured.includes('yourdomain.com')) return configured.replace(/\/$/, '');
  const origin = req.headers.origin;
  if (origin) return origin.replace(/\/$/, '');
  return 'http://127.0.0.1:5173';
}

function formatPublicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    emailVerified: Boolean(u.email_verified),
    onboardingCompleted: Boolean(u.onboarding_completed),
    createdAt: u.created_at,
  };
}

export const ORDER_STATUSES = [
  'Pending confirmation',
  'Confirmed',
  'Processing',
  'Packed',
  'Out for delivery',
  'Delivered',
  'Cancelled',
  'Refunded',
];

const ALLOWED_TRANSITIONS = {
  'Pending confirmation': ['Confirmed', 'Processing', 'Cancelled'],
  Confirmed: ['Processing', 'Packed', 'Cancelled'],
  Processing: ['Packed', 'Out for delivery', 'Cancelled'],
  Packed: ['Out for delivery', 'Cancelled'],
  'Out for delivery': ['Delivered'],
  Delivered: ['Refunded'],
  Cancelled: [],
  Refunded: [],
};

const SESSION_DAYS = 7;

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function getSessionToken(req) {
  const cookies = parseCookies(req);
  if (cookies.dk_session) return cookies.dk_session;
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return '';
}

function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `dk_session=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'dk_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
}

export function getAuthUser(req) {
  const token = getSessionToken(req);
  if (!token) return null;
  const tokenHash = hashToken(token);
  const now = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.email_verified, u.onboarding_completed, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.deleted_at IS NULL`
    )
    .get(tokenHash, now);
  return formatPublicUser(row);
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(hashToken(token), userId, expires.toISOString(), now.toISOString());
  return token;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPhone(phone) {
  return /^\d{10}$/.test(phone);
}

function isValidPincode(pin) {
  return /^\d{6}$/.test(pin);
}

export function calculateCartQuote(itemsInput, couponCode = '') {
  const items = Array.isArray(itemsInput) ? itemsInput : [];
  if (items.length === 0) {
    return { valid: false, error: 'Your basket is empty.', unavailableItems: [], items: [] };
  }

  let subtotal = 0;
  let mrpTotal = 0;
  const resolvedItems = [];
  const unavailableItems = [];

  for (const row of items) {
    const productId = String(row.productId || '').trim();
    const variantId = String(row.variantId || '').trim();
    const qty = Math.max(1, Math.min(20, Math.round(Number(row.quantity) || 1)));

    const product = getProductByIdFromDb(productId);
    if (!product) {
      unavailableItems.push({ productId, reason: 'Product no longer exists in catalog' });
      continue;
    }
    const variant = product.variants.find((v) => v.id === variantId) || product.variants[0];
    if (!variant) {
      unavailableItems.push({ productId, name: product.name, reason: 'Variant unavailable' });
      continue;
    }
    if (!product.inStock || (variant.stockQty ?? 0) < qty) {
      unavailableItems.push({
        productId: product.id,
        variantId: variant.id,
        name: product.name,
        packSize: variant.label,
        availableQty: product.inStock ? variant.stockQty ?? 0 : 0,
        reason: product.inStock
          ? `Only ${variant.stockQty ?? 0} left in stock`
          : 'Currently out of stock',
      });
      continue;
    }

    const lineTotal = Number((variant.price * qty).toFixed(2));
    subtotal += lineTotal;
    mrpTotal += Number((variant.mrp * qty).toFixed(2));
    resolvedItems.push({
      productId: product.id,
      variantId: variant.id,
      productName: product.name,
      brand: product.brand,
      packSize: variant.label,
      unitPriceInr: variant.price,
      unitMrpInr: variant.mrp,
      quantity: qty,
      lineTotalInr: lineTotal,
      image: product.image,
      stockQty: variant.stockQty ?? 50,
    });
  }

  subtotal = Number(subtotal.toFixed(2));
  const code = String(couponCode || '').trim().toUpperCase();
  let discountInr = 0;
  let appliedCoupon = '';
  if (code === 'DKMARKET10' || code === 'BIGBASKET10') {
    discountInr = Math.round(subtotal * 0.1);
    appliedCoupon = code;
  } else if (code === 'FRESH20') {
    discountInr = Math.min(100, Math.round(subtotal * 0.2));
    appliedCoupon = code;
  }

  const deliveryFeeInr =
    subtotal === 0
      ? 0
      : subtotal >= STORE_POLICIES.delivery.freeDeliveryThresholdInr
      ? 0
      : STORE_POLICIES.delivery.deliveryFeeBelowThresholdInr;

  const taxInr = 0; // Indian grocery MRP/selling prices are GST-inclusive
  const totalInr = Number(Math.max(0, subtotal - discountInr + deliveryFeeInr + taxInr).toFixed(2));

  return {
    valid: unavailableItems.length === 0 && resolvedItems.length > 0,
    items: resolvedItems,
    unavailableItems,
    subtotalInr: subtotal,
    mrpSavingsInr: Number(Math.max(0, mrpTotal - subtotal).toFixed(2)),
    appliedCoupon,
    discountInr,
    deliveryFeeInr,
    taxInr,
    totalInr,
  };
}

function hydrateOrderRow(orderRow) {
  if (!orderRow) return null;
  const items = db
    .prepare('SELECT * FROM order_items WHERE order_id = ?')
    .all(orderRow.id)
    .map((it) => ({
      productId: it.product_id,
      variantId: it.variant_id,
      productName: it.product_name,
      brand: it.brand,
      packSize: it.pack_size,
      unitPriceInr: it.unit_price_inr,
      unitMrpInr: it.unit_mrp_inr,
      quantity: it.quantity,
      lineTotalInr: it.line_total_inr,
      image: it.image,
    }));

  const invRow = db
    .prepare(
      'SELECT id, invoice_number, invoice_date, email_status, email_attempt_count, email_sent_at, email_error FROM invoices WHERE order_id = ?'
    )
    .get(orderRow.id);

  return {
    id: orderRow.id,
    orderNumber: orderRow.order_number,
    userId: orderRow.user_id,
    customerName: orderRow.customer_name,
    customerPhone: orderRow.customer_phone,
    customerEmail: orderRow.customer_email,
    address: JSON.parse(orderRow.address_json),
    deliverySlot: orderRow.delivery_slot,
    couponCode: orderRow.coupon_code || '',
    paymentMethod: orderRow.payment_method,
    paymentStatus: orderRow.payment_status,
    razorpayOrderId: orderRow.razorpay_order_id || null,
    razorpayPaymentId: orderRow.razorpay_payment_id || null,
    orderStatus: orderRow.order_status,
    deliveryDate: orderRow.delivery_date || null,
    subtotalInr: orderRow.subtotal_inr,
    discountInr: orderRow.discount_inr,
    deliveryFeeInr: orderRow.delivery_fee_inr,
    taxInr: orderRow.tax_inr,
    totalInr: orderRow.total_inr,
    createdAt: orderRow.created_at,
    updatedAt: orderRow.updated_at,
    invoice: invRow
      ? {
          id: invRow.id,
          invoiceNumber: invRow.invoice_number,
          invoiceDate: invRow.invoice_date,
          emailStatus: invRow.email_status,
          emailAttemptCount: invRow.email_attempt_count,
          emailSentAt: invRow.email_sent_at || null,
          emailError: invRow.email_error || null,
        }
      : null,
    items,
  };
}

function generateOrderNumber() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate()
  ).padStart(2, '0')}`;
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `DK-${ymd}-${rand}`;
}

export async function handleStoreApi({ req, res, url, sendJson, readJsonBody, readRawBody }) {
  const pathname = url.pathname;
  const method = req.method || 'GET';
  const ip =
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown';

  const enforceRateLimit = (bucket, maxReq, windowMs) => {
    const rl = checkEndpointRateLimit(ip, bucket, maxReq, windowMs);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      sendJson(res, 429, {
        error: `Too many attempts. Please try again in ${rl.retryAfterSec} seconds.`,
      });
      return false;
    }
    return true;
  };

  // --- AUTH ---
  if (method === 'POST' && pathname === '/api/auth/register') {
    if (!enforceRateLimit('auth-register', 10, 15 * 60 * 1000)) return;
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');

    if (name.length < 2) return sendJson(res, 400, { error: 'Name must be at least 2 characters.' });
    if (!isValidEmail(email)) return sendJson(res, 400, { error: 'Enter a valid email address.' });
    if (!isValidPhone(phone)) return sendJson(res, 400, { error: 'Enter a valid 10-digit mobile number.' });
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      return sendJson(res, 400, {
        error: 'Password must be at least 8 characters and include a letter and a number.',
      });
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE (email = ? OR phone = ?) AND deleted_at IS NULL')
      .get(email, phone);
    if (existing) {
      return sendJson(res, 409, { error: 'An account with this email or phone already exists.' });
    }

    const id = 'usr_' + crypto.randomBytes(8).toString('hex');
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO users (id, name, email, phone, password_hash, role, email_verified, onboarding_completed, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?)'
    ).run(id, name, email, phone, hashPassword(password), 'customer', now);

    // Issue 24h email verification token
    const verifyToken = crypto.randomBytes(32).toString('hex');
    const verifyExp = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    db.prepare(
      'INSERT INTO email_verification_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    ).run(hashToken(verifyToken), id, verifyExp, now);

    const verifyUrl = `${getFrontendOrigin(req)}/verify-email?token=${verifyToken}`;
    const emailResult = await sendTransactionalEmail({
      to: email,
      subject: 'Verify your DK Market email address',
      text: `Hi ${name}, verify your DK Market email by opening: ${verifyUrl}`,
      html: `<p>Hi ${name},</p><p>Verify your DK Market email address by clicking <a href="${verifyUrl}">Verify Email</a>.</p><p>This link expires in 24 hours.</p>`,
    }).catch(() => ({ sent: false, provider: 'error' }));

    const token = createSession(id);
    setSessionCookie(res, token);
    return sendJson(res, 201, {
      user: {
        id,
        name,
        email,
        phone,
        role: 'customer',
        emailVerified: false,
        onboardingCompleted: false,
        createdAt: now,
      },
      verificationEmailSent: Boolean(emailResult.sent),
    });
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    if (!enforceRateLimit('auth-login', 15, 15 * 60 * 1000)) return;
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const identifier = String(body.identifier || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!identifier || !password) {
      return sendJson(res, 400, { error: 'Email/phone and password are required.' });
    }

    const user = db
      .prepare('SELECT * FROM users WHERE (email = ? OR phone = ?) AND deleted_at IS NULL')
      .get(identifier, identifier);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return sendJson(res, 401, { error: 'Invalid credentials.' });
    }

    const token = createSession(user.id);
    setSessionCookie(res, token);
    return sendJson(res, 200, {
      user: formatPublicUser(user),
    });
  }

  if (method === 'POST' && pathname === '/api/auth/forgot-password') {
    if (!enforceRateLimit('auth-reset', 5, 15 * 60 * 1000)) return;
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const email = String(body.email || '').trim().toLowerCase();
    if (!isValidEmail(email)) {
      return sendJson(res, 400, { error: 'Please enter a valid registered email address.' });
    }

    const user = db
      .prepare('SELECT id, name, email FROM users WHERE email = ? AND deleted_at IS NULL')
      .get(email);
    let emailSent = false;

    if (user) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL').run(
        user.id
      );
      db.prepare(
        'INSERT INTO password_reset_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
      ).run(hashToken(rawToken), user.id, expiresAt, now);

      const resetUrl = `${getFrontendOrigin(req)}/reset-password?token=${rawToken}`;
      const resMail = await sendTransactionalEmail({
        to: user.email,
        subject: 'Reset your DK Market password',
        text: `Hi ${user.name}, reset your DK Market password (valid 30 mins): ${resetUrl}`,
        html: `<p>Hi ${user.name},</p><p>Reset your DK Market password by clicking <a href="${resetUrl}">Reset Password</a>. This link expires in 30 minutes.</p>`,
      }).catch(() => ({ sent: false }));
      emailSent = Boolean(resMail.sent);
    }

    return sendJson(res, 200, {
      ok: true,
      emailSent,
      message:
        'If an account exists for that email, a password reset link has been sent (valid for 30 minutes).',
    });
  }

  if (method === 'POST' && pathname === '/api/auth/reset-password') {
    if (!enforceRateLimit('auth-reset', 10, 15 * 60 * 1000)) return;
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const token = String(body.token || '').trim();
    const newPassword = String(body.newPassword || '');
    if (!token) return sendJson(res, 400, { error: 'Reset token is required.' });
    if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      return sendJson(res, 400, {
        error: 'New password must be at least 8 characters and include a letter and a number.',
      });
    }

    const tokenHash = hashToken(token);
    const row = db
      .prepare('SELECT * FROM password_reset_tokens WHERE token_hash = ?')
      .get(tokenHash);
    const now = new Date().toISOString();
    if (!row || row.used_at || row.expires_at <= now) {
      return sendJson(res, 400, { error: 'This password reset link is invalid or has expired.' });
    }

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
        hashPassword(newPassword),
        row.user_id
      );
      db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE token_hash = ?').run(
        now,
        tokenHash
      );
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    clearSessionCookie(res);
    return sendJson(res, 200, {
      ok: true,
      message: 'Your password has been reset. Please sign in with your new password.',
    });
  }

  if (method === 'POST' && pathname === '/api/auth/verify-email') {
    if (!enforceRateLimit('auth-verify', 15, 15 * 60 * 1000)) return;
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const token = String(body.token || '').trim();
    if (!token) return sendJson(res, 400, { error: 'Verification token is required.' });

    const tokenHash = hashToken(token);
    const row = db
      .prepare('SELECT * FROM email_verification_tokens WHERE token_hash = ?')
      .get(tokenHash);
    const now = new Date().toISOString();
    if (!row) {
      return sendJson(res, 400, { error: 'Invalid verification link.' });
    }
    if (row.used_at) {
      return sendJson(res, 400, { error: 'This verification link has already been used.' });
    }
    if (row.expires_at <= now) {
      return sendJson(res, 400, { error: 'This verification link has expired. Request a new one.' });
    }

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(row.user_id);
      db.prepare('UPDATE email_verification_tokens SET used_at = ? WHERE token_hash = ?').run(
        now,
        tokenHash
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return sendJson(res, 200, { ok: true, message: 'Email verified successfully.' });
  }

  if (method === 'POST' && pathname === '/api/auth/resend-verification') {
    if (!enforceRateLimit('auth-verify', 5, 15 * 60 * 1000)) return;
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    if (!user.email) return sendJson(res, 400, { error: 'No email address on file.' });
    if (user.emailVerified) {
      return sendJson(res, 200, { ok: true, alreadyVerified: true, message: 'Email is already verified.' });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    db.prepare('DELETE FROM email_verification_tokens WHERE user_id = ? AND used_at IS NULL').run(
      user.id
    );
    db.prepare(
      'INSERT INTO email_verification_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    ).run(hashToken(rawToken), user.id, expiresAt, now);

    const verifyUrl = `${getFrontendOrigin(req)}/verify-email?token=${rawToken}`;
    const resMail = await sendTransactionalEmail({
      to: user.email,
      subject: 'Verify your DK Market email address',
      text: `Hi ${user.name}, verify your DK Market email by opening: ${verifyUrl}`,
      html: `<p>Hi ${user.name},</p><p>Verify your DK Market email by clicking <a href="${verifyUrl}">Verify Email</a>.</p>`,
    }).catch(() => ({ sent: false }));

    return sendJson(res, 200, {
      ok: true,
      emailSent: Boolean(resMail.sent),
      message: resMail.sent
        ? 'Verification email sent. Please check your inbox.'
        : 'Verification token generated, but email service (RESEND_API_KEY) is not configured on the server yet.',
    });
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const token = getSessionToken(req);
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    }
    clearSessionCookie(res);
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = getAuthUser(req);
    return sendJson(res, 200, { user });
  }

  if (method === 'POST' && pathname === '/api/account/onboarding-complete') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    db.prepare('UPDATE users SET onboarding_completed = 1 WHERE id = ?').run(user.id);
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'DELETE' && pathname === '/api/account') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const password = String(body.password || '');
    const confirmText = String(body.confirmText || '').trim();
    if (confirmText !== 'DELETE') {
      return sendJson(res, 400, { error: 'Please type DELETE to confirm account deletion.' });
    }
    const dbUser = db.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(user.id);
    if (!dbUser || !verifyPassword(password, dbUser.password_hash)) {
      return sendJson(res, 401, { error: 'Incorrect password.' });
    }

    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
      db.prepare('DELETE FROM addresses WHERE user_id = ?').run(user.id);
      db.prepare('DELETE FROM carts WHERE user_id = ?').run(user.id);
      db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(user.id);
      db.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(user.id);

      // Preserve financial order records while anonymizing personal data
      const userOrders = db.prepare('SELECT id, address_json FROM orders WHERE user_id = ?').all(user.id);
      for (const ord of userOrders) {
        let addrObj = {};
        try {
          addrObj = JSON.parse(ord.address_json || '{}');
        } catch {
          addrObj = {};
        }
        const anonymizedAddr = {
          city: addrObj.city || '',
          state: addrObj.state || '',
          pincode: addrObj.pincode || '',
          anonymized: true,
        };
        db.prepare(
          'UPDATE orders SET customer_name = ?, customer_phone = ?, customer_email = NULL, address_json = ? WHERE id = ?'
        ).run('Deleted Customer', '0000000000', JSON.stringify(anonymizedAddr), ord.id);
      }

      db.prepare(
        'UPDATE users SET name = ?, email = NULL, phone = NULL, password_hash = ?, deleted_at = ? WHERE id = ?'
      ).run('Deleted User', 'DELETED', now, user.id);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    clearSessionCookie(res);
    return sendJson(res, 200, { ok: true, message: 'Your account has been deleted.' });
  }

  if (method === 'PATCH' && pathname === '/api/account/profile') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const name = String(body.name || user.name).trim();
    const phone = String(body.phone || user.phone || '').trim();
    if (name.length < 2) return sendJson(res, 400, { error: 'Name must be at least 2 characters.' });
    if (!isValidPhone(phone)) return sendJson(res, 400, { error: 'Enter a valid 10-digit phone number.' });

    const conflict = db
      .prepare('SELECT id FROM users WHERE phone = ? AND id != ?')
      .get(phone, user.id);
    if (conflict) return sendJson(res, 409, { error: 'Phone number already in use.' });

    db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name, phone, user.id);
    const updated = getAuthUser(req);
    return sendJson(res, 200, { user: updated });
  }

  // --- LOCATION & DELIVERY SERVICEABILITY ---
  if (method === 'GET' && pathname === '/api/location/reverse-geocode') {
    const lat = url.searchParams.get('lat');
    const lng = url.searchParams.get('lng');
    try {
      const result = await reverseGeocodeCoordinates(lat, lng);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, err.status || 502, {
        error: err.message || 'Unable to reverse-geocode location.',
      });
    }
  }

  if (method === 'POST' && pathname === '/api/location/check-serviceability') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const result = checkDeliveryServiceability({
      lat: body.lat ?? body.latitude ?? null,
      lng: body.lng ?? body.longitude ?? null,
      city: body.city || '',
      pincode: body.pincode || '',
    });
    return sendJson(res, 200, result);
  }

  // --- ADDRESSES ---
  if (method === 'GET' && pathname === '/api/account/addresses') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const rows = db
      .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC')
      .all(user.id)
      .map((a) => ({
        id: a.id,
        label: a.label,
        addressType: a.address_type || 'Home',
        recipientName: a.recipient_name,
        phone: a.phone,
        houseNo: a.house_no || '',
        street: a.street || '',
        area: a.area || '',
        line1: a.line1,
        line2: a.line2 || '',
        city: a.city,
        state: a.state,
        pincode: a.pincode,
        latitude: a.latitude ?? null,
        longitude: a.longitude ?? null,
        deliveryInstructions: a.delivery_instructions || '',
        isDefault: Boolean(a.is_default),
      }));
    return sendJson(res, 200, { addresses: rows });
  }

  if (method === 'POST' && pathname === '/api/account/addresses') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const addressType = ['Home', 'Work', 'Other'].includes(body.addressType)
      ? body.addressType
      : 'Home';
    const label = String(body.label || addressType).trim().slice(0, 30);
    const recipientName = String(body.recipientName || user.name).trim();
    const phone = String(body.phone || user.phone || '').trim();
    const houseNo = String(body.houseNo || '').trim().slice(0, 80);
    const street = String(body.street || '').trim().slice(0, 140);
    const area = String(body.area || '').trim().slice(0, 140);
    const line1 =
      String(body.line1 || '').trim() || [houseNo, street, area].filter(Boolean).join(', ');
    const line2 = String(body.line2 || area || '').trim();
    const city = String(body.city || '').trim();
    const state = String(body.state || 'Karnataka').trim();
    const pincode = String(body.pincode || '').trim();
    const latitude =
      body.latitude !== null && body.latitude !== undefined && Number.isFinite(Number(body.latitude))
        ? Number(body.latitude)
        : null;
    const longitude =
      body.longitude !== null && body.longitude !== undefined && Number.isFinite(Number(body.longitude))
        ? Number(body.longitude)
        : null;
    const deliveryInstructions = String(body.deliveryInstructions || '').trim().slice(0, 200);
    const isDefault = Boolean(body.isDefault);

    if (recipientName.length < 2) return sendJson(res, 400, { error: 'Recipient name is required.' });
    if (!isValidPhone(phone)) return sendJson(res, 400, { error: 'Valid 10-digit phone is required.' });
    if (line1.length < 3) return sendJson(res, 400, { error: 'Street or building address is required.' });
    if (city.length < 2) return sendJson(res, 400, { error: 'City is required.' });
    if (!isValidPincode(pincode)) return sendJson(res, 400, { error: 'Valid 6-digit PIN code is required.' });

    const existingCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM addresses WHERE user_id = ?')
      .get(user.id).cnt;
    const makeDefault = isDefault || existingCount === 0;

    if (makeDefault) {
      db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(user.id);
    }
    const id = 'addr_' + crypto.randomBytes(6).toString('hex');
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO addresses (
        id, user_id, label, address_type, recipient_name, phone,
        house_no, street, area, line1, line2, city, state, pincode,
        latitude, longitude, delivery_instructions, is_default, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      user.id,
      label,
      addressType,
      recipientName,
      phone,
      houseNo,
      street,
      area,
      line1,
      line2,
      city,
      state,
      pincode,
      latitude,
      longitude,
      deliveryInstructions,
      makeDefault ? 1 : 0,
      now
    );

    return sendJson(res, 201, {
      address: {
        id,
        label,
        addressType,
        recipientName,
        phone,
        houseNo,
        street,
        area,
        line1,
        line2,
        city,
        state,
        pincode,
        latitude,
        longitude,
        deliveryInstructions,
        isDefault: makeDefault,
      },
    });
  }

  const addrMatch = pathname.match(/^\/api\/account\/addresses\/([^/]+)$/);
  if (addrMatch) {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const addrId = decodeURIComponent(addrMatch[1]);
    const existing = db
      .prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?')
      .get(addrId, user.id);
    if (!existing) return sendJson(res, 404, { error: 'Address not found.' });

    if (method === 'PATCH') {
      let body = {};
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid request body.' });
      }
      if (body.isDefault) {
        db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(user.id);
      }
      const addressType = ['Home', 'Work', 'Other'].includes(body.addressType)
        ? body.addressType
        : existing.address_type || 'Home';
      const label = String(body.label ?? existing.label).trim().slice(0, 30);
      const recipientName = String(body.recipientName ?? existing.recipient_name).trim();
      const phone = String(body.phone ?? existing.phone).trim();
      const houseNo = String(body.houseNo ?? existing.house_no ?? '').trim();
      const street = String(body.street ?? existing.street ?? '').trim();
      const area = String(body.area ?? existing.area ?? '').trim();
      const line1 =
        String(body.line1 ?? existing.line1).trim() ||
        [houseNo, street, area].filter(Boolean).join(', ');
      const line2 = String(body.line2 ?? existing.line2 ?? '').trim();
      const city = String(body.city ?? existing.city).trim();
      const state = String(body.state ?? existing.state).trim();
      const pincode = String(body.pincode ?? existing.pincode).trim();
      const latitude =
        body.latitude !== undefined
          ? body.latitude === null
            ? null
            : Number(body.latitude)
          : existing.latitude;
      const longitude =
        body.longitude !== undefined
          ? body.longitude === null
            ? null
            : Number(body.longitude)
          : existing.longitude;
      const deliveryInstructions = String(
        body.deliveryInstructions ?? existing.delivery_instructions ?? ''
      ).trim();
      const isDefault = body.isDefault !== undefined ? (body.isDefault ? 1 : 0) : existing.is_default;

      db.prepare(
        `UPDATE addresses SET
          label = ?, address_type = ?, recipient_name = ?, phone = ?,
          house_no = ?, street = ?, area = ?, line1 = ?, line2 = ?,
          city = ?, state = ?, pincode = ?, latitude = ?, longitude = ?,
          delivery_instructions = ?, is_default = ?
         WHERE id = ? AND user_id = ?`
      ).run(
        label,
        addressType,
        recipientName,
        phone,
        houseNo,
        street,
        area,
        line1,
        line2,
        city,
        state,
        pincode,
        latitude,
        longitude,
        deliveryInstructions,
        isDefault,
        addrId,
        user.id
      );

      return sendJson(res, 200, {
        ok: true,
        address: {
          id: addrId,
          label,
          addressType,
          recipientName,
          phone,
          houseNo,
          street,
          area,
          line1,
          line2,
          city,
          state,
          pincode,
          latitude,
          longitude,
          deliveryInstructions,
          isDefault: Boolean(isDefault),
        },
      });
    }

    if (method === 'DELETE') {
      db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(addrId, user.id);
      return sendJson(res, 200, { ok: true });
    }
  }

  // --- CART SYNC ---
  if (method === 'GET' && pathname === '/api/cart') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const row = db.prepare('SELECT items_json FROM carts WHERE user_id = ?').get(user.id);
    const savedItems = row ? JSON.parse(row.items_json || '[]') : [];
    const hydrated = [];
    for (const entry of savedItems) {
      const p = getProductByIdFromDb(entry.productId);
      if (!p) continue;
      const v = p.variants.find((vr) => vr.id === entry.variantId) || p.variants[0];
      if (!v) continue;
      hydrated.push({
        product: p,
        variant: v,
        quantity: Math.max(1, Math.min(20, Number(entry.quantity) || 1)),
      });
    }
    return sendJson(res, 200, { items: hydrated });
  }

  if (method === 'PUT' && pathname === '/api/cart') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const items = Array.isArray(body.items) ? body.items : [];
    const compact = [];
    for (const it of items.slice(0, 50)) {
      const p = getProductByIdFromDb(String(it.productId || ''));
      if (!p) continue;
      const v = p.variants.find((vr) => vr.id === String(it.variantId || '')) || p.variants[0];
      if (!v) continue;
      compact.push({
        productId: p.id,
        variantId: v.id,
        quantity: Math.max(1, Math.min(20, Math.round(Number(it.quantity) || 1))),
      });
    }
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO carts (user_id, items_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET items_json = excluded.items_json, updated_at = excluded.updated_at`
    ).run(user.id, JSON.stringify(compact), now);
    return sendJson(res, 200, { ok: true, count: compact.length });
  }

  // --- PRODUCTS ---
  if (method === 'GET' && pathname === '/api/products') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const category = (url.searchParams.get('category') || '').trim().toLowerCase();
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 60));

    let list = getAllProductsFromDb();
    if (category) {
      list = list.filter((p) => p.categorySlug.toLowerCase() === category);
    }
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.subCategory.toLowerCase().includes(q) ||
          p.keywords.some((k) => k.toLowerCase().includes(q))
      );
    }
    const total = list.length;
    const start = (page - 1) * limit;
    return sendJson(res, 200, {
      total,
      page,
      limit,
      products: list.slice(start, start + limit),
    });
  }

  const prodMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
  if (method === 'GET' && prodMatch) {
    const prod = getProductByIdFromDb(decodeURIComponent(prodMatch[1]));
    if (!prod) return sendJson(res, 404, { error: 'Product not found.' });
    return sendJson(res, 200, { product: prod });
  }

  // --- CHECKOUT QUOTE & RAZORPAY ---
  if (method === 'POST' && pathname === '/api/checkout/quote') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const quote = calculateCartQuote(body.items, body.couponCode);
    return sendJson(res, 200, quote);
  }

  if (method === 'GET' && pathname === '/api/payments/config') {
    const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    const isTestMode = keyId.startsWith('rzp_test_');
    const isLiveMode = keyId.startsWith('rzp_live_');
    const validKey = isTestMode || isLiveMode;
    return sendJson(res, 200, {
      razorpayConfigured: Boolean(keyId && keySecret && validKey),
      razorpayKeyId: validKey ? keyId : null,
      mode: isLiveMode ? 'live' : isTestMode ? 'test' : 'unconfigured',
    });
  }

  if (method === 'POST' && pathname === '/api/payments/razorpay/create-order') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Please sign in before initiating payment.' });

    const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    if (!keyId || !keySecret) {
      return sendJson(res, 503, {
        configured: false,
        error:
          'Razorpay credentials are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env to enable online payments.',
      });
    }
    const isLiveMode = keyId.startsWith('rzp_live_');
    const isTestMode = keyId.startsWith('rzp_test_');
    if (!isLiveMode && !isTestMode) {
      return sendJson(res, 400, {
        configured: false,
        error: 'Invalid RAZORPAY_KEY_ID format. Must start with rzp_test_ or rzp_live_.',
      });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const quote = calculateCartQuote(body.items, body.couponCode);
    if (!quote.valid) {
      return sendJson(res, 400, {
        error: quote.error || 'Some items in your basket are unavailable.',
        unavailableItems: quote.unavailableItems,
      });
    }

    const amountPaise = Math.round(quote.totalInr * 100);
    if (amountPaise < 100) {
      return sendJson(res, 400, {
        error: 'Minimum payable amount for Razorpay is ₹1.00.',
      });
    }
    try {
      const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
      const rzpOrder = await rzp.orders.create({
        amount: amountPaise,
        currency: 'INR',
        receipt: 'dk_' + crypto.randomBytes(5).toString('hex'),
        notes: {
          userId: user.id,
          subtotalInr: String(quote.subtotalInr),
          discountInr: String(quote.discountInr),
          deliveryFeeInr: String(quote.deliveryFeeInr),
        },
      });

      return sendJson(res, 200, {
        configured: true,
        mode: isLiveMode ? 'live' : 'test',
        keyId,
        razorpayOrderId: rzpOrder.id,
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency,
        quote,
      });
    } catch (err) {
      const desc = err?.error?.description || err?.message || 'Failed to create Razorpay order.';
      const isAuthErr = desc === 'Authentication failed' || err?.statusCode === 401;
      const msg = isAuthErr
        ? 'Razorpay API authentication failed. Please verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env match your Razorpay Dashboard keys and restart the backend.'
        : desc;
      return sendJson(res, isAuthErr ? 401 : 500, { error: msg });
    }
  }

  // Standard Razorpay Checkout aliases: POST /api/create-order & POST /api/verify-payment
  if (method === 'POST' && pathname === '/api/create-order') {
    const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    if (!keyId || !keySecret) {
      return sendJson(res, 500, { error: 'Razorpay credentials are not configured.' });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const amount = Math.round(Number(body.amount));
    const currency = String(body.currency || 'INR').trim().toUpperCase();
    const receipt = String(body.receipt || `dk_${crypto.randomBytes(5).toString('hex')}`).slice(0, 40);
    if (!Number.isFinite(amount) || amount < 100) {
      return sendJson(res, 400, { error: 'Amount must be at least 100 paise (₹1.00).' });
    }
    try {
      const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
      const rzpOrder = await rzp.orders.create({ amount, currency, receipt });
      return sendJson(res, 200, {
        order_id: rzpOrder.id,
        amount: rzpOrder.amount,
        currency: rzpOrder.currency,
        key_id: keyId,
      });
    } catch (err) {
      const desc = err?.error?.description || err?.message || 'Failed to create Razorpay order.';
      const isAuthErr = desc === 'Authentication failed' || err?.statusCode === 401;
      return sendJson(res, isAuthErr ? 401 : 500, { error: desc });
    }
  }

  if (method === 'POST' && pathname === '/api/verify-payment') {
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    if (!keySecret) {
      return sendJson(res, 500, { error: 'Razorpay secret is not configured.' });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }
    const orderId = String(body.razorpay_order_id || '').trim();
    const paymentId = String(body.razorpay_payment_id || '').trim();
    const signature = String(body.razorpay_signature || '').trim();
    if (!orderId || !paymentId || !signature) {
      return sendJson(res, 400, {
        verified: false,
        error: 'Missing razorpay_order_id, razorpay_payment_id, or razorpay_signature.',
      });
    }
    const valid = validatePaymentVerification(
      { order_id: orderId, payment_id: paymentId },
      signature,
      keySecret
    );
    if (!valid) {
      return sendJson(res, 400, {
        verified: false,
        error: 'Payment signature mismatch. Order was not marked as paid.',
      });
    }
    return sendJson(res, 200, { verified: true, ok: true });
  }

  // --- RAZORPAY WEBHOOK (RAW BODY SIGNATURE VERIFICATION + DEDUPLICATION) ---
  if (method === 'POST' && pathname === '/api/payments/razorpay/webhook') {
    const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      return sendJson(res, 503, {
        error: 'RAZORPAY_WEBHOOK_SECRET is not configured on the server.',
      });
    }

    const signature = String(req.headers['x-razorpay-signature'] || '').trim();
    if (!signature) {
      return sendJson(res, 400, { error: 'Missing x-razorpay-signature header.' });
    }

    let rawBody = '';
    try {
      rawBody = readRawBody ? await readRawBody(req, 256 * 1024) : JSON.stringify(await readJsonBody(req));
    } catch {
      return sendJson(res, 400, { error: 'Unable to read webhook body.' });
    }

    const valid = validateWebhookSignature(rawBody, signature, webhookSecret);
    if (!valid) {
      return sendJson(res, 400, { error: 'Invalid Razorpay webhook signature.' });
    }

    let event;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return sendJson(res, 400, { error: 'Invalid webhook JSON.' });
    }

    const eventType = String(event?.event || 'unknown');
    const paymentEntity = event?.payload?.payment?.entity || {};
    const orderEntity = event?.payload?.order?.entity || {};
    const rzpOrderId = paymentEntity.order_id || orderEntity.id || null;
    const rzpPaymentId = paymentEntity.id || null;
    const eventId =
      String(req.headers['x-razorpay-event-id'] || '').trim() ||
      `${eventType}:${rzpPaymentId || rzpOrderId || crypto.randomBytes(8).toString('hex')}`;

    const existingEvent = db
      .prepare('SELECT event_id FROM payment_webhook_events WHERE event_id = ?')
      .get(eventId);
    if (existingEvent) {
      return sendJson(res, 200, { ok: true, deduplicated: true });
    }

    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO payment_webhook_events (
          event_id, event_type, razorpay_order_id, razorpay_payment_id, payload_status, received_at
        ) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        eventId,
        eventType,
        rzpOrderId,
        rzpPaymentId,
        paymentEntity.status || orderEntity.status || null,
        now
      );

      if (rzpOrderId) {
        const orderRow = db
          .prepare('SELECT id, order_status, payment_status FROM orders WHERE razorpay_order_id = ?')
          .get(rzpOrderId);

        if (orderRow) {
          if (eventType === 'payment.captured' || eventType === 'order.paid') {
            const nextOrderStatus =
              orderRow.order_status === 'Pending confirmation' ? 'Confirmed' : orderRow.order_status;
            db.prepare(
              `UPDATE orders
               SET payment_status = 'paid',
                   razorpay_payment_id = COALESCE(razorpay_payment_id, ?),
                   order_status = ?,
                   updated_at = ?
               WHERE id = ?`
            ).run(rzpPaymentId, nextOrderStatus, now, orderRow.id);
          } else if (eventType === 'payment.failed' && orderRow.payment_status !== 'paid') {
            db.prepare(
              `UPDATE orders
               SET payment_status = 'failed',
                   updated_at = ?
               WHERE id = ?`
            ).run(now, orderRow.id);
          }
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return sendJson(res, 200, { ok: true, event: eventType });
  }

  // --- ORDERS ---
  if (method === 'POST' && pathname === '/api/orders') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Please sign in to place an order.' });

    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }

    const idempotencyKey = String(body.idempotencyKey || '').trim().slice(0, 80);
    if (idempotencyKey) {
      const existing = db
        .prepare('SELECT * FROM orders WHERE idempotency_key = ? AND user_id = ?')
        .get(idempotencyKey, user.id);
      if (existing) {
        return sendJson(res, 200, { order: hydrateOrderRow(existing), deduplicated: true });
      }
    }

    const customerName = String(body.customerName || user.name || '').trim();
    const customerPhone = String(body.customerPhone || user.phone || '').trim();
    const deliverySlot = String(body.deliverySlot || '10 mins Express').trim();
    const paymentMethod = String(body.paymentMethod || 'cod').toLowerCase();
    const addr = body.address || {};

    if (customerName.length < 2) return sendJson(res, 400, { error: 'Customer name is required.' });
    if (!isValidPhone(customerPhone)) {
      return sendJson(res, 400, { error: 'Valid 10-digit mobile number is required.' });
    }
    if (
      !addr ||
      String(addr.line1 || '').trim().length < 3 ||
      String(addr.city || '').trim().length < 2 ||
      !isValidPincode(String(addr.pincode || '').trim())
    ) {
      return sendJson(res, 400, {
        error: 'Complete delivery address with street, city, and 6-digit PIN code is required.',
      });
    }

    const serviceability = checkDeliveryServiceability({
      lat: addr.latitude ?? null,
      lng: addr.longitude ?? null,
      city: String(addr.city || '').trim(),
      pincode: String(addr.pincode || '').trim(),
    });
    if (!serviceability.serviceable) {
      return sendJson(res, 400, {
        error: serviceability.message || 'Sorry, delivery is not available at your location yet.',
      });
    }
    if (!['cod', 'razorpay'].includes(paymentMethod)) {
      return sendJson(res, 400, { error: 'Unsupported payment method.' });
    }

    const quote = calculateCartQuote(body.items, body.couponCode);
    if (!quote.valid) {
      return sendJson(res, 400, {
        error: quote.error || 'One or more items are unavailable or out of stock.',
        unavailableItems: quote.unavailableItems,
      });
    }

    let paymentStatus = 'pending';
    let orderStatus = 'Pending confirmation';
    let razorpayOrderId = null;
    let razorpayPaymentId = null;

    if (paymentMethod === 'razorpay') {
      const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
      const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
      if (!keyId || !keySecret || (!keyId.startsWith('rzp_test_') && !keyId.startsWith('rzp_live_'))) {
        return sendJson(res, 503, {
          error:
            'Razorpay is not configured on the server. Choose Cash on Delivery or configure Razorpay keys.',
        });
      }
      razorpayOrderId = String(body.razorpayOrderId || '').trim();
      razorpayPaymentId = String(body.razorpayPaymentId || '').trim();
      const razorpaySignature = String(body.razorpaySignature || '').trim();
      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return sendJson(res, 400, { error: 'Missing Razorpay payment verification details.' });
      }

      const duplicatePayment = db
        .prepare('SELECT * FROM orders WHERE razorpay_payment_id = ?')
        .get(razorpayPaymentId);
      if (duplicatePayment) {
        if (duplicatePayment.user_id === user.id) {
          return sendJson(res, 200, {
            order: hydrateOrderRow(duplicatePayment),
            deduplicated: true,
          });
        }
        return sendJson(res, 409, { error: 'This payment has already been processed.' });
      }

      const isSignatureValid = validatePaymentVerification(
        { order_id: razorpayOrderId, payment_id: razorpayPaymentId },
        razorpaySignature,
        keySecret
      );
      if (!isSignatureValid) {
        return sendJson(res, 400, {
          error: 'Razorpay payment signature verification failed. Order was not marked as paid.',
        });
      }
      paymentStatus = 'paid';
      orderStatus = 'Confirmed';
    }

    const orderId = 'ord_' + crypto.randomBytes(8).toString('hex');
    const orderNumber = generateOrderNumber();
    const now = new Date().toISOString();
    const cleanAddress = {
      label: String(addr.label || addr.addressType || 'Delivery').trim(),
      addressType: String(addr.addressType || 'Home').trim(),
      recipientName: customerName,
      phone: customerPhone,
      houseNo: String(addr.houseNo || '').trim(),
      street: String(addr.street || '').trim(),
      area: String(addr.area || '').trim(),
      line1: String(addr.line1).trim(),
      line2: String(addr.line2 || '').trim(),
      city: String(addr.city).trim(),
      state: String(addr.state || 'Karnataka').trim(),
      pincode: String(addr.pincode).trim(),
      latitude: addr.latitude ?? null,
      longitude: addr.longitude ?? null,
      deliveryInstructions: String(addr.deliveryInstructions || '').trim(),
      distanceKm: serviceability.distanceKm,
      nearestStore: serviceability.nearestStore?.name || null,
    };

    db.exec('BEGIN');
    try {
      for (const item of quote.items) {
        const cur = db
          .prepare('SELECT stock_qty FROM product_variants WHERE product_id = ? AND id = ?')
          .get(item.productId, item.variantId);
        if (!cur || cur.stock_qty < item.quantity) {
          throw new Error(`INSUFFICIENT_STOCK:${item.productName}`);
        }
        db.prepare(
          'UPDATE product_variants SET stock_qty = stock_qty - ? WHERE product_id = ? AND id = ?'
        ).run(item.quantity, item.productId, item.variantId);

        const remaining = db
          .prepare('SELECT COALESCE(SUM(stock_qty), 0) AS total_qty FROM product_variants WHERE product_id = ?')
          .get(item.productId).total_qty;
        if (remaining <= 0) {
          db.prepare('UPDATE products SET in_stock = 0 WHERE id = ?').run(item.productId);
        }
      }

      db.prepare(
        `INSERT INTO orders (
          id, order_number, user_id, customer_name, customer_phone, customer_email,
          address_json, delivery_slot, coupon_code, payment_method, payment_status,
          razorpay_order_id, razorpay_payment_id, order_status,
          subtotal_inr, discount_inr, delivery_fee_inr, tax_inr, total_inr,
          idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        orderId,
        orderNumber,
        user.id,
        customerName,
        customerPhone,
        user.email || null,
        JSON.stringify(cleanAddress),
        deliverySlot,
        quote.appliedCoupon || null,
        paymentMethod,
        paymentStatus,
        razorpayOrderId,
        razorpayPaymentId,
        orderStatus,
        quote.subtotalInr,
        quote.discountInr,
        quote.deliveryFeeInr,
        quote.taxInr,
        quote.totalInr,
        idempotencyKey || null,
        now,
        now
      );

      const insertItem = db.prepare(
        `INSERT INTO order_items (
          order_id, product_id, variant_id, product_name, brand, pack_size,
          unit_price_inr, unit_mrp_inr, quantity, line_total_inr, image
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const item of quote.items) {
        insertItem.run(
          orderId,
          item.productId,
          item.variantId,
          item.productName,
          item.brand,
          item.packSize,
          item.unitPriceInr,
          item.unitMrpInr,
          item.quantity,
          item.lineTotalInr,
          item.image
        );
      }

      db.prepare('DELETE FROM carts WHERE user_id = ?').run(user.id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      if (String(err.message || '').startsWith('INSUFFICIENT_STOCK:')) {
        return sendJson(res, 409, {
          error: `${err.message.split(':')[1]} ran out of stock just now. Please review your basket.`,
        });
      }
      throw err;
    }

    const created = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    return sendJson(res, 201, { order: hydrateOrderRow(created) });
  }

  if (method === 'GET' && pathname === '/api/orders') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const rows = db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC')
      .all(user.id);
    return sendJson(res, 200, { orders: rows.map(hydrateOrderRow) });
  }

  const orderDetailMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
  if (method === 'GET' && orderDetailMatch) {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const key = decodeURIComponent(orderDetailMatch[1]);
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?')
      .get(key, key.toUpperCase());
    if (!row) return sendJson(res, 404, { error: 'Order not found.' });
    if (row.user_id !== user.id && user.role !== 'admin') {
      return sendJson(res, 403, { error: 'Forbidden.' });
    }
    return sendJson(res, 200, { order: hydrateOrderRow(row) });
  }

  const orderCancelMatch = pathname.match(/^\/api\/orders\/([^/]+)\/cancel$/);
  if (method === 'POST' && orderCancelMatch) {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const key = decodeURIComponent(orderCancelMatch[1]);
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?')
      .get(key, key.toUpperCase());
    if (!row) return sendJson(res, 404, { error: 'Order not found.' });
    if (row.user_id !== user.id && user.role !== 'admin') {
      return sendJson(res, 403, { error: 'Forbidden.' });
    }
    if (!['Pending confirmation', 'Confirmed'].includes(row.order_status)) {
      return sendJson(res, 400, {
        error: `Order cannot be cancelled once it is "${row.order_status}".`,
      });
    }

    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(row.id);
    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      for (const it of items) {
        db.prepare(
          'UPDATE product_variants SET stock_qty = stock_qty + ? WHERE product_id = ? AND id = ?'
        ).run(it.quantity, it.product_id, it.variant_id);
        db.prepare('UPDATE products SET in_stock = 1 WHERE id = ?').run(it.product_id);
      }
      db.prepare('UPDATE orders SET order_status = ?, updated_at = ? WHERE id = ?').run(
        'Cancelled',
        now,
        row.id
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id);
    return sendJson(res, 200, { order: hydrateOrderRow(updated) });
  }

  const reorderMatch = pathname.match(/^\/api\/orders\/([^/]+)\/reorder$/);
  if (method === 'POST' && reorderMatch) {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const key = decodeURIComponent(reorderMatch[1]);
    const row = db
      .prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?')
      .get(key, key.toUpperCase());
    if (!row) return sendJson(res, 404, { error: 'Order not found.' });
    if (row.user_id !== user.id && user.role !== 'admin') {
      return sendJson(res, 403, { error: 'Forbidden.' });
    }

    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(row.id);
    const eligibleItems = [];
    const skippedItems = [];
    for (const it of items) {
      const p = getProductByIdFromDb(it.product_id);
      const v = p?.variants.find((vr) => vr.id === it.variant_id) || p?.variants[0];
      if (!p || !v || !p.inStock || (v.stockQty ?? 0) <= 0) {
        skippedItems.push(it.product_name);
        continue;
      }
      eligibleItems.push({
        product: p,
        variant: v,
        quantity: Math.min(it.quantity, v.stockQty ?? 20),
      });
    }
    return sendJson(res, 200, { eligibleItems, skippedItems });
  }

  // --- CUSTOMER INVOICES ---
  if (method === 'GET' && pathname === '/api/account/invoices') {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const rows = db
      .prepare('SELECT * FROM invoices WHERE customer_id = ? ORDER BY created_at DESC')
      .all(user.id);
    return sendJson(res, 200, { invoices: rows.map(hydrateInvoiceRow) });
  }

  const invJsonMatch = pathname.match(/^\/api\/orders\/([^/]+)\/invoice$/);
  if (method === 'GET' && invJsonMatch) {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const key = decodeURIComponent(invJsonMatch[1]);
    const orderRow = db
      .prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?')
      .get(key, key.toUpperCase());
    if (!orderRow) return sendJson(res, 404, { error: 'Order not found.' });
    if (orderRow.user_id !== user.id && user.role !== 'admin') {
      return sendJson(res, 403, { error: 'Forbidden.' });
    }
    try {
      const { invoice } = createOrGetInvoiceForOrder(orderRow.id);
      return sendJson(res, 200, { invoice: hydrateInvoiceRow(invoice) });
    } catch (err) {
      return sendJson(res, err.status || 400, { error: err.message });
    }
  }

  const invPdfMatch = pathname.match(/^\/api\/orders\/([^/]+)\/invoice\/pdf$/);
  if (method === 'GET' && invPdfMatch) {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const key = decodeURIComponent(invPdfMatch[1]);
    const orderRow = db
      .prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?')
      .get(key, key.toUpperCase());
    if (!orderRow) return sendJson(res, 404, { error: 'Order not found.' });
    if (orderRow.user_id !== user.id && user.role !== 'admin') {
      return sendJson(res, 403, { error: 'Forbidden.' });
    }
    try {
      const { invoice } = createOrGetInvoiceForOrder(orderRow.id);
      const { pdfBuffer } = await ensureInvoicePdfBuffer(invoice);
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${invoice.invoice_number}.pdf"`,
        'Content-Length': pdfBuffer.length,
        'Cache-Control': 'private, no-store',
      });
      res.end(pdfBuffer);
      return;
    } catch (err) {
      return sendJson(res, err.status || 400, { error: err.message });
    }
  }

  const invDemoPdfMatch = pathname.match(/^\/api\/orders\/([^/]+)\/invoice\/demo-pdf$/);
  if (method === 'GET' && invDemoPdfMatch) {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const key = decodeURIComponent(invDemoPdfMatch[1]);
    const orderRow = db
      .prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?')
      .get(key, key.toUpperCase());
    if (!orderRow) return sendJson(res, 404, { error: 'Order not found.' });
    if (orderRow.user_id !== user.id && user.role !== 'admin') {
      return sendJson(res, 403, { error: 'Forbidden.' });
    }
    const pdfBuffer = await generateDemoSampleInvoicePdfBuffer(orderRow);
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="DEMO-${orderRow.order_number}.pdf"`,
      'Content-Length': pdfBuffer.length,
      'Cache-Control': 'private, no-store',
    });
    res.end(pdfBuffer);
    return;
  }

  // Resend Email Status Webhook (accepted -> delivered / bounced)
  if (method === 'POST' && pathname === '/api/webhooks/resend') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid webhook payload.' });
    }
    const type = String(body.type || '');
    const emailId = String(body.data?.email_id || '').trim();
    if (emailId) {
      const now = new Date().toISOString();
      if (type === 'email.delivered') {
        db.prepare(
          "UPDATE invoices SET email_status = 'delivered', email_sent_at = COALESCE(email_sent_at, ?), email_error = NULL, updated_at = ? WHERE resend_email_id = ?"
        ).run(now, now, emailId);
      } else if (type === 'email.bounced' || type === 'email.complained') {
        db.prepare(
          "UPDATE invoices SET email_status = 'failed', email_error = ?, updated_at = ? WHERE resend_email_id = ?"
        ).run(`Resend reported ${type}`, now, emailId);
      }
    }
    return sendJson(res, 200, { ok: true });
  }

  const invEmailMatch = pathname.match(/^\/api\/orders\/([^/]+)\/invoice\/email$/);
  if (method === 'POST' && invEmailMatch) {
    if (!enforceRateLimit('invoice-email', 8, 15 * 60 * 1000)) return;
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const key = decodeURIComponent(invEmailMatch[1]);
    const orderRow = db
      .prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?')
      .get(key, key.toUpperCase());
    if (!orderRow) return sendJson(res, 404, { error: 'Order not found.' });
    if (orderRow.user_id !== user.id && user.role !== 'admin') {
      return sendJson(res, 403, { error: 'Forbidden.' });
    }
    try {
      const { invoice } = createOrGetInvoiceForOrder(orderRow.id);
      const result = await sendInvoiceEmail(invoice.id, { isRetry: true });
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, err.status || 400, { error: err.message });
    }
  }

function buildDemoRoute(storeLat, storeLng, destLat, destLng) {
  const steps = 12;
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Slight sinusoidal road-curve offset in the middle of the route for realism
    const curve = Math.sin(t * Math.PI) * 0.0022;
    points.push([
      Number((storeLat + (destLat - storeLat) * t + curve).toFixed(6)),
      Number((storeLng + (destLng - storeLng) * t - curve * 0.7).toFixed(6)),
    ]);
  }
  return points;
}

function hydrateDemoTracking(row) {
  return {
    orderId: row.order_id,
    demoMode: true,
    partner: {
      name: row.partner_name,
      role: 'Delivery Partner',
      vehicle: row.vehicle_type,
      vehicleNumber: row.vehicle_number,
      rating: row.partner_rating,
    },
    store: {
      name: row.store_name,
      lat: row.store_lat,
      lng: row.store_lng,
    },
    destination: {
      lat: row.dest_lat,
      lng: row.dest_lng,
      isDemoFallback: Boolean(row.dest_is_demo),
    },
    route: JSON.parse(row.route_json || '[]'),
    progressPct: row.progress_pct,
    simStageIndex: row.sim_stage_index,
    simStatus: row.sim_status,
    delayMins: row.delay_mins,
    totalEtaMins: row.total_eta_mins,
    timestamps: JSON.parse(row.timestamps_json || '{}'),
    updatedAt: row.updated_at,
  };
}

function getOrInitDemoTracking(orderRow) {
  const existing = db.prepare('SELECT * FROM demo_tracking WHERE order_id = ?').get(orderRow.id);
  if (existing) return hydrateDemoTracking(existing);

  let addr = {};
  try {
    addr = JSON.parse(orderRow.address_json || '{}');
  } catch {
    addr = {};
  }

  const hasCoords =
    addr.latitude !== null &&
    addr.latitude !== undefined &&
    addr.longitude !== null &&
    addr.longitude !== undefined &&
    Number.isFinite(Number(addr.latitude)) &&
    Number.isFinite(Number(addr.longitude));

  let hub = STORE_HUBS[0];
  if (hasCoords) {
    let minKm = Infinity;
    for (const h of STORE_HUBS) {
      const d = haversineKm(Number(addr.latitude), Number(addr.longitude), h.lat, h.lng);
      if (d < minKm) {
        minKm = d;
        hub = h;
      }
    }
  } else {
    const city = String(addr.city || '').toLowerCase();
    const matched = STORE_HUBS.find((h) => city.includes(h.city.toLowerCase()));
    if (matched) hub = matched;
  }

  const destLat = hasCoords ? Number(addr.latitude) : Number((hub.lat + 0.015).toFixed(6));
  const destLng = hasCoords ? Number(addr.longitude) : Number((hub.lng + 0.014).toFixed(6));
  const destIsDemo = hasCoords ? 0 : 1;
  const route = buildDemoRoute(hub.lat, hub.lng, destLat, destLng);
  const now = new Date().toISOString();
  const initialTimestamps = {
    0: orderRow.created_at || now,
    1: orderRow.payment_status === 'paid' ? orderRow.created_at || now : null,
  };

  db.prepare(
    `INSERT INTO demo_tracking (
      order_id, user_id, store_name, store_lat, store_lng,
      dest_lat, dest_lng, dest_is_demo, route_json,
      progress_pct, sim_stage_index, sim_status, delay_mins, total_eta_mins,
      timestamps_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'idle', 0, 18, ?, ?)`
  ).run(
    orderRow.id,
    orderRow.user_id,
    hub.name,
    hub.lat,
    hub.lng,
    destLat,
    destLng,
    destIsDemo,
    JSON.stringify(route),
    JSON.stringify(initialTimestamps),
    now
  );

  return hydrateDemoTracking(
    db.prepare('SELECT * FROM demo_tracking WHERE order_id = ?').get(orderRow.id)
  );
}

  // --- DEMO DELIVERY TRACKING (ISOLATED FROM REAL ORDERS) ---
  const trackGetMatch = pathname.match(/^\/api\/orders\/([^/]+)\/tracking$/);
  if (method === 'GET' && trackGetMatch) {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const key = decodeURIComponent(trackGetMatch[1]);
    const orderRow = db
      .prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?')
      .get(key, key.toUpperCase());
    if (!orderRow) return sendJson(res, 404, { error: 'Order not found.' });
    if (orderRow.user_id !== user.id && user.role !== 'admin') {
      return sendJson(res, 403, { error: 'Forbidden.' });
    }
    const tracking = getOrInitDemoTracking(orderRow);
    return sendJson(res, 200, { order: hydrateOrderRow(orderRow), tracking });
  }

  const trackDemoMatch = pathname.match(/^\/api\/orders\/([^/]+)\/tracking\/demo$/);
  if (method === 'POST' && trackDemoMatch) {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    const key = decodeURIComponent(trackDemoMatch[1]);
    const orderRow = db
      .prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?')
      .get(key, key.toUpperCase());
    if (!orderRow) return sendJson(res, 404, { error: 'Order not found.' });
    if (orderRow.user_id !== user.id && user.role !== 'admin') {
      return sendJson(res, 403, { error: 'Forbidden.' });
    }

    let body = {};
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid request body.' });
    }

    const current = getOrInitDemoTracking(orderRow);
    const action = String(body.action || '').trim();
    const now = new Date().toISOString();
    let { progressPct, simStageIndex, simStatus, delayMins, timestamps } = current;

    if (action === 'start') {
      simStatus = 'running';
      simStageIndex = Math.max(simStageIndex, 2);
      timestamps = { ...timestamps, 0: timestamps[0] || orderRow.created_at, 1: timestamps[1] || now, 2: now };
    } else if (action === 'pause') {
      if (simStatus === 'running') simStatus = 'paused';
    } else if (action === 'resume') {
      if (simStatus === 'paused') simStatus = 'running';
    } else if (action === 'reset') {
      progressPct = 0;
      simStageIndex = 0;
      simStatus = 'idle';
      delayMins = 0;
      timestamps = {
        0: orderRow.created_at || now,
        1: orderRow.payment_status === 'paid' ? orderRow.created_at || now : null,
      };
    } else if (action === 'complete') {
      progressPct = 100;
      simStageIndex = 6;
      simStatus = 'completed';
      for (let i = 0; i <= 6; i++) {
        if (!timestamps[i]) timestamps[i] = now;
      }
    } else if (action === 'delay') {
      delayMins = Math.min(30, delayMins + 4);
    } else if (action === 'sync') {
      if (typeof body.progressPct === 'number') {
        progressPct = Math.max(0, Math.min(100, Number(body.progressPct)));
      }
      if (typeof body.simStageIndex === 'number') {
        simStageIndex = Math.max(0, Math.min(6, Math.round(body.simStageIndex)));
      }
      if (progressPct >= 100 || simStageIndex >= 6) {
        progressPct = 100;
        simStageIndex = 6;
        simStatus = 'completed';
      }
      if (body.timestamps && typeof body.timestamps === 'object') {
        timestamps = { ...timestamps, ...body.timestamps };
      }
    } else {
      return sendJson(res, 400, { error: 'Unsupported demo tracking action.' });
    }

    db.prepare(
      `UPDATE demo_tracking
       SET progress_pct = ?, sim_stage_index = ?, sim_status = ?, delay_mins = ?, timestamps_json = ?, updated_at = ?
       WHERE order_id = ?`
    ).run(progressPct, simStageIndex, simStatus, delayMins, JSON.stringify(timestamps), now, orderRow.id);

    if (
      simStatus === 'completed' &&
      orderRow.order_status !== 'Delivered' &&
      orderRow.order_status !== 'Cancelled' &&
      orderRow.order_status !== 'Refunded'
    ) {
      const nextPayStatus =
        orderRow.payment_method === 'cod' ? 'paid' : orderRow.payment_status;
      db.prepare(
        'UPDATE orders SET order_status = ?, payment_status = ?, delivery_date = COALESCE(delivery_date, ?), updated_at = ? WHERE id = ?'
      ).run('Delivered', nextPayStatus, now, now, orderRow.id);

      try {
        const { created, invoice } = createOrGetInvoiceForOrder(orderRow.id);
        await ensureInvoicePdfBuffer(invoice);
        if (created || invoice.email_status === 'pending') {
          await sendInvoiceEmail(invoice.id, { isRetry: false });
        }
      } catch (err) {
        console.error('[Tracking Delivery Invoice Error]', err?.message || err);
      }
    }

    const updated = db.prepare('SELECT * FROM demo_tracking WHERE order_id = ?').get(orderRow.id);
    const updatedOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderRow.id);
    return sendJson(res, 200, {
      tracking: hydrateDemoTracking(updated),
      order: hydrateOrderRow(updatedOrder),
    });
  }

  // --- ADMIN ---
  if (pathname.startsWith('/api/admin/')) {
    const user = getAuthUser(req);
    if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
    if (user.role !== 'admin') return sendJson(res, 403, { error: 'Admin privileges required.' });

    if (method === 'GET' && pathname === '/api/admin/orders') {
      const status = (url.searchParams.get('status') || '').trim();
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const date = (url.searchParams.get('date') || '').trim();

      let rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 200').all();
      if (status) rows = rows.filter((r) => r.order_status === status);
      if (date) rows = rows.filter((r) => r.created_at.startsWith(date));
      if (q) {
        rows = rows.filter(
          (r) =>
            r.order_number.toLowerCase().includes(q) ||
            r.customer_name.toLowerCase().includes(q) ||
            r.customer_phone.toLowerCase().includes(q)
        );
      }
      return sendJson(res, 200, { orders: rows.map(hydrateOrderRow), statuses: ORDER_STATUSES });
    }

    if (method === 'GET' && pathname === '/api/admin/invoices') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const emailStatus = (url.searchParams.get('emailStatus') || '').trim().toLowerCase();
      let rows = db.prepare('SELECT * FROM invoices ORDER BY created_at DESC LIMIT 200').all();
      let hydrated = rows.map(hydrateInvoiceRow);
      if (emailStatus) {
        hydrated = hydrated.filter((i) => i.emailStatus.toLowerCase() === emailStatus);
      }
      if (q) {
        hydrated = hydrated.filter(
          (i) =>
            i.invoiceNumber.toLowerCase().includes(q) ||
            i.orderNumber.toLowerCase().includes(q) ||
            (i.snapshot?.customer?.name || '').toLowerCase().includes(q) ||
            (i.snapshot?.customer?.email || '').toLowerCase().includes(q)
        );
      }
      return sendJson(res, 200, { invoices: hydrated });
    }

    const adminRetryMatch = pathname.match(/^\/api\/admin\/invoices\/([^/]+)\/retry-email$/);
    if (method === 'POST' && adminRetryMatch) {
      if (!enforceRateLimit('admin-invoice-email', 15, 15 * 60 * 1000)) return;
      const invoiceId = decodeURIComponent(adminRetryMatch[1]);
      try {
        const result = await sendInvoiceEmail(invoiceId, { isRetry: true });
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, err.status || 400, { error: err.message });
      }
    }

    const adminStatusMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
    if (method === 'PATCH' && adminStatusMatch) {
      const key = decodeURIComponent(adminStatusMatch[1]);
      const row = db
        .prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?')
        .get(key, key.toUpperCase());
      if (!row) return sendJson(res, 404, { error: 'Order not found.' });

      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid request body.' });
      }
      const nextStatus = String(body.orderStatus || '').trim();
      const allowedNext = ALLOWED_TRANSITIONS[row.order_status] || [];
      if (!ORDER_STATUSES.includes(nextStatus) || !allowedNext.includes(nextStatus)) {
        return sendJson(res, 400, {
          error: `Invalid status transition from "${row.order_status}" to "${nextStatus}".`,
        });
      }

      const now = new Date().toISOString();
      let paymentStatus = row.payment_status;
      if (nextStatus === 'Delivered' && row.payment_method === 'cod' && body.paymentStatus !== 'pending') {
        paymentStatus = 'paid';
      } else if (nextStatus === 'Refunded') {
        paymentStatus = 'refunded';
      }

      const deliveryDate = nextStatus === 'Delivered' ? row.delivery_date || now : row.delivery_date;

      db.prepare(
        'UPDATE orders SET order_status = ?, payment_status = ?, delivery_date = ?, updated_at = ? WHERE id = ?'
      ).run(nextStatus, paymentStatus, deliveryDate, now, row.id);

      let invoiceResult = null;
      if (nextStatus === 'Delivered') {
        try {
          const { created, invoice } = createOrGetInvoiceForOrder(row.id);
          await ensureInvoicePdfBuffer(invoice);
          if (created || invoice.email_status === 'pending') {
            invoiceResult = await sendInvoiceEmail(invoice.id, { isRetry: false });
          } else {
            invoiceResult = { invoice: hydrateInvoiceRow(invoice) };
          }
        } catch (err) {
          console.error('[Invoice Generation Error]', err?.message || err);
        }
      }

      const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id);
      return sendJson(res, 200, {
        order: hydrateOrderRow(updated),
        ...(invoiceResult ? { invoice: invoiceResult.invoice } : {}),
      });
    }

    const adminStockMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)\/stock$/);
    if (method === 'PATCH' && adminStockMatch) {
      const productId = decodeURIComponent(adminStockMatch[1]);
      const p = getProductByIdFromDb(productId);
      if (!p) return sendJson(res, 404, { error: 'Product not found.' });
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid request body.' });
      }
      if (typeof body.inStock === 'boolean') {
        db.prepare('UPDATE products SET in_stock = ? WHERE id = ?').run(
          body.inStock ? 1 : 0,
          productId
        );
      }
      if (body.variantId && typeof body.stockQty === 'number') {
        const qty = Math.max(0, Math.round(body.stockQty));
        db.prepare(
          'UPDATE product_variants SET stock_qty = ? WHERE product_id = ? AND id = ?'
        ).run(qty, productId, String(body.variantId));
      }
      return sendJson(res, 200, { product: getProductByIdFromDb(productId) });
    }
  }

  return false;
}
