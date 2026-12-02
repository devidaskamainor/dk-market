import React from 'react';
import { FileDown, X } from 'lucide-react';
import { downloadInvoicePdf, InvoiceRecord } from '../services/api';
import '../components/Modals.css';

interface InvoicePreviewModalProps {
  invoice: InvoiceRecord | null;
  onClose: () => void;
}

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({ invoice, onClose }) => {
  if (!invoice) return null;
  const snap = invoice.snapshot || {};
  const cust = snap.customer || {};
  const addr = cust.address || {};
  const items = snap.items || [];
  const summary = snap.summary;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="bb-modal"
        style={{ maxWidth: 680 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Invoice ${invoice.invoiceNumber}`}
      >
        <div className="bb-modal__head">
          <div>
            <h3>DK Market Invoice • {invoice.invoiceNumber}</h3>
            <p>
              Order #{invoice.orderNumber} • Issued{' '}
              {new Date(invoice.invoiceDate).toLocaleDateString('en-IN')} • Delivered{' '}
              {new Date(invoice.deliveryDate).toLocaleDateString('en-IN')}
            </p>
          </div>
          <button type="button" className="bb-modal__close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div
          style={{
            background: '#f9fafb',
            border: '1px solid #e5e7eb',
            borderRadius: 8,
            padding: 12,
            marginBottom: 14,
            fontSize: 13,
          }}
        >
          <strong>{cust.name || 'Customer'}</strong>
          {cust.email ? ` (${cust.email})` : ''}
          {cust.phone ? ` • +91 ${cust.phone}` : ''}
          <div style={{ color: '#4b5563', marginTop: 4 }}>
            {[addr.line1, addr.line2, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ')}
          </div>
        </div>

        <div style={{ overflowX: 'auto', marginBottom: 14 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#5e9400', color: '#fff', textAlign: 'left' }}>
                <th style={{ padding: '7px 8px' }}>#</th>
                <th style={{ padding: '7px 8px' }}>Item</th>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>Qty</th>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>Rate</th>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.serial} style={{ borderBottom: '1px solid #e5e7eb' }}>
                  <td style={{ padding: '7px 8px' }}>{it.serial}</td>
                  <td style={{ padding: '7px 8px' }}>
                    {it.name} ({it.packSize})
                  </td>
                  <td style={{ padding: '7px 8px', textAlign: 'right' }}>{it.quantity}</td>
                  <td style={{ padding: '7px 8px', textAlign: 'right' }}>
                    ₹{it.unitPriceInr.toFixed(2)}
                  </td>
                  <td style={{ padding: '7px 8px', textAlign: 'right', fontWeight: 700 }}>
                    ₹{it.lineTotalInr.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ fontSize: 13, borderTop: '1px solid #e5e7eb', paddingTop: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span>Subtotal</span>
            <span>₹{invoice.subtotalInr.toFixed(2)}</span>
          </div>
          {invoice.discountInr > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, color: '#166534' }}>
              <span>Coupon Discount</span>
              <span>-₹{invoice.discountInr.toFixed(2)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span>Delivery Charge</span>
            <span>{invoice.deliveryChargeInr === 0 ? 'FREE' : `₹${invoice.deliveryChargeInr.toFixed(2)}`}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span>Taxes (GST Included)</span>
            <span>₹{invoice.taxInr.toFixed(2)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, marginTop: 6 }}>
            <span>Total ({String(invoice.paymentMethod).toUpperCase()} • {invoice.paymentStatus})</span>
            <span>₹{invoice.totalInr.toFixed(2)}</span>
          </div>
          {summary?.razorpayPaymentId && (
            <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4 }}>
              Razorpay Payment Ref: {summary.razorpayPaymentId}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 16, justifyContent: 'flex-end' }}>
          <button type="button" className="dk-btn-secondary" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="dk-btn-confirm"
            style={{ flex: 'none' }}
            onClick={() => downloadInvoicePdf(invoice.orderNumber, invoice.invoiceNumber)}
          >
            <FileDown size={14} style={{ verticalAlign: 'text-bottom' }} /> Download PDF
          </button>
        </div>
      </div>
    </div>
  );
};
