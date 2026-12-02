import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileDown, FileText, Mail, ShieldCheck } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { useApp } from '../context/AppContext';
import {
  apiFetch,
  downloadInvoicePdf,
  InvoiceRecord,
  OrderRecord,
} from '../services/api';
import './StorePages.css';

export const AdminPage: React.FC = () => {
  const { user, authLoading, setAuthModalOpen } = useApp();
  const [tab, setTab] = useState<'orders' | 'invoices'>('orders');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [emailFilter, setEmailFilter] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    setErr('');
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (statusFilter) params.set('status', statusFilter);
      if (dateFilter) params.set('date', dateFilter);
      const res = await apiFetch<{ orders: OrderRecord[]; statuses: string[] }>(
        `/api/admin/orders?${params.toString()}`
      );
      setOrders(res.orders);
      setStatuses(res.statuses);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load admin orders.');
    } finally {
      setLoading(false);
    }
  }, [user, q, statusFilter, dateFilter]);

  const loadInvoices = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    setErr('');
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (emailFilter) params.set('emailStatus', emailFilter);
      const res = await apiFetch<{ invoices: InvoiceRecord[] }>(
        `/api/admin/invoices?${params.toString()}`
      );
      setInvoices(res.invoices);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load invoices.');
    } finally {
      setLoading(false);
    }
  }, [user, q, emailFilter]);

  useEffect(() => {
    if (tab === 'orders') loadOrders();
    else loadInvoices();
  }, [tab, loadOrders, loadInvoices]);

  const handleStatusUpdate = async (orderNumber: string, orderStatus: string) => {
    setErr('');
    setMsg('');
    try {
      const res = await apiFetch<{ order: OrderRecord; invoice?: InvoiceRecord }>(
        `/api/admin/orders/${encodeURIComponent(orderNumber)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ orderStatus }),
        }
      );
      setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
      setMsg(
        res.invoice
          ? `Updated #${orderNumber} to "${res.order.orderStatus}". Invoice ${res.invoice.invoiceNumber} (${res.invoice.emailStatus}).`
          : `Updated #${orderNumber} to "${res.order.orderStatus}".`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Status update failed.');
    }
  };

  const handleRetryInvoiceEmail = async (invoiceId: string) => {
    setErr('');
    setMsg('');
    try {
      const res = await apiFetch<{ invoice: InvoiceRecord }>(
        `/api/admin/invoices/${encodeURIComponent(invoiceId)}/retry-email`,
        { method: 'POST' }
      );
      setInvoices((prev) =>
        prev.map((inv) => (inv.id === invoiceId ? res.invoice : inv))
      );
      if (res.invoice.emailStatus === 'accepted' || res.invoice.emailStatus === 'delivered') {
        setMsg(`Invoice ${res.invoice.invoiceNumber} emailed successfully.`);
      } else {
        setErr(res.invoice.emailError || 'Email delivery failed.');
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to retry email.');
    }
  };

  return (
    <div>
      <Navbar />
      <main className="bb-container dk-page-main">
        {authLoading ? (
          <p>Checking permissions...</p>
        ) : !user ? (
          <div className="dk-panel" style={{ maxWidth: 460, margin: '24px auto', textAlign: 'center' }}>
            <h2>Admin Sign In Required</h2>
            <p style={{ color: '#6b7280', marginBottom: 16 }}>
              Please sign in with an administrator account to manage orders and invoices.
            </p>
            <button
              type="button"
              className="dk-btn-primary"
              onClick={() => setAuthModalOpen(true)}
            >
              Sign In
            </button>
          </div>
        ) : user.role !== 'admin' ? (
          <div className="dk-panel" style={{ maxWidth: 480, margin: '24px auto', textAlign: 'center' }}>
            <h2>403 — Access Denied</h2>
            <p style={{ color: '#6b7280' }}>
              Your account does not have administrator permissions.
            </p>
          </div>
        ) : (
          <>
            <div className="dk-page-head">
              <h1>
                <ShieldCheck size={22} style={{ verticalAlign: 'text-bottom', color: '#5e9400' }} />{' '}
                DK Market Admin Console
              </h1>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className={tab === 'orders' ? 'dk-btn-primary' : 'dk-btn-outline'}
                  onClick={() => setTab('orders')}
                >
                  Orders ({orders.length})
                </button>
                <button
                  type="button"
                  className={tab === 'invoices' ? 'dk-btn-primary' : 'dk-btn-outline'}
                  onClick={() => setTab('invoices')}
                >
                  <FileText size={14} /> Invoices
                </button>
              </div>
            </div>

            {err && <div className="dk-alert-err">{err}</div>}
            {msg && <div className="dk-alert-ok">{msg}</div>}

            <div className="dk-filter-bar">
              <input
                type="text"
                className="dk-input"
                placeholder={
                  tab === 'orders'
                    ? 'Search order # or customer...'
                    : 'Search invoice #, order # or customer...'
                }
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              {tab === 'orders' ? (
                <>
                  <select
                    className="dk-select"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filter by status"
                  >
                    <option value="">All Statuses</option>
                    {statuses.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    className="dk-input"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    aria-label="Filter by date"
                  />
                </>
              ) : (
                <select
                  className="dk-select"
                  value={emailFilter}
                  onChange={(e) => setEmailFilter(e.target.value)}
                  aria-label="Filter by email status"
                >
                  <option value="">All Email Statuses</option>
                  <option value="accepted">Accepted</option>
                  <option value="delivered">Delivered</option>
                  <option value="failed">Failed</option>
                  <option value="pending">Pending</option>
                </select>
              )}
            </div>

            {loading ? (
              <p>Loading...</p>
            ) : tab === 'orders' ? (
              orders.length === 0 ? (
                <div className="dk-panel">No orders match the current filters.</div>
              ) : (
                orders.map((order) => (
                  <article key={order.id} className="dk-order-card">
                    <div className="dk-order-top">
                      <div>
                        <strong>#{order.orderNumber}</strong> — {order.customerName} (+91{' '}
                        {order.customerPhone})
                        <div style={{ fontSize: 12, color: '#6b7280' }}>
                          {new Date(order.createdAt).toLocaleString('en-IN')} • {order.address.line1},{' '}
                          {order.address.city} - {order.address.pincode}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <strong>₹{order.totalInr.toFixed(2)}</strong>
                        <div style={{ fontSize: 12, color: '#4b5563' }}>
                          {order.paymentMethod.toUpperCase()} • {order.paymentStatus}
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: 13, marginBottom: 10 }}>
                      {order.items
                        .map((it) => `${it.productName} (${it.packSize}) ×${it.quantity}`)
                        .join(' | ')}
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                      <span className="dk-badge dk-badge--orange">
                        Current: {order.orderStatus}
                      </span>
                      <select
                        className="dk-select"
                        style={{ width: 'auto' }}
                        value={order.orderStatus}
                        onChange={(e) => handleStatusUpdate(order.orderNumber, e.target.value)}
                        aria-label={`Update status for ${order.orderNumber}`}
                      >
                        {statuses.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      {order.invoice && (
                        <button
                          type="button"
                          className="dk-btn-outline"
                          onClick={() =>
                            downloadInvoicePdf(order.orderNumber, order.invoice?.invoiceNumber)
                          }
                        >
                          <FileDown size={14} /> {order.invoice.invoiceNumber}
                        </button>
                      )}
                    </div>
                  </article>
                ))
              )
            ) : invoices.length === 0 ? (
              <div className="dk-panel">No invoices generated yet.</div>
            ) : (
              invoices.map((inv) => (
                <article key={inv.id} className="dk-order-card">
                  <div className="dk-order-top">
                    <div>
                      <strong>{inv.invoiceNumber}</strong> • Order #{inv.orderNumber}
                      <div style={{ fontSize: 12, color: '#6b7280' }}>
                        Customer: {inv.snapshot?.customer?.name || 'Customer'} (
                        {inv.snapshot?.customer?.email || 'No email'}) • Issued:{' '}
                        {new Date(inv.invoiceDate).toLocaleDateString('en-IN')}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <strong>₹{inv.totalInr.toFixed(2)}</strong>
                      <div style={{ fontSize: 12, color: '#4b5563' }}>
                        {inv.paymentMethod.toUpperCase()} • {inv.paymentStatus}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <span
                      className={
                        inv.emailStatus === 'failed'
                          ? 'dk-badge dk-badge--red'
                          : inv.emailStatus === 'accepted' || inv.emailStatus === 'delivered'
                          ? 'dk-badge'
                          : 'dk-badge dk-badge--orange'
                      }
                    >
                      Email: {inv.emailStatus} (attempts: {inv.emailAttemptCount})
                    </span>
                    {inv.emailError && (
                      <span style={{ fontSize: 12, color: '#b91c1c' }}>{inv.emailError}</span>
                    )}
                    <button
                      type="button"
                      className="dk-btn-primary"
                      onClick={() => downloadInvoicePdf(inv.orderNumber, inv.invoiceNumber)}
                    >
                      <FileDown size={14} /> Download Invoice
                    </button>
                    <button
                      type="button"
                      className="dk-btn-outline"
                      onClick={() => handleRetryInvoiceEmail(inv.id)}
                    >
                      <Mail size={14} /> Retry Email
                    </button>
                    <Link to={`/orders/${inv.orderNumber}`} className="dk-btn-outline">
                      View Order
                    </Link>
                  </div>
                </article>
              ))
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
};
