import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileDown,
  MapPin,
  MessageSquare,
  Pause,
  Phone,
  Play,
  RotateCcw,
  Send,
  Star,
  Truck,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { TrackingMap } from '../components/TrackingMap';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadDemoInvoicePdf, downloadInvoicePdf, OrderRecord } from '../services/api';
import './StorePages.css';
import './TrackOrderPage.css';

interface DemoTrackingState {
  orderId: string;
  demoMode: boolean;
  partner: {
    name: string;
    role: string;
    vehicle: string;
    vehicleNumber: string;
    rating: number;
  };
  store: { name: string; lat: number; lng: number };
  destination: { lat: number; lng: number; isDemoFallback: boolean };
  route: [number, number][];
  progressPct: number;
  simStageIndex: number;
  simStatus: 'idle' | 'running' | 'paused' | 'completed';
  delayMins: number;
  totalEtaMins: number;
  timestamps: Record<string, string | null>;
  updatedAt: string;
}

const TIMELINE_STAGES = [
  { title: 'Order Placed', desc: 'We received your DK Market grocery order.' },
  { title: 'Payment Confirmed', desc: 'Payment status verified for your order.' },
  { title: 'Order Confirmed', desc: 'Your nearest DK Market hub confirmed availability.' },
  { title: 'Preparing Your Groceries', desc: 'Fresh fruits, veggies & staples are being picked.' },
  { title: 'Packed and Ready', desc: 'Order sealed in eco-safe bags for dispatch.' },
  { title: 'Out for Delivery', desc: 'Delivery partner is on the way to your address.' },
  { title: 'Delivered', desc: 'Groceries delivered at your doorstep.' },
];

export const TrackOrderPage: React.FC = () => {
  const { orderId } = useParams<{ orderId: string }>();
  const { user, authLoading, setAuthModalOpen } = useApp();

  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [tracking, setTracking] = useState<DemoTrackingState | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const [demoDurationSec, setDemoDurationSec] = useState<20 | 40>(20);
  const [showAddressDetails, setShowAddressDetails] = useState(true);
  const [showOrderSummary, setShowOrderSummary] = useState(false);
  const [callNotice, setCallNotice] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatMsgs, setChatMsgs] = useState<Array<{ from: 'partner' | 'user'; text: string }>>([
    {
      from: 'partner',
      text: 'Hi! I am Ravi, your DK Market delivery partner. Let me know if you have gate instructions.',
    },
  ]);

  const [toasts, setToasts] = useState<Array<{ id: number; text: string }>>([]);
  const notifiedKeysRef = useRef<Set<string>>(new Set());

  const pushToast = useCallback((key: string, text: string) => {
    if (notifiedKeysRef.current.has(key)) return;
    notifiedKeysRef.current.add(key);
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  useEffect(() => {
    if (!user || !orderId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr('');
    apiFetch<{ order: OrderRecord; tracking: DemoTrackingState }>(
      `/api/orders/${encodeURIComponent(orderId)}/tracking`
    )
      .then((res) => {
        setOrder(res.order);
        setTracking(res.tracking);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Unable to load order tracking.'))
      .finally(() => setLoading(false));
  }, [user, orderId]);

  const syncTrackingToServer = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!orderId) return;
      try {
        const res = await apiFetch<{ tracking: DemoTrackingState; order?: OrderRecord }>(
          `/api/orders/${encodeURIComponent(orderId)}/tracking/demo`,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );
        setTracking(res.tracking);
        if (res.order) setOrder(res.order);
      } catch {
        // Keep local animation smooth even if a background sync drops
      }
    },
    [orderId]
  );

  // Smooth local timer driving the demo simulation
  useEffect(() => {
    if (!tracking || tracking.simStatus !== 'running') return;

    const tickMs = 250;
    const stepPct = (100 / demoDurationSec) * (tickMs / 1000);
    let lastSyncedStage = tracking.simStageIndex;
    let tickCounter = 0;

    const timer = setInterval(() => {
      setTracking((prev) => {
        if (!prev || prev.simStatus !== 'running') return prev;
        const nextPct = Math.min(100, Number((prev.progressPct + stepPct).toFixed(2)));

        let nextStage = prev.simStageIndex;
        if (nextPct >= 100) nextStage = 6;
        else if (nextPct >= 40) nextStage = Math.max(nextStage, 5);
        else if (nextPct >= 25) nextStage = Math.max(nextStage, 4);
        else if (nextPct >= 10) nextStage = Math.max(nextStage, 3);
        else nextStage = Math.max(nextStage, 2);

        const nowIso = new Date().toISOString();
        const nextTimestamps = { ...prev.timestamps };
        for (let i = 0; i <= nextStage; i++) {
          if (!nextTimestamps[i]) nextTimestamps[i] = nowIso;
        }

        if (nextStage === 3) pushToast('stage-3', 'Groceries are being prepared at DK Market.');
        if (nextStage === 4) pushToast('stage-4', 'Your order is packed and ready for dispatch.');
        if (nextStage === 5) pushToast('stage-5', 'Ravi Kumar is out for delivery with your groceries!');
        if (nextPct >= 80 && nextPct < 100) {
          pushToast('near-dest', 'Delivery partner is close to your destination!');
        }
        if (nextStage === 6) {
          pushToast('stage-6', 'Delivery completed! Your groceries have arrived.');
        }

        const nextStatus = nextPct >= 100 ? 'completed' : 'running';
        tickCounter += 1;

        if (nextStage !== lastSyncedStage || nextStatus === 'completed' || tickCounter % 8 === 0) {
          lastSyncedStage = nextStage;
          syncTrackingToServer({
            action: 'sync',
            progressPct: nextPct,
            simStageIndex: nextStage,
            timestamps: nextTimestamps,
          });
        }

        return {
          ...prev,
          progressPct: nextPct,
          simStageIndex: nextStage,
          simStatus: nextStatus,
          timestamps: nextTimestamps,
          updatedAt: nowIso,
        };
      });
    }, tickMs);

    return () => clearInterval(timer);
  }, [tracking?.simStatus, demoDurationSec, pushToast, syncTrackingToServer]);

  const handleDemoAction = async (
    action: 'start' | 'pause' | 'resume' | 'reset' | 'complete' | 'delay'
  ) => {
    if (!orderId || actionBusy) return;
    setActionBusy(true);
    try {
      const res = await apiFetch<{ tracking: DemoTrackingState; order?: OrderRecord }>(
        `/api/orders/${encodeURIComponent(orderId)}/tracking/demo`,
        {
          method: 'POST',
          body: JSON.stringify({ action }),
        }
      );
      setTracking(res.tracking);
      if (res.order) setOrder(res.order);
      if (action === 'start') {
        notifiedKeysRef.current.clear();
        pushToast('stage-2', 'Order confirmed at DK Market!');
      } else if (action === 'reset') {
        notifiedKeysRef.current.clear();
      } else if (action === 'delay') {
        pushToast(`delay-${Date.now()}`, 'Traffic delay reported (+4 mins added to ETA).');
      } else if (action === 'complete') {
        pushToast('stage-6', 'Delivery completed! Your groceries have arrived.');
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to update tracking.');
    } finally {
      setActionBusy(false);
    }
  };

  const etaMetrics = useMemo(() => {
    if (!tracking) return { etaMins: 18, remainingKm: 2.5, progress: 0 };
    const totalKm = 2.6;
    const progress = Math.max(0, Math.min(100, Math.round(tracking.progressPct)));
    const remainingKm = Math.max(0, Number((totalKm * (1 - progress / 100)).toFixed(1)));
    const baseEta = tracking.totalEtaMins + tracking.delayMins;
    const etaMins =
      progress >= 100 ? 0 : Math.max(1, Math.ceil(baseEta * (1 - progress / 100)));
    return { etaMins, remainingKm, progress };
  }, [tracking]);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    setChatMsgs((prev) => [
      ...prev,
      { from: 'user', text },
      {
        from: 'partner',
        text: 'Got it! I am following the route to your location.',
      },
    ]);
    setChatInput('');
  };

  return (
    <div>
      <Navbar />

      {toasts.length > 0 && (
        <div className="dk-toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="dk-toast">
              <Bell size={15} color="#a3e635" />
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      )}

      <main className="bb-container dk-track-main">
        {authLoading || loading ? (
          <div className="dk-track-card">Loading live delivery tracking...</div>
        ) : !user ? (
          <div className="dk-panel" style={{ maxWidth: 460, margin: '24px auto', textAlign: 'center' }}>
            <h2>Sign in to track your order</h2>
            <p style={{ color: '#6b7280', marginBottom: 16 }}>
              Order tracking is protected and only visible to the customer who placed the order.
            </p>
            <button
              type="button"
              className="dk-btn-primary"
              onClick={() => setAuthModalOpen(true)}
            >
              Sign In
            </button>
          </div>
        ) : err || !order || !tracking ? (
          <div className="dk-panel" style={{ maxWidth: 500, margin: '24px auto', textAlign: 'center' }}>
            <h2>Unable to load order tracking</h2>
            <p className="dk-alert-err">{err || 'Order not found.'}</p>
            <Link to="/orders" className="dk-btn-primary">
              Back to My Orders
            </Link>
          </div>
        ) : (
          <>
            <div className="dk-track-top">
              <div>
                <h1>Track Order #{order.orderNumber}</h1>
                <span style={{ fontSize: 13, color: '#6b7280' }}>
                  Order Status: <strong>{order.orderStatus}</strong> • Live Tracking:{' '}
                  <strong>{tracking.simStatus.toUpperCase()}</strong>
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <Link to={`/orders/${order.orderNumber}`} className="dk-btn-outline">
                  Order Details
                </Link>
                <Link to="/orders" className="dk-btn-outline">
                  All Orders
                </Link>
              </div>
            </div>

            {tracking.simStatus === 'completed' && (
              <section className="dk-track-card dk-complete-banner" style={{ marginBottom: 18 }}>
                <CheckCircle2 size={46} color="#5e9400" style={{ margin: '0 auto 8px' }} />
                <h2 style={{ margin: '0 0 6px', fontSize: 22 }}>
                  Your groceries have been delivered!
                </h2>
                <p style={{ color: '#4b5563', margin: '0 0 14px', fontSize: 14 }}>
                  Order <strong>#{order.orderNumber}</strong> • Total:{' '}
                  <strong>₹{order.totalInr.toFixed(2)}</strong> • Completed at{' '}
                  {new Date(tracking.updatedAt).toLocaleTimeString('en-IN')}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
                  <Link to={`/orders/${order.orderNumber}`} className="dk-btn-primary">
                    View Order
                  </Link>
                  {order.invoice ? (
                    <button
                      type="button"
                      className="dk-btn-outline"
                      onClick={() =>
                        downloadInvoicePdf(order.orderNumber, order.invoice?.invoiceNumber)
                      }
                    >
                      <FileDown size={14} /> Download Invoice
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="dk-btn-outline"
                      onClick={() => downloadDemoInvoicePdf(order.orderNumber)}
                    >
                      <FileDown size={14} /> Download Invoice
                    </button>
                  )}
                  <Link to="/" className="dk-btn-outline">
                    Back to Home
                  </Link>
                </div>
              </section>
            )}

            <div className="dk-track-grid">
              <div className="dk-track-left">
                {/* Estimated Arrival Card */}
                <section className="dk-track-card dk-eta-card">
                  <div className="dk-eta-head">
                    <div>
                      <h2 className="dk-eta-title">
                        {tracking.simStatus === 'completed'
                          ? 'Delivered'
                          : `Arriving in ${etaMetrics.etaMins} minutes`}
                      </h2>
                      <p className="dk-eta-sub">
                        Status: <strong>{TIMELINE_STAGES[tracking.simStageIndex]?.title}</strong> —{' '}
                        {TIMELINE_STAGES[tracking.simStageIndex]?.desc}
                      </p>
                    </div>
                    <Clock size={22} color="#5e9400" />
                  </div>
                  <div className="dk-progress-bar" aria-label="Delivery progress">
                    <div
                      className="dk-progress-fill"
                      style={{ width: `${etaMetrics.progress}%` }}
                    />
                  </div>
                  <div className="dk-eta-metrics">
                    <span>
                      Distance remaining: <strong>{etaMetrics.remainingKm} km</strong>
                    </span>
                    <span>
                      Delivery progress: <strong>{etaMetrics.progress}%</strong>
                    </span>
                    <span>
                      Last updated:{' '}
                      <strong>{new Date(tracking.updatedAt).toLocaleTimeString('en-IN')}</strong>
                    </span>
                  </div>
                </section>

                {/* Interactive Map */}
                <TrackingMap
                  store={tracking.store}
                  destination={tracking.destination}
                  route={tracking.route}
                  progressPct={tracking.progressPct}
                  etaMins={etaMetrics.etaMins}
                  remainingKm={etaMetrics.remainingKm}
                  partnerName={tracking.partner.name}
                />

                {/* Demo Controls Panel */}
                <section className="dk-track-card dk-demo-panel">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <strong style={{ fontSize: 14 }}>Tracking Controls</strong>
                      <div style={{ fontSize: 12, color: '#78350f' }}>
                        Control live delivery progress and route playback.
                      </div>
                    </div>
                    <select
                      className="dk-select"
                      style={{ width: 'auto' }}
                      value={demoDurationSec}
                      onChange={(e) => setDemoDurationSec(Number(e.target.value) as 20 | 40)}
                      aria-label="Tracking speed"
                    >
                      <option value={20}>Fast (20s)</option>
                      <option value={40}>Standard (40s)</option>
                    </select>
                  </div>

                  <div className="dk-demo-btns">
                    <button
                      type="button"
                      className="dk-btn-primary"
                      disabled={actionBusy || tracking.simStatus === 'running'}
                      onClick={() => handleDemoAction('start')}
                    >
                      <Play size={14} /> Start Tracking
                    </button>
                    {tracking.simStatus === 'running' ? (
                      <button
                        type="button"
                        className="dk-btn-outline"
                        disabled={actionBusy}
                        onClick={() => handleDemoAction('pause')}
                      >
                        <Pause size={14} /> Pause Tracking
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="dk-btn-outline"
                        disabled={actionBusy || tracking.simStatus !== 'paused'}
                        onClick={() => handleDemoAction('resume')}
                      >
                        <Play size={14} /> Resume Tracking
                      </button>
                    )}
                    <button
                      type="button"
                      className="dk-btn-outline"
                      disabled={actionBusy}
                      onClick={() => handleDemoAction('reset')}
                    >
                      <RotateCcw size={14} /> Reset
                    </button>
                    <button
                      type="button"
                      className="dk-btn-outline"
                      disabled={actionBusy || tracking.simStatus === 'completed'}
                      onClick={() => handleDemoAction('delay')}
                    >
                      <Clock size={14} /> Report Delay
                    </button>
                    <button
                      type="button"
                      className="dk-btn-outline"
                      disabled={actionBusy || tracking.simStatus === 'completed'}
                      onClick={() => handleDemoAction('complete')}
                    >
                      <CheckCircle2 size={14} /> Mark Delivered
                    </button>
                  </div>
                </section>
              </div>

              <div className="dk-track-right">
                {/* 7-Stage Status Timeline */}
                <section className="dk-track-card">
                  <h2 style={{ margin: '0 0 6px', fontSize: 17 }}>Delivery Status Timeline</h2>
                  <div className="dk-timeline">
                    {TIMELINE_STAGES.map((st, idx) => {
                      const isDone = idx < tracking.simStageIndex || tracking.simStatus === 'completed';
                      const isActive = idx === tracking.simStageIndex && tracking.simStatus !== 'completed';
                      const ts = tracking.timestamps[String(idx)];
                      return (
                        <div
                          key={st.title}
                          className={`dk-stage ${
                            isDone ? 'is-done' : isActive ? 'is-active' : 'is-pending'
                          }`}
                        >
                          <div className="dk-stage-dot">
                            {isDone ? <Check size={14} /> : idx + 1}
                          </div>
                          <div style={{ flex: 1 }}>
                            <strong style={{ fontSize: 13.5 }}>{st.title}</strong>
                            <div style={{ fontSize: 12, color: '#6b7280' }}>{st.desc}</div>
                            {ts && (
                              <div style={{ fontSize: 11, color: '#5e9400', marginTop: 2 }}>
                                {new Date(ts).toLocaleTimeString('en-IN')}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Delivery Partner Card (Demo) */}
                <section className="dk-track-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <h2 style={{ margin: 0, fontSize: 16 }}>Delivery Partner</h2>
                    <span className="dk-badge">Verified Partner</span>
                  </div>
                  <div className="dk-partner-row">
                    <div className="dk-partner-avatar">
                      <Truck size={22} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <strong>{tracking.partner.name}</strong>
                      <div style={{ fontSize: 12.5, color: '#4b5563' }}>
                        {tracking.partner.vehicle.replace(/\s*\(Demo\)/i, '')} • DK Express
                      </div>
                      <div style={{ fontSize: 12, color: '#374151', marginTop: 2 }}>
                        <Star size={12} fill="#f59e0b" color="#f59e0b" style={{ verticalAlign: 'text-bottom' }} />{' '}
                        {tracking.partner.rating}/5 • Status:{' '}
                        <strong>
                          {tracking.simStatus === 'completed'
                            ? 'Delivered'
                            : tracking.simStageIndex >= 5
                            ? 'On the way'
                            : 'At DK Market Hub'}
                        </strong>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <button
                      type="button"
                      className="dk-btn-outline"
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => setCallNotice('Direct voice calling is currently unavailable. Please use in-app chat.')}
                    >
                      <Phone size={14} /> Call Partner
                    </button>
                    <button
                      type="button"
                      className="dk-btn-outline"
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => setChatOpen((v) => !v)}
                    >
                      <MessageSquare size={14} /> Message Partner
                    </button>
                  </div>
                  {callNotice && (
                    <p style={{ fontSize: 12, color: '#9a3412', marginTop: 8, marginBottom: 0 }}>
                      {callNotice}
                    </p>
                  )}
                  {chatOpen && (
                    <div className="dk-demo-chat">
                      <div className="dk-demo-chat-log">
                        {chatMsgs.map((m, idx) => (
                          <div
                            key={idx}
                            className={`dk-chat-bubble ${
                              m.from === 'partner' ? 'is-partner' : 'is-user'
                            }`}
                          >
                            {m.text}
                          </div>
                        ))}
                      </div>
                      <form onSubmit={handleSendChat} style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="text"
                          className="dk-input"
                          placeholder="Message Ravi..."
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                        />
                        <button type="submit" className="dk-btn-primary" aria-label="Send message">
                          <Send size={14} />
                        </button>
                      </form>
                    </div>
                  )}
                </section>

                {/* Delivery Address Card */}
                <section className="dk-track-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ margin: 0, fontSize: 16 }}>
                      <MapPin size={16} style={{ verticalAlign: 'text-bottom' }} /> Delivery Address
                    </h2>
                    <button
                      type="button"
                      className="dk-btn-outline"
                      onClick={() => setShowAddressDetails((v) => !v)}
                    >
                      {showAddressDetails ? 'Hide' : 'View'}
                    </button>
                  </div>
                  {showAddressDetails && (
                    <div style={{ marginTop: 10, fontSize: 13, color: '#374151', lineHeight: 1.5 }}>
                      <strong>{order.customerName}</strong> (+91 {order.customerPhone})
                      <div>
                        {order.address.line1}
                        {order.address.line2 ? `, ${order.address.line2}` : ''}, {order.address.city},{' '}
                        {order.address.state} - {order.address.pincode}
                      </div>
                    </div>
                  )}
                </section>

                {/* Collapsible Order Summary */}
                <section className="dk-track-card">
                  <button
                    type="button"
                    onClick={() => setShowOrderSummary((v) => !v)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontWeight: 700,
                      fontSize: 15,
                    }}
                  >
                    <span>Order Summary ({order.items.length} items) • ₹{order.totalInr.toFixed(2)}</span>
                    {showOrderSummary ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                  </button>
                  {showOrderSummary && (
                    <div style={{ marginTop: 12, fontSize: 13, color: '#374151' }}>
                      <div style={{ marginBottom: 8, color: '#6b7280' }}>
                        Order #{order.orderNumber} • {new Date(order.createdAt).toLocaleString('en-IN')} •{' '}
                        {order.paymentMethod.toUpperCase()} ({order.paymentStatus})
                      </div>
                      {order.items.map((it, idx) => (
                        <div
                          key={idx}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            padding: '4px 0',
                            borderBottom: '1px solid #f3f4f6',
                          }}
                        >
                          <span>
                            {it.productName} ({it.packSize}) × {it.quantity}
                          </span>
                          <strong>₹{it.lineTotalInr.toFixed(2)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
};

