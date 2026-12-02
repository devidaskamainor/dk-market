const SENSITIVE_KEYS = /pass|token|secret|auth|cookie|key|phone|email|card|cvv/i;

export function scrubObject(input) {
  if (!input || typeof input !== 'object') return input;
  if (Array.isArray(input)) return input.map(scrubObject);
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_KEYS.test(k)) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'object' && v !== null) {
      out[k] = scrubObject(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function logServerError(context, err, meta = {}) {
  const safeMeta = scrubObject(meta);
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;

  console.error(
    JSON.stringify({
      level: 'error',
      timestamp: new Date().toISOString(),
      context,
      message,
      meta: safeMeta,
      ...(process.env.NODE_ENV !== 'production' ? { stack } : {}),
    })
  );

  // Optional Sentry DSN ingest (backend)
  const dsn = (process.env.SENTRY_DSN || '').trim();
  if (!dsn) return;
  try {
    const parsed = new URL(dsn);
    const projectId = parsed.pathname.replace(/^\//, '');
    const publicKey = parsed.username;
    const envelopeUrl = `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`;
    const header = JSON.stringify({ dsn, sent_at: new Date().toISOString() });
    const itemHeader = JSON.stringify({ type: 'event' });
    const payload = JSON.stringify({
      event_id: crypto.randomUUID().replace(/-/g, ''),
      timestamp: Date.now() / 1000,
      platform: 'node',
      environment: process.env.NODE_ENV || 'development',
      level: 'error',
      logger: 'dkmarket-server',
      message: `${context}: ${message}`,
      extra: safeMeta,
    });
    await fetch(envelopeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${publicKey}`,
      },
      body: `${header}\n${itemHeader}\n${payload}`,
    }).catch(() => {});
  } catch {
    // Never throw from error logger
  }
}
