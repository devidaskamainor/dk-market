import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { db } from './db.mjs';
import { STORE_POLICIES } from '../src/data/policies.ts';
import { escapeHtml, sendTransactionalEmail } from './emailService.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const INVOICE_DIR = process.env.INVOICE_STORAGE_DIR || path.join(__dirname, 'data', 'invoices');
const LOGO_PATH = path.join(ROOT_DIR, 'public', 'images', 'dk-market-logo.png');

fs.mkdirSync(INVOICE_DIR, { recursive: true });

function formatDate(iso) {
  if (!iso) return 'N/A';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return String(iso).slice(0, 10);
  }
}

function formatInr(amount) {
  return `Rs. ${Number(amount || 0).toFixed(2)}`;
}

export function hydrateInvoiceRow(row) {
  if (!row) return null;
  let snapshot = {};
  try {
    snapshot = JSON.parse(row.snapshot_json || '{}');
  } catch {
    snapshot = {};
  }
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    orderId: row.order_id,
    orderNumber: snapshot.orderNumber || '',
    customerId: row.customer_id,
    invoiceDate: row.invoice_date,
    deliveryDate: row.delivery_date,
    subtotalInr: row.subtotal,
    discountInr: row.discount_amount,
    deliveryChargeInr: row.delivery_charge,
    taxInr: row.tax_amount,
    totalInr: row.total_amount,
    amountPaidInr: row.amount_paid,
    currency: row.currency,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    razorpayPaymentId: row.razorpay_payment_id || null,
    emailStatus: row.email_status,
    emailAttemptCount: row.email_attempt_count,
    lastEmailAttemptAt: row.last_email_attempt_at || null,
    emailSentAt: row.email_sent_at || null,
    emailError: row.email_error || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    snapshot,
  };
}

function nextInvoiceNumberForYear(year) {
  const prefix = `DKM-${year}-`;
  const row = db
    .prepare('SELECT invoice_number FROM invoices WHERE invoice_number LIKE ? ORDER BY invoice_number DESC LIMIT 1')
    .get(`${prefix}%`);
  let seq = 1;
  if (row && row.invoice_number) {
    const tail = Number(row.invoice_number.slice(prefix.length));
    if (Number.isFinite(tail) && tail >= 1) seq = tail + 1;
  }
  return `${prefix}${String(seq).padStart(6, '0')}`;
}

export function createOrGetInvoiceForOrder(orderId) {
  const existing = db.prepare('SELECT * FROM invoices WHERE order_id = ?').get(orderId);
  if (existing) {
    return { created: false, invoice: existing };
  }

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) {
    const err = new Error('Order not found.');
    err.status = 404;
    throw err;
  }
  if (order.order_status !== 'Delivered') {
    const err = new Error(
      order.order_status === 'Cancelled'
        ? 'Invoices are not generated for cancelled orders.'
        : 'Invoice will be available after the order is delivered.'
    );
    err.status = 400;
    throw err;
  }

  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(order.id);
  const userRow = db.prepare('SELECT email FROM users WHERE id = ?').get(order.user_id);
  const customerEmail = order.customer_email || userRow?.email || '';

  let address = {};
  try {
    address = JSON.parse(order.address_json || '{}');
  } catch {
    address = {};
  }

  const now = new Date().toISOString();
  const deliveryDate = order.delivery_date || order.updated_at || now;
  const year = new Date(now).getFullYear();

  const mrpSavings = items.reduce(
    (sum, it) => sum + Math.max(0, (it.unit_mrp_inr - it.unit_price_inr) * it.quantity),
    0
  );
  const amountPaid = order.payment_status === 'paid' ? order.total_inr : 0;

  const snapshot = {
    brand: {
      name: STORE_POLICIES.brandName,
      tagline: STORE_POLICIES.tagline,
      businessAddress: (process.env.BUSINESS_ADDRESS || '').trim(),
      contactEmail: (process.env.BUSINESS_EMAIL || STORE_POLICIES.support.email).trim(),
      supportPhone: STORE_POLICIES.support.phone,
      gstin: (process.env.BUSINESS_GSTIN || '').trim(),
    },
    orderNumber: order.order_number,
    orderDate: order.created_at,
    deliveryDate,
    deliverySlot: order.delivery_slot,
    customer: {
      name: order.customer_name,
      email: customerEmail,
      phone: order.customer_phone,
      address,
    },
    items: items.map((it, idx) => ({
      serial: idx + 1,
      sku: it.product_id,
      name: it.product_name,
      brand: it.brand,
      packSize: it.pack_size,
      quantity: it.quantity,
      unitPriceInr: it.unit_price_inr,
      unitMrpInr: it.unit_mrp_inr,
      discountInr: Number(Math.max(0, (it.unit_mrp_inr - it.unit_price_inr) * it.quantity).toFixed(2)),
      taxInr: 0,
      lineTotalInr: it.line_total_inr,
    })),
    summary: {
      subtotalInr: order.subtotal_inr,
      productSavingsInr: Number(mrpSavings.toFixed(2)),
      couponCode: order.coupon_code || '',
      couponDiscountInr: order.discount_inr,
      deliveryChargeInr: order.delivery_fee_inr,
      taxInr: order.tax_inr,
      totalInr: order.total_inr,
      amountPaidInr: amountPaid,
      paymentMethod: order.payment_method,
      paymentStatus: order.payment_status,
      razorpayPaymentId: order.razorpay_payment_id || null,
    },
  };

  const invoiceId = 'inv_' + crypto.randomBytes(8).toString('hex');
  db.exec('BEGIN IMMEDIATE');
  try {
    const doubleCheck = db.prepare('SELECT * FROM invoices WHERE order_id = ?').get(order.id);
    if (doubleCheck) {
      db.exec('COMMIT');
      return { created: false, invoice: doubleCheck };
    }

    const invoiceNumber = nextInvoiceNumberForYear(year);
    db.prepare(
      `INSERT INTO invoices (
        id, invoice_number, order_id, customer_id, invoice_date, delivery_date,
        subtotal, discount_amount, delivery_charge, tax_amount, total_amount, amount_paid,
        currency, payment_method, payment_status, razorpay_payment_id,
        email_status, email_attempt_count, snapshot_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, 'pending', 0, ?, ?, ?)`
    ).run(
      invoiceId,
      invoiceNumber,
      order.id,
      order.user_id,
      now,
      deliveryDate,
      order.subtotal_inr,
      order.discount_inr,
      order.delivery_fee_inr,
      order.tax_inr,
      order.total_inr,
      amountPaid,
      order.payment_method,
      order.payment_status,
      order.razorpay_payment_id || null,
      JSON.stringify(snapshot),
      now,
      now
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const createdRow = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  return { created: true, invoice: createdRow };
}

async function renderInvoicePdfBuffer(inv, { isDemoSample = false } = {}) {
  const snap = inv.snapshot;
  const brand = snap.brand || {};
  const cust = snap.customer || {};
  const addr = cust.address || {};
  const summary = snap.summary || {};

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header banner
    doc.rect(40, 36, 515, 64).fill(isDemoSample ? '#fff7ed' : '#f4faea');
    if (fs.existsSync(LOGO_PATH)) {
      try {
        doc.image(LOGO_PATH, 50, 46, { height: 42 });
      } catch {
        // Skip logo if unsupported format
      }
    }

    doc.fillColor('#2c5200').fontSize(18).font('Helvetica-Bold').text('DK MARKET', 110, 44);
    doc.fillColor('#4b5563').fontSize(9).font('Helvetica').text(brand.tagline || 'Fresh Products. Better Prices.', 110, 66);
    if (brand.businessAddress) {
      doc.text(brand.businessAddress, 110, 78, { width: 230 });
    }

    doc
      .fillColor(isDemoSample ? '#c25100' : '#111827')
      .fontSize(isDemoSample ? 12 : 15)
      .font('Helvetica-Bold')
      .text(isDemoSample ? 'DEMO SAMPLE INVOICE' : 'TAX / ORDER INVOICE', 340, 44, {
        align: 'right',
        width: 205,
      });
    doc.fontSize(9).font('Helvetica').fillColor('#374151');
    doc.text(`Invoice #: ${inv.invoiceNumber}`, 340, 65, { align: 'right', width: 205 });
    doc.text(`Issued: ${formatDate(inv.invoiceDate)}`, 340, 78, { align: 'right', width: 205 });

    // Metadata & Customer box
    let y = 114;
    doc.fillColor('#111827').font('Helvetica-Bold').fontSize(10).text('Order & Delivery Details', 40, y);
    doc.text('Billed & Delivered To', 310, y);
    y += 16;

    doc.font('Helvetica').fontSize(9).fillColor('#374151');
    doc.text(`Order ID: ${snap.orderNumber || inv.orderId}`, 40, y);
    doc.text(`Order Date: ${formatDate(snap.orderDate)}`, 40, y + 13);
    doc.text(`Delivery Date: ${formatDate(inv.deliveryDate)}`, 40, y + 26);
    doc.text(`Order Status: ${isDemoSample ? 'Demo Simulation' : 'Delivered'}`, 40, y + 39);
    if (brand.gstin && !isDemoSample) {
      doc.text(`GSTIN: ${brand.gstin}`, 40, y + 52);
    }

    doc.text(cust.name || 'Customer', 310, y);
    if (cust.email) doc.text(cust.email, 310, y + 13);
    if (cust.phone) doc.text(`Phone: +91 ${cust.phone}`, 310, y + 26);
    const addrText = [
      addr.line1,
      addr.line2,
      [addr.city, addr.state, addr.pincode].filter(Boolean).join(', '),
    ]
      .filter(Boolean)
      .join(', ');
    if (addrText) {
      doc.text(addrText, 310, y + 39, { width: 245 });
    }

    // Items Table
    y = 200;
    doc.rect(40, y, 515, 22).fill('#5e9400');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9);
    doc.text('#', 46, y + 7, { width: 22 });
    doc.text('Product (Pack)', 70, y + 7, { width: 175 });
    doc.text('SKU', 250, y + 7, { width: 70 });
    doc.text('Qty', 325, y + 7, { width: 32, align: 'right' });
    doc.text('Rate', 362, y + 7, { width: 58, align: 'right' });
    doc.text('Disc.', 424, y + 7, { width: 55, align: 'right' });
    doc.text('Total', 484, y + 7, { width: 65, align: 'right' });

    y += 26;
    doc.font('Helvetica').fontSize(9).fillColor('#1f2937');
    for (const item of snap.items || []) {
      if (y > 690) {
        doc.addPage();
        y = 50;
      }
      const label = `${item.name} (${item.packSize})`;
      doc.text(String(item.serial), 46, y, { width: 22 });
      doc.text(label, 70, y, { width: 175 });
      doc.text(String(item.sku || '').slice(0, 14), 250, y, { width: 70 });
      doc.text(String(item.quantity), 325, y, { width: 32, align: 'right' });
      doc.text(formatInr(item.unitPriceInr), 362, y, { width: 58, align: 'right' });
      doc.text(formatInr(item.discountInr), 424, y, { width: 55, align: 'right' });
      doc.text(formatInr(item.lineTotalInr), 484, y, { width: 65, align: 'right' });
      y += 22;
      doc.moveTo(40, y - 4).lineTo(555, y - 4).strokeColor('#e5e7eb').lineWidth(0.5).stroke();
    }

    // Summary Box
    y += 12;
    if (y > 640) {
      doc.addPage();
      y = 50;
    }
    const sumX = 330;
    const valW = 85;
    const rowLine = (label, val, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10.5 : 9.5).fillColor('#111827');
      doc.text(label, sumX, y, { width: 140 });
      doc.text(val, 470, y, { width: valW, align: 'right' });
      y += bold ? 18 : 15;
    };

    const outstanding = Math.max(0, Number(summary.totalInr || 0) - Number(summary.amountPaidInr || 0));

    rowLine('Item Subtotal:', formatInr(summary.subtotalInr));
    if (summary.productSavingsInr > 0) {
      rowLine('Product MRP Savings:', `- ${formatInr(summary.productSavingsInr)}`);
    }
    if (summary.couponDiscountInr > 0) {
      rowLine(
        `Coupon Discount${summary.couponCode ? ` (${summary.couponCode})` : ''}:`,
        `- ${formatInr(summary.couponDiscountInr)}`
      );
    }
    rowLine(
      'Delivery Charge:',
      summary.deliveryChargeInr === 0 ? 'FREE' : formatInr(summary.deliveryChargeInr)
    );
    rowLine('Taxes (GST Included):', formatInr(summary.taxInr));
    doc.moveTo(sumX, y - 2).lineTo(555, y - 2).strokeColor('#9ca3af').lineWidth(0.8).stroke();
    y += 4;
    rowLine('Final Payable:', formatInr(summary.totalInr), true);
    rowLine('Amount Paid:', formatInr(summary.amountPaidInr));
    if (outstanding > 0) {
      rowLine('Outstanding Amount:', formatInr(outstanding));
    }
    rowLine(
      'Payment:',
      `${String(summary.paymentMethod || '').toUpperCase()} (${summary.paymentStatus})`
    );
    if (summary.razorpayPaymentId) {
      rowLine('Razorpay Ref:', summary.razorpayPaymentId);
    }

    // Footer
    y += 18;
    doc.moveTo(40, y).lineTo(555, y).strokeColor('#e5e7eb').lineWidth(0.8).stroke();
    y += 10;
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(isDemoSample ? '#c25100' : '#2c5200').text(
      isDemoSample
        ? 'DEMO SAMPLE INVOICE — Simulated for local testing only (not a real tax invoice).'
        : 'Thank you for shopping with DK Market!',
      40,
      y
    );
    doc.font('Helvetica').fontSize(8.5).fillColor('#4b5563');
    doc.text(
      `Support: ${brand.contactEmail || STORE_POLICIES.support.email} | ${brand.supportPhone || STORE_POLICIES.support.phone}`,
      40,
      y + 14
    );
    doc.text(`Return & Refund Policy: ${STORE_POLICIES.returnsAndRefunds}`, 40, y + 27, {
      width: 515,
    });
    doc.text('This is a computer-generated invoice and does not require a physical signature. • Page 1', 40, y + 54);

    doc.end();
  });
}

export async function ensureInvoicePdfBuffer(invoiceRow) {
  if (invoiceRow.pdf_storage_path && fs.existsSync(invoiceRow.pdf_storage_path)) {
    return {
      pdfBuffer: fs.readFileSync(invoiceRow.pdf_storage_path),
      filePath: invoiceRow.pdf_storage_path,
    };
  }

  const inv = hydrateInvoiceRow(invoiceRow);
  const filePath = path.join(INVOICE_DIR, `${inv.invoiceNumber}.pdf`);
  const pdfBuffer = await renderInvoicePdfBuffer(inv, { isDemoSample: false });

  fs.writeFileSync(filePath, pdfBuffer);
  db.prepare('UPDATE invoices SET pdf_storage_path = ?, updated_at = ? WHERE id = ?').run(
    filePath,
    new Date().toISOString(),
    inv.id
  );

  return { pdfBuffer, filePath };
}

export async function generateDemoSampleInvoicePdfBuffer(orderRow) {
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(orderRow.id);
  const now = new Date().toISOString();
  const demoInv = {
    id: 'demo_sample',
    invoiceNumber: `DEMO-${orderRow.order_number}`,
    orderId: orderRow.id,
    invoiceDate: now,
    deliveryDate: now,
    snapshot: {
      brand: {
        name: STORE_POLICIES.brandName,
        tagline: STORE_POLICIES.tagline,
        businessAddress: '',
        contactEmail: STORE_POLICIES.support.email,
        supportPhone: STORE_POLICIES.support.phone,
        gstin: '',
      },
      orderNumber: orderRow.order_number,
      orderDate: orderRow.created_at,
      deliveryDate: now,
      customer: {
        name: 'Demo Customer (Sample)',
        email: 'demo@dkmarket.in',
        phone: '9000000000',
        address: {
          line1: '123 Demo Residency, MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560001',
        },
      },
      items: items.map((it, idx) => ({
        serial: idx + 1,
        sku: it.product_id,
        name: it.product_name,
        packSize: it.pack_size,
        quantity: it.quantity,
        unitPriceInr: it.unit_price_inr,
        discountInr: 0,
        lineTotalInr: it.line_total_inr,
      })),
      summary: {
        subtotalInr: orderRow.subtotal_inr,
        productSavingsInr: 0,
        couponCode: orderRow.coupon_code || '',
        couponDiscountInr: orderRow.discount_inr,
        deliveryChargeInr: orderRow.delivery_fee_inr,
        taxInr: orderRow.tax_inr,
        totalInr: orderRow.total_inr,
        amountPaidInr: orderRow.payment_status === 'paid' ? orderRow.total_inr : 0,
        paymentMethod: orderRow.payment_method,
        paymentStatus: orderRow.payment_status,
        razorpayPaymentId: null,
      },
    },
  };
  return renderInvoicePdfBuffer(demoInv, { isDemoSample: true });
}

export async function sendInvoiceEmail(invoiceId, { isRetry = false } = {}) {
  const row = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  if (!row) {
    const err = new Error('Invoice not found.');
    err.status = 404;
    throw err;
  }

  // Prevent accidental duplicate sends if already accepted/delivered or retried too rapidly
  if (!isRetry && (row.email_status === 'accepted' || row.email_status === 'delivered')) {
    return { skipped: true, invoice: hydrateInvoiceRow(row), message: 'Invoice email already sent.' };
  }
  if (isRetry && row.last_email_attempt_at) {
    const elapsedMs = Date.now() - new Date(row.last_email_attempt_at).getTime();
    if (elapsedMs < 30 * 1000) {
      const err = new Error('Please wait at least 30 seconds before retrying the invoice email.');
      err.status = 429;
      throw err;
    }
  }

  const inv = hydrateInvoiceRow(row);
  const snap = inv.snapshot;
  const recipient = (snap.customer?.email || '').trim();
  const now = new Date().toISOString();

  if (!recipient) {
    db.prepare(
      `UPDATE invoices
       SET email_status = 'failed',
           email_attempt_count = email_attempt_count + 1,
           last_email_attempt_at = ?,
           email_error = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(now, 'Customer has no registered email address.', now, row.id);
    return {
      sent: false,
      invoice: hydrateInvoiceRow(db.prepare('SELECT * FROM invoices WHERE id = ?').get(row.id)),
    };
  }

  const { pdfBuffer } = await ensureInvoicePdfBuffer(row);
  const frontendUrl = (process.env.FRONTEND_URL || '').trim().replace(/\/$/, '');
  const viewOrderUrl = frontendUrl ? `${frontendUrl}/orders` : '';

  const customerName = snap.customer?.name || 'Customer';
  const subject = `DK Market Invoice for Your Delivered Order #${inv.orderNumber}`;
  const text = [
    `Hello ${customerName},`,
    '',
    'Thank you for shopping with DK Market!',
    `Your order #${inv.orderNumber} has been delivered successfully.`,
    'Your invoice is attached to this email for your records.',
    '',
    'Order Summary:',
    `- Invoice Number: ${inv.invoiceNumber}`,
    `- Order Date: ${formatDate(snap.orderDate)}`,
    `- Delivery Date: ${formatDate(inv.deliveryDate)}`,
    `- Total Amount: ₹${Number(inv.totalInr).toFixed(2)}`,
    `- Payment Method: ${String(inv.paymentMethod).toUpperCase()} (${inv.paymentStatus})`,
    ...(viewOrderUrl ? ['', `View Order: ${viewOrderUrl}`] : []),
    '',
    'Thank you for choosing DK Market.',
    'Regards,',
    'DK Market Team',
  ].join('\n');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1f2937;">
      <h2 style="color:#5e9400;">Thank you for shopping with DK Market!</h2>
      <p>Hello ${escapeHtml(customerName)},</p>
      <p>Your order <strong>#${escapeHtml(inv.orderNumber)}</strong> has been delivered successfully. Your PDF invoice is attached for your records.</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
        <tr><td style="padding:6px 0;color:#6b7280;">Invoice Number</td><td style="padding:6px 0;font-weight:bold;">${escapeHtml(inv.invoiceNumber)}</td></tr>
        <tr><td style="padding:6px 0;color:#6b7280;">Order Date</td><td style="padding:6px 0;">${escapeHtml(formatDate(snap.orderDate))}</td></tr>
        <tr><td style="padding:6px 0;color:#6b7280;">Delivery Date</td><td style="padding:6px 0;">${escapeHtml(formatDate(inv.deliveryDate))}</td></tr>
        <tr><td style="padding:6px 0;color:#6b7280;">Total Amount</td><td style="padding:6px 0;font-weight:bold;">₹${Number(inv.totalInr).toFixed(2)}</td></tr>
        <tr><td style="padding:6px 0;color:#6b7280;">Payment Method</td><td style="padding:6px 0;">${escapeHtml(String(inv.paymentMethod).toUpperCase())} (${escapeHtml(inv.paymentStatus)})</td></tr>
      </table>
      ${
        viewOrderUrl
          ? `<p style="margin:20px 0;"><a href="${escapeHtml(viewOrderUrl)}" style="background:#5e9400;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold;">View My Orders</a></p>`
          : ''
      }
      <p style="font-size:13px;color:#6b7280;">Regards,<br/>DK Market Team</p>
    </div>
  `;

  try {
    const mailRes = await sendTransactionalEmail({
      to: recipient,
      subject,
      text,
      html,
      attachments: [
        {
          filename: `${inv.invoiceNumber}.pdf`,
          content: pdfBuffer.toString('base64'),
        },
      ],
    });

    if (mailRes.sent) {
      db.prepare(
        `UPDATE invoices
         SET email_status = 'accepted',
             email_attempt_count = email_attempt_count + 1,
             last_email_attempt_at = ?,
             email_sent_at = ?,
             resend_email_id = ?,
             email_error = NULL,
             updated_at = ?
         WHERE id = ?`
      ).run(now, now, mailRes.id || null, now, row.id);
    } else {
      db.prepare(
        `UPDATE invoices
         SET email_status = 'failed',
             email_attempt_count = email_attempt_count + 1,
             last_email_attempt_at = ?,
             email_error = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(now, mailRes.error || 'Email service is not configured.', now, row.id);
    }
  } catch (err) {
    const safeMsg = String(err?.message || 'Email delivery failed.').slice(0, 200);
    db.prepare(
      `UPDATE invoices
       SET email_status = 'failed',
           email_attempt_count = email_attempt_count + 1,
           last_email_attempt_at = ?,
           email_error = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(now, safeMsg, now, row.id);
  }

  return {
    invoice: hydrateInvoiceRow(db.prepare('SELECT * FROM invoices WHERE id = ?').get(row.id)),
  };
}
