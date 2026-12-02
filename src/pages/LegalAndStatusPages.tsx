import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, FileText, Lock, Search, ShieldAlert } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { apiFetch } from '../services/api';
import { STORE_POLICIES } from '../data/policies';
import { useApp } from '../context/AppContext';
import './StorePages.css';

export const NotFoundPage: React.FC = () => {
  return (
    <div>
      <Navbar />
      <main className="bb-container dk-page-main">
        <div
          className="dk-panel"
          style={{ maxWidth: 520, margin: '32px auto', textAlign: 'center', padding: 36 }}
        >
          <div style={{ fontSize: 52, fontWeight: 900, color: '#5e9400', lineHeight: 1 }}>
            404
          </div>
          <h1 style={{ marginTop: 10, marginBottom: 8 }}>Page Not Found</h1>
          <p style={{ color: '#4b5563', marginBottom: 22 }}>
            The grocery aisle or page you are looking for doesn&apos;t exist or may have moved.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            <Link to="/" className="dk-btn-primary">
              Return Home
            </Link>
            <Link to="/search" className="dk-btn-outline">
              <Search size={14} /> Search Products
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <div>
      <Navbar />
      <main className="bb-container dk-page-main">
        <article className="dk-panel" style={{ maxWidth: 820, margin: '0 auto', lineHeight: 1.65 }}>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 0 }}>
            <Lock size={22} color="#5e9400" /> DK Market Privacy Policy
          </h1>
          <p style={{ color: '#6b7280', fontSize: 13 }}>
            Effective Date: December 1, 2026 • Contact: {STORE_POLICIES.support.email}
          </p>

          <h2>1. Information We Collect</h2>
          <ul>
            <li>
              <strong>Account Information:</strong> Your name, email address, 10-digit mobile
              number, and hashed password (using salted `scrypt` cryptography).
            </li>
            <li>
              <strong>Delivery Addresses &amp; Location:</strong> Street address, house/building
              number, area, city, state, PIN code, delivery instructions, and GPS coordinates when
              you choose &ldquo;Use My Current Location&rdquo; or place a map pin.
            </li>
            <li>
              <strong>Orders &amp; Cart:</strong> Items in your shopping basket, order history,
              delivery slot, and payment status.
            </li>
            <li>
              <strong>Session Cookies:</strong> An `HttpOnly` session cookie (`dk_session`) to keep
              you signed in securely.
            </li>
          </ul>

          <h2>2. How We Use Your Data</h2>
          <p>
            We use your information to authenticate your account, verify delivery availability,
            deliver groceries, send password-reset or email-verification messages when requested,
            and process payments.
          </p>

          <h2>3. Payments &amp; Third-Party Services</h2>
          <ul>
            <li>
              <strong>Razorpay:</strong> Online payments are processed by Razorpay. DK Market does
              not collect or store raw card numbers or CVVs; we store only Razorpay order/payment
              identifiers and verification status.
            </li>
            <li>
              <strong>OpenStreetMap / Nominatim:</strong> When you use GPS location detection,
              coordinates are reverse-geocoded into a readable address without sending your name or
              contact details.
            </li>
            <li>
              <strong>AI Voice &amp; Chat Assistant:</strong> Voice/text shopping queries use
              configured Groq and Gnani AI services to assist with catalog search and cart actions.
            </li>
            <li>
              <strong>Analytics &amp; Error Tracking:</strong> Optional privacy-conscious analytics
              and error logging exclude passwords, payment secrets, phone numbers, and full street
              addresses.
            </li>
          </ul>

          <h2>4. Data Retention &amp; Account Deletion</h2>
          <p>
            You may delete your account at any time from{' '}
            <Link to="/account" style={{ color: '#5e9400', fontWeight: 700 }}>
              My Account
            </Link>
            . Deleting your account revokes all sessions, removes saved addresses and cart items,
            and anonymizes your personal profile and contact fields while preserving financial
            order totals and line items required for accounting records.
          </p>
        </article>
      </main>
      <Footer />
    </div>
  );
};

export const TermsPage: React.FC = () => {
  return (
    <div>
      <Navbar />
      <main className="bb-container dk-page-main">
        <article className="dk-panel" style={{ maxWidth: 820, margin: '0 auto', lineHeight: 1.65 }}>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 0 }}>
            <FileText size={22} color="#5e9400" /> DK Market Terms &amp; Conditions
          </h1>
          <p style={{ color: '#6b7280', fontSize: 13 }}>
            Effective Date: December 1, 2026 • Brand: DK Market (&ldquo;{STORE_POLICIES.tagline}&rdquo;)
          </p>

          <h2>1. Account Responsibilities</h2>
          <p>
            You are responsible for maintaining the confidentiality of your DK Market login
            credentials and providing accurate delivery contact details and addresses.
          </p>

          <h2>2. Product Availability &amp; Pricing</h2>
          <p>
            All product prices are listed in Indian Rupees (INR, ₹) and are GST-inclusive. Product
            availability, stock quantities, discounts, and delivery fees are re-verified on the
            server at checkout before an order is created.
          </p>

          <h2>3. Delivery &amp; Service Area</h2>
          <ul>
            <li>{STORE_POLICIES.delivery.express}</li>
            <li>{STORE_POLICIES.delivery.scheduled}</li>
            <li>
              Free delivery applies on orders of ₹
              {STORE_POLICIES.delivery.freeDeliveryThresholdInr} or above; a ₹
              {STORE_POLICIES.delivery.deliveryFeeBelowThresholdInr} delivery fee applies below that
              threshold.
            </li>
            <li>
              Delivery is available only within supported DK Market service areas verified by GPS
              radius or serviceable PIN code.
            </li>
          </ul>

          <h2>4. Payments</h2>
          <p>
            Available payment methods include Cash/UPI on Delivery and online payment via Razorpay
            (when configured). Online orders are marked as paid only after server-side Razorpay
            signature verification succeeds.
          </p>

          <h2>5. Cancellations &amp; Refunds</h2>
          <ul>
            <li>
              Customers may cancel an order while its status is{' '}
              <strong>Pending confirmation</strong> or <strong>Confirmed</strong>. Once an order
              moves to <strong>Processing</strong>, <strong>Packed</strong>, or{' '}
              <strong>Out for delivery</strong>, self-service cancellation is disabled.
            </li>
            <li>{STORE_POLICIES.returnsAndRefunds}</li>
          </ul>

          <h2>6. Customer Support</h2>
          <p>
            For assistance, contact {STORE_POLICIES.support.email} or call{' '}
            {STORE_POLICIES.support.phone}.
          </p>
        </article>
      </main>
      <Footer />
    </div>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const { setAuthModalOpen } = useApp();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!token) {
      setErr('Missing password reset token.');
      return;
    }
    if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setErr('Password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErr('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      });
      setDoneMsg(res.message);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <Navbar />
      <main className="bb-container dk-page-main">
        <div className="dk-panel" style={{ maxWidth: 440, margin: '24px auto' }}>
          <h1 style={{ marginTop: 0, fontSize: 22 }}>Reset Password</h1>
          {doneMsg ? (
            <>
              <div className="dk-alert-ok">{doneMsg}</div>
              <button
                type="button"
                className="dk-btn-primary"
                onClick={() => setAuthModalOpen(true)}
              >
                Sign In Now
              </button>
            </>
          ) : (
            <form onSubmit={handleSubmit} className="dk-form-stack">
              {err && <div className="dk-alert-err">{err}</div>}
              <input
                type="password"
                className="dk-input"
                placeholder="New Password (min 8 chars, letter + number)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <input
                type="password"
                className="dk-input"
                placeholder="Confirm New Password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
              <button type="submit" className="dk-btn-primary" disabled={busy}>
                {busy ? 'Updating Password...' : 'Reset Password'}
              </button>
            </form>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
};

export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'ok' | 'err'>('loading');
  const [message, setMessage] = useState('Verifying your email address...');

  useEffect(() => {
    if (!token) {
      setStatus('err');
      setMessage('Missing verification token.');
      return;
    }
    apiFetch<{ message: string }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then((res) => {
        setStatus('ok');
        setMessage(res.message);
      })
      .catch((error) => {
        setStatus('err');
        setMessage(error instanceof Error ? error.message : 'Email verification failed.');
      });
  }, [token]);

  return (
    <div>
      <Navbar />
      <main className="bb-container dk-page-main">
        <div className="dk-panel" style={{ maxWidth: 460, margin: '28px auto', textAlign: 'center' }}>
          {status === 'ok' ? (
            <CheckCircle2 size={46} color="#5e9400" style={{ margin: '0 auto 10px' }} />
          ) : status === 'err' ? (
            <ShieldAlert size={46} color="#b91c1c" style={{ margin: '0 auto 10px' }} />
          ) : null}
          <h1 style={{ fontSize: 22, marginTop: 0 }}>Email Verification</h1>
          <p style={{ color: status === 'err' ? '#b91c1c' : '#374151', marginBottom: 18 }}>
            {message}
          </p>
          <Link to="/account" className="dk-btn-primary">
            Go to My Account
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
};
