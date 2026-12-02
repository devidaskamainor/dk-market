import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FileDown, Mail, MapPin, Package, RotateCcw, XCircle } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { InvoicePreviewModal } from '../components/InvoicePreviewModal';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadInvoicePdf, InvoiceRecord, InvoiceSummary, OrderRecord } from '../services/api';
import { Product } from '../data/mockData';
import './StorePages.css';

const STATUS_BADGE = (status: string) => {
  if (status === 'Delivered') return 'dk-badge';
  if (status === 'Cancelled' || status === 'Refunded') return 'dk-badge dk-badge--red';
  return 'dk-badge dk-badge--orange';
};

export const OrdersPage: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { user, authLoading, setAuthModalOpen, addToBasket } = useApp();

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [previewInv, setPreviewInv] = useState<InvoiceRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    setErr('');
    if (id) {
      apiFetch<{ order: OrderRecord }>(`/api/orders/${encodeURIComponent(id)}`)
        .then((res) => setSelectedOrder(res.order))
        .catch((e) => setErr(e instanceof Error ? e.message : 'Unable to load order.'))
        .finally(() => setLoading(false));
    } else {
      apiFetch<{ orders: OrderRecord[] }>('/api/orders')
        .then((res) => setOrders(res.orders))
        .catch((e) => setErr(e instanceof Error ? e.message : 'Unable to load orders.'))
        .finally(() => setLoading(false));
    }
  }, [user, id]);

  const handleCancel = async (orderNumber: string) => {
    setErr('');
    setMsg('');
    setBusyOrder(orderNumber);
    try {
      const res = await apiFetch<{ order: OrderRecord }>(
        `/api/orders/${encodeURIComponent(orderNumber)}/cancel`,
        { method: 'POST' }
      );
      setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
      if (selectedOrder?.id === res.order.id) setSelectedOrder(res.order);
      setMsg(`Order #${res.order.orderNumber} has been cancelled.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not cancel order.');
    } finally {
      setBusyOrder(null);
    }
  };

  const handleReorder = async (orderNumber: string) => {
    setErr('');
    setMsg('');
    setBusyOrder(orderNumber);
    try {
      const res = await apiFetch<{
        eligibleItems: Array<{ product: Product; variant: Product['variants'][0]; quantity: number }>;
        skippedItems: string[];
      }>(`/api/orders/${encodeURIComponent(orderNumber)}/reorder`, { method: 'POST' });

      for (const item of res.eligibleItems) {
        addToBasket(item.product, item.variant, item.quantity);
      }
      if (res.skippedItems.length > 0) {
        setMsg(
          `Added available items to basket. Unavailable: ${res.skippedItems.join(', ')}.`
        );
      } else {
        navigate('/basket');
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not reorder items.');
    } finally {
      setBusyOrder(null);
    }
  };

  const handleDownloadInvoice = async (order: OrderRecord) => {
    setErr('');
    setMsg('');
    setBusyOrder(order.orderNumber);
    try {
      await downloadInvoicePdf(order.orderNumber, order.invoice?.invoiceNumber);
      setMsg(`Invoice downloaded for Order #${order.orderNumber}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to download invoice.');
    } finally {
      setBusyOrder(null);
    }
  };

  const handleEmailInvoice = async (order: OrderRecord) => {
    setErr('');
    setMsg('');
    setBusyOrder(order.orderNumber);
    try {
      const res = await apiFetch<{ invoice: InvoiceSummary }>(
        `/api/orders/${encodeURIComponent(order.orderNumber)}/invoice/email`,
        { method: 'POST' }
      );
      const updateOrder = (o: OrderRecord) =>
        o.id === order.id ? { ...o, invoice: res.invoice } : o;
      setOrders((prev) => prev.map(updateOrder));
      if (selectedOrder?.id === order.id) setSelectedOrder(updateOrder(selectedOrder));
      if (res.invoice.emailStatus === 'accepted' || res.invoice.emailStatus === 'delivered') {
        setMsg(`Invoice ${res.invoice.invoiceNumber} emailed to your registered address.`);
      } else {
        setErr(res.invoice.emailError || 'Invoice email could not be delivered yet.');
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to email invoice.');
    } finally {
      setBusyOrder(null);
    }
  };

  const renderOrderCard = (order: OrderRecord, detailed = false) => {
    const canCancel = ['Pending confirmation', 'Confirmed'].includes(order.orderStatus);
    const invoiceEligible = order.orderStatus === 'Delivered' || Boolean(order.invoice);
    const isBusy = busyOrder === order.orderNumber;

    return (
      <article key={order.id} className="dk-order-card">
        <div className="dk-order-top">
          <div>
            <strong>Order #{order.orderNumber}</strong>
            <div style={{ fontSize: 12, color: '#6b7280' }}>
              Placed {new Date(order.createdAt).toLocaleString('en-IN')} • {order.deliverySlot}
              {order.deliveryDate
                ? ` • Delivered ${new Date(order.deliveryDate).toLocaleDateString('en-IN')}`
                : ''}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span className={STATUS_BADGE(order.orderStatus)}>{order.orderStatus}</span>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>
              ₹{order.totalInr.toFixed(2)} ({order.paymentMethod.toUpperCase()} •{' '}
              {order.paymentStatus})
            </div>
          </div>
        </div>

        <div className="dk-order-items">
          {order.items.map((it, idx) => (
            <div key={`${it.productId}-${it.variantId}-${idx}`} className="dk-order-item">
              <img
                src={it.image}
                alt={it.productName}
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.src = '/images/product-fallback.svg';
                }}
              />
              <div style={{ flex: 1 }}>
                <strong>{it.productName}</strong> ({it.packSize})
                <div style={{ fontSize: 12, color: '#6b7280' }}>
                  Qty: {it.quantity} × ₹{it.unitPriceInr.toFixed(2)}
                </div>
              </div>
              <strong>₹{it.lineTotalInr.toFixed(2)}</strong>
            </div>
          ))}
        </div>

        {detailed && (
          <div
            style={{
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid #f3f4f6',
              fontSize: 13,
              color: '#374151',
            }}
          >
            <div>
              <strong>Delivery Address:</strong> {order.address.recipientName} (+91{' '}
              {order.address.phone}), {order.address.line1}
              {order.address.line2 ? `, ${order.address.line2}` : ''}, {order.address.city},{' '}
              {order.address.state} - {order.address.pincode}
            </div>
            <div style={{ marginTop: 6 }}>
              Subtotal: ₹{order.subtotalInr.toFixed(2)} • Discount: -₹
              {order.discountInr.toFixed(2)} • Delivery: ₹{order.deliveryFeeInr.toFixed(2)} •
              Final Total: <strong>₹{order.totalInr.toFixed(2)}</strong>
            </div>
            {order.invoice && (
              <div style={{ marginTop: 6, color: '#4b5563' }}>
                <strong>Invoice:</strong> {order.invoice.invoiceNumber} • Email Status:{' '}
                <strong>{order.invoice.emailStatus}</strong>
                {order.invoice.emailError ? ` (${order.invoice.emailError})` : ''}
              </div>
            )}
          </div>
        )}

        {!invoiceEligible && order.orderStatus !== 'Cancelled' && (
          <p style={{ fontSize: 12, color: '#6b7280', marginTop: 10, marginBottom: 0 }}>
            Your invoice will be available after your order is delivered.
          </p>
        )}

        {invoiceEligible && order.invoice?.emailStatus === 'failed' && (
          <p style={{ fontSize: 12, color: '#9a3412', marginTop: 10, marginBottom: 0, fontWeight: 600 }}>
            Your invoice is ready, but the email could not be sent.
            {order.invoice.emailError ? ` (${order.invoice.emailError})` : ''}
          </p>
        )}

        <div className="dk-order-actions">
          {order.orderStatus !== 'Cancelled' && order.orderStatus !== 'Refunded' && (
            <Link to={`/track-order/${order.orderNumber}`} className="dk-btn-primary">
              <MapPin size={14} /> Track Order
            </Link>
          )}
          {!detailed && (
            <Link to={`/orders/${order.orderNumber}`} className="dk-btn-outline">
              View Details
            </Link>
          )}
          {invoiceEligible && (
            <>
              <button
                type="button"
                className="dk-btn-outline"
                disabled={isBusy}
                onClick={async () => {
                  setErr('');
                  setBusyOrder(order.orderNumber);
                  try {
                    const res = await apiFetch<{ invoice: InvoiceRecord }>(
                      `/api/orders/${encodeURIComponent(order.orderNumber)}/invoice`
                    );
                    setPreviewInv(res.invoice);
                  } catch (e) {
                    setErr(e instanceof Error ? e.message : 'Unable to load invoice.');
                  } finally {
                    setBusyOrder(null);
                  }
                }}
              >
                View Invoice
              </button>
              <button
                type="button"
                className="dk-btn-primary"
                disabled={isBusy}
                onClick={() => handleDownloadInvoice(order)}
              >
                <FileDown size={14} /> {isBusy ? 'Preparing...' : 'Download Invoice'}
              </button>
              <button
                type="button"
                className="dk-btn-outline"
                disabled={isBusy}
                onClick={() => handleEmailInvoice(order)}
              >
                <Mail size={14} />{' '}
                {order.invoice?.emailStatus === 'failed'
                  ? 'Retry Email'
                  : order.invoice?.emailStatus === 'accepted' ||
                    order.invoice?.emailStatus === 'delivered'
                  ? 'Resend Invoice'
                  : 'Email Invoice'}
              </button>
            </>
          )}
          <button
            type="button"
            className="dk-btn-outline"
            disabled={isBusy}
            onClick={() => handleReorder(order.orderNumber)}
          >
            <RotateCcw size={14} /> Reorder
          </button>
          {canCancel && (
            <button
              type="button"
              className="dk-btn-danger"
              disabled={isBusy}
              onClick={() => handleCancel(order.orderNumber)}
            >
              <XCircle size={14} style={{ verticalAlign: 'text-bottom' }} /> Cancel Order
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div>
      <Navbar />
      <main className="bb-container dk-page-main">
        {authLoading ? (
          <p>Checking session...</p>
        ) : !user ? (
          <div className="dk-panel" style={{ maxWidth: 460, margin: '24px auto', textAlign: 'center' }}>
            <h2>Sign in to view your orders</h2>
            <p style={{ color: '#6b7280', marginBottom: 16 }}>
              Track live order statuses, download invoices, or reorder past groceries.
            </p>
            <button
              type="button"
              className="dk-btn-primary"
              onClick={() => setAuthModalOpen(true)}
            >
              Login / Create Account
            </button>
          </div>
        ) : (
          <>
            <div className="dk-page-head">
              <h1>
                <Package size={22} style={{ verticalAlign: 'text-bottom' }} />{' '}
                {id ? `Order #${id}` : 'My Orders'}
              </h1>
              {id ? (
                <Link to="/orders" className="dk-btn-outline">
                  Back to All Orders
                </Link>
              ) : (
                <Link to="/account" className="dk-btn-outline">
                  My Profile & Addresses
                </Link>
              )}
            </div>

            {err && <div className="dk-alert-err">{err}</div>}
            {msg && <div className="dk-alert-ok">{msg}</div>}

            {loading ? (
              <p>Loading orders...</p>
            ) : id ? (
              selectedOrder ? (
                renderOrderCard(selectedOrder, true)
              ) : (
                <div className="dk-panel">Order not found.</div>
              )
            ) : orders.length === 0 ? (
              <div className="dk-panel" style={{ textAlign: 'center', padding: 32 }}>
                <p style={{ color: '#6b7280', marginBottom: 14 }}>
                  You haven&apos;t placed any orders yet.
                </p>
                <Link to="/" className="dk-btn-primary">
                  Browse Fresh Groceries
                </Link>
              </div>
            ) : (
              orders.map((o) => renderOrderCard(o, false))
            )}
          </>
        )}
      </main>
      <InvoicePreviewModal invoice={previewInv} onClose={() => setPreviewInv(null)} />
      <Footer />
    </div>
  );
};
