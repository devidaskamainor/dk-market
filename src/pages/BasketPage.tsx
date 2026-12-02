import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Minus,
  Plus,
  ShoppingBasket,
  Tag,
  Trash2,
  Truck,
  Zap,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { useApp } from '../context/AppContext';
import { apiFetch, OrderRecord, SavedAddress } from '../services/api';
import { trackEvent } from '../services/analytics';
import './BasketPage.css';

interface QuoteResponse {
  valid: boolean;
  error?: string;
  unavailableItems: Array<{
    productId: string;
    name?: string;
    packSize?: string;
    reason: string;
  }>;
  subtotalInr: number;
  discountInr: number;
  deliveryFeeInr: number;
  taxInr: number;
  totalInr: number;
  appliedCoupon: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export const BasketPage: React.FC = () => {
  const {
    location,
    setLocationModalOpen,
    user,
    setAuthModalOpen,
    basket,
    addToBasket,
    removeFromBasket,
    deleteFromBasket,
    clearBasket,
    basketCount,
    basketTotal,
    basketSavings,
  } = useApp();

  const [slot, setSlot] = useState('10 mins Express');
  const [coupon, setCoupon] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [couponError, setCouponError] = useState('');

  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('new');

  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [addressForm, setAddressForm] = useState({
    label: location.addressType || 'Home',
    addressType: (location.addressType || 'Home') as 'Home' | 'Work' | 'Other',
    houseNo: location.houseNo || '',
    street: location.street || '',
    area: location.area || '',
    line1: location.line1 || '',
    line2: location.area || '',
    city: location.city || 'Bengaluru',
    state: location.state || 'Karnataka',
    pincode: location.pincode || '',
    latitude: location.latitude ?? (null as number | null),
    longitude: location.longitude ?? (null as number | null),
    deliveryInstructions: location.deliveryInstructions || '',
  });

  useEffect(() => {
    if (location.savedAddressId) {
      setSelectedAddressId(location.savedAddressId);
    }
    if (location.isConfirmed || location.line1 || location.pincode) {
      setAddressForm((prev) => ({
        ...prev,
        label: location.addressType || prev.label,
        addressType: location.addressType || prev.addressType,
        houseNo: location.houseNo || prev.houseNo,
        street: location.street || prev.street,
        area: location.area || prev.area,
        line1: location.line1 || prev.line1,
        line2: location.area || prev.line2,
        city: location.city || prev.city,
        state: location.state || prev.state,
        pincode: location.pincode || prev.pincode,
        latitude: location.latitude ?? prev.latitude,
        longitude: location.longitude ?? prev.longitude,
        deliveryInstructions: location.deliveryInstructions || prev.deliveryInstructions,
      }));
    }
  }, [location]);

  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'razorpay'>('cod');
  const [razorpayConfig, setRazorpayConfig] = useState<{
    razorpayConfigured: boolean;
    mode?: string;
  }>({ razorpayConfigured: false });

  const [confirmReview, setConfirmReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [paymentStatusMsg, setPaymentStatusMsg] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [placedOrder, setPlacedOrder] = useState<OrderRecord | null>(null);

  const idempotencyKey = useMemo(
    () => `idem_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    // Regenerate only when basket length or coupon changes
    [basket.length, appliedCoupon]
  );

  useEffect(() => {
    apiFetch<{ razorpayConfigured: boolean; mode?: string }>('/api/payments/config')
      .then(setRazorpayConfig)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user) {
      setCustomerName((prev) => prev || user.name || '');
      setCustomerPhone((prev) => prev || user.phone || '');
      apiFetch<{ addresses: SavedAddress[] }>('/api/account/addresses')
        .then((res) => {
          setSavedAddresses(res.addresses);
          const def = res.addresses.find((a) => a.isDefault) || res.addresses[0];
          if (def) setSelectedAddressId(def.id);
        })
        .catch(() => {});
    } else {
      setSavedAddresses([]);
      setSelectedAddressId('new');
    }
  }, [user]);

  useEffect(() => {
    if (basket.length === 0) {
      setQuote(null);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<QuoteResponse>('/api/checkout/quote', {
        method: 'POST',
        body: JSON.stringify({
          items: basket.map((b) => ({
            productId: b.product.id,
            variantId: b.variant.id,
            quantity: b.quantity,
          })),
          couponCode: appliedCoupon,
        }),
      })
        .then(setQuote)
        .catch(() => {});
    }, 150);
    return () => clearTimeout(timer);
  }, [basket, appliedCoupon]);

  const subtotal = quote ? quote.subtotalInr : basketTotal;
  const extraDiscount = quote
    ? quote.discountInr
    : appliedCoupon === 'DKMARKET10' || appliedCoupon === 'BIGBASKET10'
    ? Math.round(basketTotal * 0.1)
    : appliedCoupon === 'FRESH20'
    ? Math.min(100, Math.round(basketTotal * 0.2))
    : 0;
  const deliveryFee = quote ? quote.deliveryFeeInr : basketTotal >= 199 ? 0 : 25;
  const taxInr = quote ? quote.taxInr : 0;
  const finalTotal = quote
    ? quote.totalInr
    : Math.max(0, basketTotal - extraDiscount + deliveryFee);

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError('');
    const code = coupon.trim().toUpperCase();
    if (code === 'DKMARKET10' || code === 'BIGBASKET10' || code === 'FRESH20') {
      setAppliedCoupon(code);
    } else {
      setCouponError('Invalid promo code. Try DKMARKET10 or FRESH20.');
    }
  };

  const getChosenAddress = () => {
    if (selectedAddressId !== 'new') {
      const found = savedAddresses.find((a) => a.id === selectedAddressId);
      if (found) return found;
    }
    return {
      label: addressForm.label,
      addressType: addressForm.addressType,
      recipientName: customerName.trim(),
      phone: customerPhone.trim(),
      houseNo: addressForm.houseNo.trim(),
      street: addressForm.street.trim(),
      area: addressForm.area.trim(),
      line1: addressForm.line1.trim(),
      line2: addressForm.line2.trim(),
      city: addressForm.city.trim(),
      state: addressForm.state.trim(),
      pincode: addressForm.pincode.trim(),
      latitude: addressForm.latitude,
      longitude: addressForm.longitude,
      deliveryInstructions: addressForm.deliveryInstructions.trim(),
    };
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setCheckoutError('');

    if (!user) {
      setAuthModalOpen(true);
      setCheckoutError('Please sign in to your DK Market account to place an order.');
      return;
    }

    if (quote && !quote.valid) {
      setCheckoutError('Please remove unavailable or out-of-stock items before checking out.');
      return;
    }

    const addr = getChosenAddress();
    if (customerName.trim().length < 2) {
      setCheckoutError('Please enter your full name.');
      return;
    }
    if (!/^\d{10}$/.test(customerPhone.trim())) {
      setCheckoutError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (addr.line1.length < 3 || addr.city.length < 2 || !/^\d{6}$/.test(addr.pincode)) {
      setCheckoutError(
        'Please enter a complete delivery address with street, city, and a valid 6-digit PIN code.'
      );
      return;
    }
    if (location.serviceable === false && selectedAddressId === 'new') {
      setCheckoutError(
        'Sorry, delivery is not available at your location yet. Please change your delivery location.'
      );
      return;
    }
    if (!confirmReview) {
      setCheckoutError('Please review your items and tick the order confirmation checkbox.');
      return;
    }

    setSubmitting(true);
    trackEvent('begin_checkout', { value: finalTotal, currency: 'INR', items_count: basketCount });
    try {
      const payloadBase = {
        idempotencyKey,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        address: addr,
        deliverySlot: slot,
        couponCode: appliedCoupon,
        items: basket.map((b) => ({
          productId: b.product.id,
          variantId: b.variant.id,
          quantity: b.quantity,
        })),
      };

      if (paymentMethod === 'razorpay') {
        setPaymentStatusMsg(
          razorpayConfig.mode === 'live'
            ? 'Creating Razorpay order...'
            : 'Creating Razorpay Test Mode order...'
        );
        const orderCreation = await apiFetch<{
          keyId: string;
          mode?: 'test' | 'live';
          razorpayOrderId: string;
          amountPaise: number;
          currency: string;
        }>('/api/payments/razorpay/create-order', {
          method: 'POST',
          body: JSON.stringify({
            items: payloadBase.items,
            couponCode: appliedCoupon,
          }),
        });

        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          throw new Error('Unable to load Razorpay Checkout SDK.');
        }

        setPaymentStatusMsg('Complete your payment in the Razorpay Checkout window...');
        const rzpResult = await new Promise<{
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }>((resolve, reject) => {
          let settled = false;
          const rzp = new window.Razorpay!({
            key: orderCreation.keyId,
            amount: orderCreation.amountPaise,
            currency: orderCreation.currency,
            name: 'DK Market',
            description: 'Fresh Groceries Order (Test Mode)',
            order_id: orderCreation.razorpayOrderId,
            prefill: {
              name: customerName.trim(),
              contact: customerPhone.trim(),
              email: user.email || undefined,
            },
            theme: { color: '#5E9400' },
            handler: (resp: {
              razorpay_order_id: string;
              razorpay_payment_id: string;
              razorpay_signature: string;
            }) => {
              if (!settled) {
                settled = true;
                resolve(resp);
              }
            },
            modal: {
              ondismiss: () => {
                if (!settled) {
                  settled = true;
                  reject(new Error('Payment was cancelled before completion. No charge was confirmed.'));
                }
              },
            },
          });
          rzp.on('payment.failed', (resp) => {
            if (!settled) {
              settled = true;
              reject(
                new Error(
                  resp.error?.description || 'Payment failed in Razorpay. Please try again.'
                )
              );
            }
          });
          rzp.open();
        });

        setPaymentStatusMsg('Verifying payment signature with server...');
        const created = await apiFetch<{ order: OrderRecord }>('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            ...payloadBase,
            paymentMethod: 'razorpay',
            razorpayOrderId: rzpResult.razorpay_order_id,
            razorpayPaymentId: rzpResult.razorpay_payment_id,
            razorpaySignature: rzpResult.razorpay_signature,
          }),
        });
        setPaymentStatusMsg('');
        trackEvent('purchase', {
          transaction_id: created.order.orderNumber,
          value: created.order.totalInr,
          currency: 'INR',
          payment_method: 'razorpay',
        });
        setPlacedOrder(created.order);
        clearBasket();
      } else {
        setPaymentStatusMsg('Confirming your Cash on Delivery order...');
        const created = await apiFetch<{ order: OrderRecord }>('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            ...payloadBase,
            paymentMethod: 'cod',
          }),
        });
        setPaymentStatusMsg('');
        trackEvent('purchase', {
          transaction_id: created.order.orderNumber,
          value: created.order.totalInr,
          currency: 'INR',
          payment_method: 'cod',
        });
        setPlacedOrder(created.order);
        clearBasket();
      }
    } catch (error) {
      setPaymentStatusMsg('');
      setCheckoutError(error instanceof Error ? error.message : 'Checkout failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (placedOrder) {
    return (
      <div>
        <Navbar />
        <main className="bb-container bb-basket-done">
          <CheckCircle2 size={60} color="#5E9400" />
          <h1>Order Placed Successfully!</h1>
          <p>
            Order <strong>#{placedOrder.orderNumber}</strong> ({placedOrder.orderStatus}) is
            scheduled for <strong>{placedOrder.address.city}</strong> ({placedOrder.deliverySlot}).
          </p>
          <p style={{ color: '#4b5563', marginTop: 4 }}>
            Total: <strong>₹{placedOrder.totalInr.toFixed(2)}</strong> • Payment:{' '}
            <strong>
              {placedOrder.paymentMethod.toUpperCase()} ({placedOrder.paymentStatus})
            </strong>
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 18 }}>
            <Link to={`/track-order/${placedOrder.orderNumber}`} className="bb-primary-btn">
              Track Order
            </Link>
            <Link
              to="/"
              style={{
                padding: '10px 18px',
                borderRadius: 6,
                border: '1px solid #d1d5db',
                fontWeight: 600,
              }}
            >
              Continue Shopping
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="bb-basket-page">
      <Navbar />

      <main className="bb-container bb-basket-main">
        {basket.length === 0 ? (
          <div className="bb-basket-empty">
            <ShoppingBasket size={54} color="#999999" />
            <h2>Your basket is empty</h2>
            <p>Add fresh fruits, vegetables, dairy, and daily essentials to your basket.</p>
            <Link to="/" className="bb-primary-btn">
              Start Shopping
            </Link>
          </div>
        ) : (
          <div className="bb-basket-grid">
            <section className="bb-basket-left">
              <div className="bb-basket-head">
                <h1>Your Basket ({basketCount} items)</h1>
                {basketSavings > 0 && (
                  <span className="bb-basket-saved-pill">
                    Total Savings: ₹{basketSavings.toFixed(2)}
                  </span>
                )}
              </div>

              {quote && quote.unavailableItems.length > 0 && (
                <div
                  role="alert"
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    borderRadius: 8,
                    padding: '10px 14px',
                    marginBottom: 12,
                    fontSize: 13,
                  }}
                >
                  <strong>
                    <AlertTriangle size={14} style={{ verticalAlign: 'text-bottom' }} /> Stock
                    Notice:
                  </strong>{' '}
                  {quote.unavailableItems
                    .map((u) => `${u.name || u.productId}: ${u.reason}`)
                    .join('; ')}
                </div>
              )}

              <div className="bb-basket-list">
                {basket.map(({ product, variant, quantity }) => (
                  <div key={`${product.id}-${variant.id}`} className="bb-basket-row">
                    <img
                      src={product.image}
                      alt={product.name}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.src = '/images/product-fallback.svg';
                      }}
                    />
                    <div className="bb-basket-row__info">
                      <span className="bb-basket-row__brand">
                        {product.brand} • {product.inStock !== false ? 'In Stock' : 'Out of Stock'}
                      </span>
                      <Link to={`/pd/${product.id}`} className="bb-basket-row__name">
                        {product.name} ({variant.label})
                      </Link>
                      <div className="bb-basket-row__price">
                        <strong>₹{(variant.price * quantity).toFixed(2)}</strong>
                        {variant.mrp > variant.price && (
                          <span>₹{(variant.mrp * quantity).toFixed(2)}</span>
                        )}
                      </div>
                    </div>

                    <div className="bb-qty-stepper bb-basket-stepper">
                      <button
                        type="button"
                        onClick={() => removeFromBasket(product.id, variant.id)}
                        aria-label={`Decrease ${product.name} quantity`}
                      >
                        <Minus size={14} />
                      </button>
                      <span>{quantity}</span>
                      <button
                        type="button"
                        onClick={() => addToBasket(product, variant)}
                        aria-label={`Increase ${product.name} quantity`}
                      >
                        <Plus size={14} />
                      </button>
                    </div>

                    <button
                      type="button"
                      className="bb-basket-del"
                      onClick={() => deleteFromBasket(product.id, variant.id)}
                      aria-label={`Remove ${product.name}`}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <aside className="bb-basket-right">
              <form className="bb-summary-card" onSubmit={handleCheckout}>
                <div className="bb-summary-loc">
                  <div>
                    <strong>Delivering to {location.city}</strong>
                    <span>{location.area}</span>
                    {location.serviceable === false ? (
                      <div style={{ color: '#b91c1c', fontSize: 11.5, fontWeight: 700, marginTop: 2 }}>
                        Sorry, delivery is not available at your location yet.
                      </div>
                    ) : (
                      <div style={{ color: '#3f6600', fontSize: 11.5, fontWeight: 700, marginTop: 2 }}>
                        Delivery Available{location.distanceKm !== null && location.distanceKm !== undefined ? ` (${location.distanceKm} km)` : ''}
                      </div>
                    )}
                  </div>
                  <button type="button" onClick={() => setLocationModalOpen(true)}>
                    Detect / Change
                  </button>
                </div>

                {!user && (
                  <div
                    style={{
                      background: '#fff7ed',
                      border: '1px solid #fed7aa',
                      borderRadius: 6,
                      padding: '8px 10px',
                      marginBottom: 12,
                      fontSize: 13,
                    }}
                  >
                    Sign in to save your order and addresses.{' '}
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#c25100',
                        fontWeight: 700,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      Login / Register
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                  <strong style={{ fontSize: 13 }}>Contact & Delivery Address</strong>
                  <input
                    type="text"
                    placeholder="Full Name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    required
                    style={{ padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: 6 }}
                  />
                  <input
                    type="tel"
                    placeholder="10-digit Mobile Number"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    required
                    style={{ padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: 6 }}
                  />

                  {savedAddresses.length > 0 && (
                    <select
                      value={selectedAddressId}
                      onChange={(e) => setSelectedAddressId(e.target.value)}
                      aria-label="Select saved delivery address"
                      style={{ padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: 6 }}
                    >
                      {savedAddresses.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}: {a.line1}, {a.city} - {a.pincode}
                        </option>
                      ))}
                      <option value="new">+ Enter a new delivery address</option>
                    </select>
                  )}

                  {selectedAddressId === 'new' && (
                    <>
                      <input
                        type="text"
                        placeholder="House / Flat / Street Address"
                        value={addressForm.line1}
                        onChange={(e) => setAddressForm({ ...addressForm, line1: e.target.value })}
                        required
                        style={{ padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: 6 }}
                      />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <input
                          type="text"
                          placeholder="City"
                          value={addressForm.city}
                          onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })}
                          required
                          style={{ padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: 6 }}
                        />
                        <input
                          type="text"
                          placeholder="6-digit PIN"
                          value={addressForm.pincode}
                          onChange={(e) =>
                            setAddressForm({ ...addressForm, pincode: e.target.value })
                          }
                          required
                          style={{ padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: 6 }}
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="bb-slot-box">
                  <label>Delivery Slot</label>
                  <div className="bb-slot-options">
                    {['10 mins Express', 'Today, 6 PM - 8 PM', 'Tomorrow, 7 AM - 9 AM'].map(
                      (s) => (
                        <button
                          key={s}
                          type="button"
                          className={slot === s ? 'is-active' : ''}
                          onClick={() => setSlot(s)}
                        >
                          {s.includes('10 mins') && <Zap size={12} fill="currentColor" />} {s}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                    Payment Method
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === 'cod'}
                        onChange={() => setPaymentMethod('cod')}
                      />
                      <Truck size={14} /> Cash / UPI on Delivery
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === 'razorpay'}
                        onChange={() => setPaymentMethod('razorpay')}
                        disabled={!razorpayConfig.razorpayConfigured}
                      />
                      <CreditCard size={14} /> Online Payment (Razorpay{' '}
                      {razorpayConfig.razorpayConfigured
                        ? razorpayConfig.mode === 'live'
                          ? 'Live Mode'
                          : 'Test Mode'
                        : '— Not configured'}
                      )
                    </label>
                    {paymentMethod === 'razorpay' && razorpayConfig.razorpayConfigured && (
                      <div
                        style={{
                          fontSize: 11.5,
                          padding: '8px 10px',
                          borderRadius: 6,
                          background: razorpayConfig.mode === 'test' ? '#fff7ed' : '#f0fdf4',
                          border:
                            razorpayConfig.mode === 'test'
                              ? '1px solid #fed7aa'
                              : '1px solid #bbf7d0',
                          color: razorpayConfig.mode === 'test' ? '#9a3412' : '#166534',
                        }}
                      >
                        {razorpayConfig.mode === 'test' ? (
                          <>
                            <strong>Test Mode Active:</strong> Do not scan the QR with real GPay/PhonePe
                            (real UPI apps reject simulated test QRs as &ldquo;Invalid QR Code&rdquo;).
                            Enter test UPI ID <code>success@razorpay</code> (or{' '}
                            <code>failure@razorpay</code>) inside Razorpay Checkout.
                          </>
                        ) : (
                          <>
                            <strong>Live Mode Active:</strong> Scan the UPI QR with any UPI app or pay
                            via UPI ID / Card.
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="bb-coupon-row">
                  <Tag size={15} />
                  <input
                    type="text"
                    placeholder="Promo code (DKMARKET10 or FRESH20)"
                    value={coupon}
                    onChange={(e) => setCoupon(e.target.value)}
                  />
                  <button type="button" onClick={handleApply}>
                    Apply
                  </button>
                </div>
                {appliedCoupon && (
                  <p className="bb-coupon-ok">
                    {appliedCoupon} applied! Extra ₹{extraDiscount} off
                  </p>
                )}
                {couponError && (
                  <p style={{ color: '#b91c1c', fontSize: 12, marginTop: 4 }}>{couponError}</p>
                )}

                <div className="bb-bill-rows">
                  <div>
                    <span>Item Subtotal</span>
                    <span>₹{subtotal.toFixed(2)}</span>
                  </div>
                  <div>
                    <span>Delivery Charge</span>
                    <span>{deliveryFee === 0 ? 'FREE' : `₹${deliveryFee}.00`}</span>
                  </div>
                  <div>
                    <span>Taxes (GST Included)</span>
                    <span>₹{taxInr.toFixed(2)}</span>
                  </div>
                  {extraDiscount > 0 && (
                    <div className="bb-bill-green">
                      <span>Promo Discount</span>
                      <span>-₹{extraDiscount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="bb-bill-total">
                    <span>Final Payable</span>
                    <span>₹{finalTotal.toFixed(2)}</span>
                  </div>
                </div>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    fontSize: 12,
                    color: '#374151',
                    marginBottom: 10,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={confirmReview}
                    onChange={(e) => setConfirmReview(e.target.checked)}
                    style={{ marginTop: 2 }}
                  />
                  I have reviewed my items, delivery address, and total amount of ₹
                  {finalTotal.toFixed(2)}, and agree to the{' '}
                  <Link to="/terms" style={{ color: '#5e9400', fontWeight: 600 }}>
                    Terms &amp; Conditions
                  </Link>
                  .
                </label>

                {paymentStatusMsg && (
                  <p
                    role="status"
                    style={{ color: '#3f6600', fontSize: 12, marginBottom: 8, fontWeight: 600 }}
                  >
                    {paymentStatusMsg}
                  </p>
                )}

                {checkoutError && (
                  <p
                    role="alert"
                    style={{ color: '#b91c1c', fontSize: 12, marginBottom: 8, fontWeight: 600 }}
                  >
                    {checkoutError}
                  </p>
                )}

                <button
                  type="submit"
                  className="bb-primary-btn bb-checkout-btn"
                  disabled={submitting || Boolean(quote && !quote.valid)}
                >
                  {submitting
                    ? paymentMethod === 'razorpay'
                      ? 'Processing Payment...'
                      : 'Placing Order...'
                    : paymentMethod === 'razorpay'
                    ? `Pay Now • ₹${finalTotal.toFixed(2)}`
                    : `Confirm Order • ₹${finalTotal.toFixed(2)}`}
                </button>
              </form>
            </aside>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
};
