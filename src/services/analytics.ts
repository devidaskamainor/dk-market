const GA_ID = (import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim();

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let gaInitialized = false;

export function initAnalytics() {
  if (gaInitialized || !GA_ID || typeof window === 'undefined') return;
  gaInitialized = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer!.push(args);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_ID, { anonymize_ip: true });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
  document.head.appendChild(script);
}

const TRACKED_PURCHASES_KEY = 'dk_tracked_purchases';

export function trackEvent(
  eventName: 'view_item' | 'search' | 'add_to_cart' | 'begin_checkout' | 'purchase',
  params: Record<string, string | number | boolean>
) {
  if (typeof window === 'undefined') return;

  // Prevent duplicate purchase events for the same orderNumber
  if (eventName === 'purchase' && params.transaction_id) {
    const orderId = String(params.transaction_id);
    try {
      const seen: string[] = JSON.parse(sessionStorage.getItem(TRACKED_PURCHASES_KEY) || '[]');
      if (seen.includes(orderId)) return;
      sessionStorage.setItem(TRACKED_PURCHASES_KEY, JSON.stringify([...seen.slice(-20), orderId]));
    } catch {
      // Ignore storage errors
    }
  }

  if (GA_ID && window.gtag) {
    window.gtag('event', eventName, params);
  }
}
