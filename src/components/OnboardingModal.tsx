import React, { useEffect, useState } from 'react';
import { MapPin, Search, ShoppingBag, ShoppingBasket, Sparkles, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../services/api';
import './Modals.css';

const STORAGE_KEY = 'dk_onboarding_done';

const STEPS = [
  {
    icon: Sparkles,
    title: 'Welcome to DK Market',
    desc: 'Fresh Products. Better Prices. Browse 50+ Indian groceries across fruits, vegetables, dairy, staples, and household essentials.',
  },
  {
    icon: MapPin,
    title: 'Set Your Delivery Location',
    desc: 'Use live GPS detection or enter your address to verify 10-minute delivery availability and save your Home or Work address.',
  },
  {
    icon: Search,
    title: 'Search or Ask DK Assistant',
    desc: 'Use the search bar or tap "Ask DK Assistant" in the bottom-right corner to shop by voice or text in English, Hindi, or Kannada.',
  },
  {
    icon: ShoppingBasket,
    title: 'Fast Cart & Secure Checkout',
    desc: 'Adjust quantities anytime, apply promo codes like DKMARKET10, and pay safely with Cash on Delivery or Razorpay.',
  },
];

export const OnboardingModal: React.FC = () => {
  const { user, setLocationModalOpen } = useApp();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const localDone = localStorage.getItem(STORAGE_KEY) === '1';
    if (localDone || user?.onboardingCompleted) {
      setOpen(false);
      return;
    }
    const timer = setTimeout(() => setOpen(true), 600);
    return () => clearTimeout(timer);
  }, [user]);

  if (!open) return null;

  const finishOnboarding = (openLocation = false) => {
    localStorage.setItem(STORAGE_KEY, '1');
    setOpen(false);
    if (user) {
      apiFetch('/api/account/onboarding-complete', { method: 'POST' }).catch(() => {});
    }
    if (openLocation) {
      setLocationModalOpen(true);
    }
  };

  const current = STEPS[step];
  const Icon = current.icon;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dk-onboard-title"
    >
      <div className="bb-modal bb-modal--sm" onClick={(e) => e.stopPropagation()}>
        <div className="bb-modal__head">
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#5e9400' }}>
              STEP {step + 1} OF {STEPS.length}
            </span>
            <h3 id="dk-onboard-title" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <Icon size={20} color="#5e9400" /> {current.title}
            </h3>
          </div>
          <button
            type="button"
            className="bb-modal__close"
            onClick={() => finishOnboarding(false)}
            aria-label="Skip onboarding"
          >
            <X size={20} />
          </button>
        </div>

        <p style={{ fontSize: 14, color: '#374151', lineHeight: 1.55, margin: '8px 0 18px' }}>
          {current.desc}
        </p>

        <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
          {STEPS.map((s, idx) => (
            <div
              key={s.title}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 99,
                background: idx <= step ? '#5e9400' : '#e5e7eb',
              }}
            />
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
          <button
            type="button"
            className="dk-btn-secondary"
            onClick={() => finishOnboarding(false)}
          >
            Skip
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            {step === 1 && (
              <button
                type="button"
                className="dk-btn-secondary"
                onClick={() => finishOnboarding(true)}
              >
                <ShoppingBag size={14} /> Set Location Now
              </button>
            )}
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                className="dk-btn-confirm"
                onClick={() => setStep((s) => s + 1)}
              >
                Next
              </button>
            ) : (
              <button
                type="button"
                className="dk-btn-confirm"
                onClick={() => finishOnboarding(true)}
              >
                Set Delivery Location
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
