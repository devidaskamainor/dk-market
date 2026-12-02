import { apiUrl } from './api';

const SENTRY_DSN = (import.meta.env.VITE_SENTRY_DSN || '').trim();

function scrubMessage(msg: string): string {
  return msg
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]')
    .replace(/\b\d{10}\b/g, '[PHONE]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [TOKEN]');
}

export function reportClientError(error: unknown, source = 'app') {
  if (typeof window === 'undefined') return;
  const rawMessage = error instanceof Error ? error.message : String(error || 'Unknown error');
  const message = scrubMessage(rawMessage).slice(0, 300);
  const route = window.location.pathname;

  fetch(apiUrl('/api/client-errors'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, route, source }),
  }).catch(() => {});

  if (SENTRY_DSN) {
    try {
      const parsed = new URL(SENTRY_DSN);
      const projectId = parsed.pathname.replace(/^\//, '');
      const publicKey = parsed.username;
      const envelopeUrl = `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`;
      const header = JSON.stringify({ dsn: SENTRY_DSN, sent_at: new Date().toISOString() });
      const itemHeader = JSON.stringify({ type: 'event' });
      const payload = JSON.stringify({
        timestamp: Date.now() / 1000,
        platform: 'javascript',
        level: 'error',
        message: `[${source}] ${message}`,
        tags: { route },
      });
      fetch(envelopeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-sentry-envelope',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${publicKey}`,
        },
        body: `${header}\n${itemHeader}\n${payload}`,
      }).catch(() => {});
    } catch {
      // Ignore malformed DSN
    }
  }
}

let globalHandlersInstalled = false;

export function installGlobalErrorHandlers() {
  if (globalHandlersInstalled || typeof window === 'undefined') return;
  globalHandlersInstalled = true;
  window.addEventListener('error', (e) => {
    reportClientError(e.error || e.message, 'window.error');
  });
  window.addEventListener('unhandledrejection', (e) => {
    reportClientError(e.reason, 'unhandledrejection');
  });
}
