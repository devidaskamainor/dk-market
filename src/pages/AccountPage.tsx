import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Check, Edit2, FileDown, FileText, Mail, MailCheck, MapPin, Plus, Trash2, UserCheck } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { InvoicePreviewModal } from '../components/InvoicePreviewModal';
import { useApp } from '../context/AppContext';
import { apiFetch, AuthUser, downloadInvoicePdf, InvoiceRecord, SavedAddress } from '../services/api';
import './StorePages.css';

const EMPTY_ADDR = {
  addressType: 'Home' as 'Home' | 'Work' | 'Other',
  recipientName: '',
  phone: '',
  houseNo: '',
  street: '',
  area: '',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '',
  deliveryInstructions: '',
  isDefault: true,
};

export const AccountPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, authLoading, setUser, setAuthModalOpen, setLocation, clearBasket } = useApp();
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [invPage, setInvPage] = useState(1);
  const [previewInv, setPreviewInv] = useState<InvoiceRecord | null>(null);
  const [newAddr, setNewAddr] = useState(EMPTY_ADDR);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setPhone(user.phone || '');
      setNewAddr((prev) => ({
        ...prev,
        recipientName: prev.recipientName || user.name || '',
        phone: prev.phone || user.phone || '',
      }));
      apiFetch<{ addresses: SavedAddress[] }>('/api/account/addresses')
        .then((res) => setAddresses(res.addresses))
        .catch(() => {});
      apiFetch<{ invoices: InvoiceRecord[] }>('/api/account/invoices')
        .then((res) => setInvoices(res.invoices))
        .catch(() => {});
    }
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, phone }),
      });
      setUser(res.user);
      setMsg('Profile updated.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to update profile.');
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const line1 =
      [newAddr.houseNo.trim(), newAddr.street.trim()].filter(Boolean).join(', ') ||
      newAddr.area.trim();
    const payload = {
      ...newAddr,
      label: newAddr.addressType,
      line1,
      line2: newAddr.area.trim(),
    };
    try {
      if (editingId) {
        const res = await apiFetch<{ address: SavedAddress }>(
          `/api/account/addresses/${editingId}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }
        );
        setAddresses((prev) =>
          prev.map((a) =>
            a.id === editingId
              ? res.address
              : res.address.isDefault
              ? { ...a, isDefault: false }
              : a
          )
        );
        setEditingId(null);
        setMsg('Address updated.');
      } else {
        const res = await apiFetch<{ address: SavedAddress }>('/api/account/addresses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setAddresses((prev) =>
          res.address.isDefault
            ? [res.address, ...prev.map((a) => ({ ...a, isDefault: false }))]
            : [...prev, res.address]
        );
        setMsg('Delivery address saved.');
      }
      setNewAddr({
        ...EMPTY_ADDR,
        recipientName: user?.name || '',
        phone: user?.phone || '',
      });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to save address.');
    }
  };

  const handleEditAddress = (addr: SavedAddress) => {
    setEditingId(addr.id);
    setNewAddr({
      addressType: addr.addressType || 'Home',
      recipientName: addr.recipientName,
      phone: addr.phone,
      houseNo: addr.houseNo || '',
      street: addr.street || addr.line1 || '',
      area: addr.area || addr.line2 || '',
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
      deliveryInstructions: addr.deliveryInstructions || '',
      isDefault: addr.isDefault,
    });
  };

  const handleSetDefault = async (id: string) => {
    try {
      await apiFetch(`/api/account/addresses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isDefault: true }),
      });
      setAddresses((prev) => prev.map((a) => ({ ...a, isDefault: a.id === id })));
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to update default address.');
    }
  };

  const handleUseForDelivery = (addr: SavedAddress) => {
    setLocation({
      id: 'saved',
      city: addr.city,
      area: [addr.area || addr.line1, addr.pincode].filter(Boolean).join(', '),
      houseNo: addr.houseNo || '',
      street: addr.street || '',
      line1: addr.line1,
      state: addr.state,
      pincode: addr.pincode,
      latitude: addr.latitude ?? null,
      longitude: addr.longitude ?? null,
      addressType: addr.addressType || 'Home',
      deliveryInstructions: addr.deliveryInstructions || '',
      serviceable: true,
      isConfirmed: true,
      savedAddressId: addr.id,
    });
    setMsg(`Selected "${addr.addressType || addr.label}" for delivery.`);
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      await apiFetch(`/api/account/addresses/${id}`, { method: 'DELETE' });
      setAddresses((prev) => prev.filter((a) => a.id !== id));
      if (editingId === id) setEditingId(null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to delete address.');
    }
  };

  return (
    <div>
      <Navbar />
      <main className="bb-container dk-page-main">
        {authLoading ? (
          <p>Loading account...</p>
        ) : !user ? (
          <div className="dk-panel" style={{ maxWidth: 460, margin: '24px auto', textAlign: 'center' }}>
            <h2>Sign in to view your account</h2>
            <p style={{ color: '#6b7280', marginBottom: 16 }}>
              Manage your profile, saved delivery addresses, and order history.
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
              <h1>My Account</h1>
              <Link to="/orders" className="dk-btn-outline">
                View Order History
              </Link>
            </div>

            {err && <div className="dk-alert-err">{err}</div>}
            {msg && <div className="dk-alert-ok">{msg}</div>}

            <div className="dk-card-grid">
              <section className="dk-panel">
                <h2>
                  <UserCheck size={18} style={{ verticalAlign: 'text-bottom' }} /> Profile Details
                </h2>
                <form onSubmit={handleSaveProfile} className="dk-form-stack">
                  <label>
                    Full Name
                    <input
                      className="dk-input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    Email{' '}
                    <span
                      className={`dk-badge ${user.emailVerified ? '' : 'dk-badge--orange'}`}
                      style={{ marginLeft: 6 }}
                    >
                      {user.emailVerified ? 'Verified' : 'Unverified'}
                    </span>
                    <input className="dk-input" value={user.email || ''} disabled />
                  </label>
                  {!user.emailVerified && user.email && (
                    <button
                      type="button"
                      className="dk-btn-outline"
                      disabled={busyAction}
                      onClick={async () => {
                        setErr('');
                        setMsg('');
                        setBusyAction(true);
                        try {
                          const res = await apiFetch<{ message: string }>(
                            '/api/auth/resend-verification',
                            { method: 'POST' }
                          );
                          setMsg(res.message);
                        } catch (error) {
                          setErr(
                            error instanceof Error
                              ? error.message
                              : 'Unable to send verification email.'
                          );
                        } finally {
                          setBusyAction(false);
                        }
                      }}
                    >
                      <MailCheck size={14} />{' '}
                      {busyAction ? 'Sending...' : 'Resend Verification Email'}
                    </button>
                  )}
                  <label>
                    Mobile Number
                    <input
                      className="dk-input"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                    />
                  </label>
                  <button type="submit" className="dk-btn-primary">
                    Save Profile
                  </button>
                </form>
              </section>

              <section className="dk-panel">
                <h2>
                  <MapPin size={18} style={{ verticalAlign: 'text-bottom' }} /> Saved Addresses
                </h2>
                {addresses.length === 0 ? (
                  <p style={{ color: '#6b7280', fontSize: 14 }}>No saved addresses yet.</p>
                ) : (
                  addresses.map((addr) => (
                    <div
                      key={addr.id}
                      className={`dk-addr-card ${addr.isDefault ? 'is-default' : ''}`}
                    >
                      <div>
                        <strong>
                          {addr.addressType || addr.label} — {addr.recipientName}
                        </strong>{' '}
                        {addr.isDefault && <span className="dk-badge">Default</span>}
                        <div style={{ fontSize: 13, color: '#4b5563', marginTop: 4 }}>
                          {addr.line1}
                          {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} -{' '}
                          {addr.pincode}
                        </div>
                        <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>
                          Phone: +91 {addr.phone}
                          {addr.deliveryInstructions
                            ? ` • Note: ${addr.deliveryInstructions}`
                            : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <button
                          type="button"
                          className="dk-btn-outline"
                          onClick={() => handleUseForDelivery(addr)}
                          title="Deliver here"
                        >
                          <Check size={14} /> Use
                        </button>
                        <button
                          type="button"
                          className="dk-btn-outline"
                          onClick={() => handleEditAddress(addr)}
                          aria-label="Edit address"
                        >
                          <Edit2 size={14} />
                        </button>
                        {!addr.isDefault && (
                          <button
                            type="button"
                            className="dk-btn-outline"
                            onClick={() => handleSetDefault(addr.id)}
                          >
                            Set Default
                          </button>
                        )}
                        <button
                          type="button"
                          className="dk-btn-danger"
                          onClick={() => handleDeleteAddress(addr.id)}
                          aria-label="Delete address"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )}

                <h3 style={{ fontSize: 15, marginTop: 18, marginBottom: 10 }}>
                  <Plus size={15} style={{ verticalAlign: 'text-bottom' }} />{' '}
                  {editingId ? 'Edit Address' : 'Add New Address'}
                </h3>
                <form onSubmit={handleSaveAddress} className="dk-form-stack">
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['Home', 'Work', 'Other'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setNewAddr({ ...newAddr, addressType: t })}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 999,
                          border: '1px solid #d1d5db',
                          background: newAddr.addressType === t ? '#5e9400' : '#fff',
                          color: newAddr.addressType === t ? '#fff' : '#374151',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  <div className="dk-form-row">
                    <input
                      className="dk-input"
                      placeholder="Recipient Name"
                      value={newAddr.recipientName}
                      onChange={(e) => setNewAddr({ ...newAddr, recipientName: e.target.value })}
                      required
                    />
                    <input
                      className="dk-input"
                      placeholder="10-digit Mobile Number"
                      value={newAddr.phone}
                      onChange={(e) => setNewAddr({ ...newAddr, phone: e.target.value })}
                      required
                    />
                  </div>
                  <div className="dk-form-row">
                    <input
                      className="dk-input"
                      placeholder="House / Building No."
                      value={newAddr.houseNo}
                      onChange={(e) => setNewAddr({ ...newAddr, houseNo: e.target.value })}
                    />
                    <input
                      className="dk-input"
                      placeholder="Street / Road"
                      value={newAddr.street}
                      onChange={(e) => setNewAddr({ ...newAddr, street: e.target.value })}
                      required
                    />
                  </div>
                  <input
                    className="dk-input"
                    placeholder="Area / Locality"
                    value={newAddr.area}
                    onChange={(e) => setNewAddr({ ...newAddr, area: e.target.value })}
                  />
                  <div className="dk-form-row">
                    <input
                      className="dk-input"
                      placeholder="City"
                      value={newAddr.city}
                      onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })}
                      required
                    />
                    <input
                      className="dk-input"
                      placeholder="6-digit PIN Code"
                      value={newAddr.pincode}
                      onChange={(e) => setNewAddr({ ...newAddr, pincode: e.target.value })}
                      required
                    />
                  </div>
                  <input
                    className="dk-input"
                    placeholder="Delivery instructions (optional)"
                    value={newAddr.deliveryInstructions}
                    onChange={(e) =>
                      setNewAddr({ ...newAddr, deliveryInstructions: e.target.value })
                    }
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={newAddr.isDefault}
                      onChange={(e) => setNewAddr({ ...newAddr, isDefault: e.target.checked })}
                    />
                    Make this my default delivery address
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="submit" className="dk-btn-primary">
                      {editingId ? 'Update Address' : 'Save Address'}
                    </button>
                    {editingId && (
                      <button
                        type="button"
                        className="dk-btn-outline"
                        onClick={() => {
                          setEditingId(null);
                          setNewAddr({
                            ...EMPTY_ADDR,
                            recipientName: user?.name || '',
                            phone: user?.phone || '',
                          });
                        }}
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>
                </form>
              </section>
            </div>

            <section className="dk-panel" style={{ marginTop: 20 }}>
              <div className="dk-page-head" style={{ marginBottom: 12 }}>
                <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <FileText size={18} color="#5e9400" /> My Invoices ({invoices.length})
                </h2>
              </div>

              {invoices.length === 0 ? (
                <p style={{ color: '#6b7280', fontSize: 14, margin: 0 }}>
                  You don&apos;t have any invoices yet. Your invoice will appear here after your
                  order is delivered.
                </p>
              ) : (
                <>
                  {invoices.slice((invPage - 1) * 5, invPage * 5).map((inv) => (
                    <div key={inv.id} className="dk-order-card" style={{ marginBottom: 10 }}>
                      <div className="dk-order-top">
                        <div>
                          <strong>Invoice: {inv.invoiceNumber}</strong> • Order #{inv.orderNumber}
                          <div style={{ fontSize: 12, color: '#6b7280' }}>
                            Order Date:{' '}
                            {inv.snapshot?.orderDate
                              ? new Date(inv.snapshot.orderDate).toLocaleDateString('en-IN')
                              : 'N/A'}{' '}
                            • Delivered: {new Date(inv.deliveryDate).toLocaleDateString('en-IN')} •
                            Issued: {new Date(inv.invoiceDate).toLocaleDateString('en-IN')}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <strong>₹{inv.totalInr.toFixed(2)}</strong>
                          <div style={{ fontSize: 12, color: '#4b5563' }}>
                            Payment: {inv.paymentStatus} • Email: {inv.emailStatus}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button
                          type="button"
                          className="dk-btn-outline"
                          onClick={() => setPreviewInv(inv)}
                        >
                          View Invoice
                        </button>
                        <button
                          type="button"
                          className="dk-btn-primary"
                          onClick={() => downloadInvoicePdf(inv.orderNumber, inv.invoiceNumber)}
                        >
                          <FileDown size={14} /> Download PDF
                        </button>
                        <button
                          type="button"
                          className="dk-btn-outline"
                          disabled={busyAction}
                          onClick={async () => {
                            setErr('');
                            setMsg('');
                            setBusyAction(true);
                            try {
                              const res = await apiFetch<{ invoice: InvoiceRecord }>(
                                `/api/orders/${encodeURIComponent(inv.orderNumber)}/invoice/email`,
                                { method: 'POST' }
                              );
                              setInvoices((prev) =>
                                prev.map((x) => (x.id === inv.id ? res.invoice : x))
                              );
                              if (
                                res.invoice.emailStatus === 'accepted' ||
                                res.invoice.emailStatus === 'delivered'
                              ) {
                                setMsg(`Invoice ${inv.invoiceNumber} emailed to your registered address.`);
                              } else {
                                setErr(
                                  res.invoice.emailError ||
                                    'Your invoice is ready, but the email could not be sent.'
                                );
                              }
                            } catch (e) {
                              setErr(e instanceof Error ? e.message : 'Unable to send email.');
                            } finally {
                              setBusyAction(false);
                            }
                          }}
                        >
                          <Mail size={14} /> Send to Email
                        </button>
                      </div>
                    </div>
                  ))}
                  {invoices.length > 5 && (
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
                      <button
                        type="button"
                        className="dk-btn-outline"
                        disabled={invPage <= 1}
                        onClick={() => setInvPage((p) => p - 1)}
                      >
                        Previous
                      </button>
                      <span style={{ fontSize: 13, alignSelf: 'center' }}>
                        Page {invPage} of {Math.ceil(invoices.length / 5)}
                      </span>
                      <button
                        type="button"
                        className="dk-btn-outline"
                        disabled={invPage >= Math.ceil(invoices.length / 5)}
                        onClick={() => setInvPage((p) => p + 1)}
                      >
                        Next
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>

            <InvoicePreviewModal invoice={previewInv} onClose={() => setPreviewInv(null)} />

            <section
              className="dk-panel"
              style={{ marginTop: 20, borderColor: '#fecaca', background: '#fffafa' }}
            >
              <h2 style={{ color: '#991b1b', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={18} /> Account Privacy &amp; Deletion
              </h2>
              <p style={{ fontSize: 13.5, color: '#4b5563', marginBottom: 12 }}>
                Deleting your DK Market account is permanent: all active sessions are revoked,
                saved addresses and basket items are deleted, and your personal profile/contact
                information is anonymized. Existing financial order totals and line items are
                retained in anonymized form for accounting compliance. Review our{' '}
                <Link to="/privacy-policy" style={{ color: '#5e9400', fontWeight: 600 }}>
                  Privacy Policy
                </Link>{' '}
                and{' '}
                <Link to="/terms" style={{ color: '#5e9400', fontWeight: 600 }}>
                  Terms
                </Link>
                .
              </p>

              {!deleteOpen ? (
                <button
                  type="button"
                  className="dk-btn-danger"
                  onClick={() => setDeleteOpen(true)}
                >
                  Delete Account
                </button>
              ) : (
                <form
                  className="dk-form-stack"
                  style={{ maxWidth: 420 }}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setErr('');
                    setMsg('');
                    setBusyAction(true);
                    try {
                      await apiFetch('/api/account', {
                        method: 'DELETE',
                        body: JSON.stringify({
                          password: deletePassword,
                          confirmText: deleteConfirm,
                        }),
                      });
                      clearBasket();
                      setUser(null);
                      navigate('/');
                    } catch (error) {
                      setErr(error instanceof Error ? error.message : 'Account deletion failed.');
                    } finally {
                      setBusyAction(false);
                    }
                  }}
                >
                  <input
                    type="password"
                    className="dk-input"
                    placeholder="Enter your current password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    className="dk-input"
                    placeholder="Type DELETE to confirm"
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    required
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="submit" className="dk-btn-danger" disabled={busyAction}>
                      {busyAction ? 'Deleting Account...' : 'Permanently Delete Account'}
                    </button>
                    <button
                      type="button"
                      className="dk-btn-outline"
                      onClick={() => {
                        setDeleteOpen(false);
                        setDeletePassword('');
                        setDeleteConfirm('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </section>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
};
