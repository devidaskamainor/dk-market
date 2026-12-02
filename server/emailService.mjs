export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendTransactionalEmail({ to, subject, text, html, attachments = [] }) {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (process.env.EMAIL_FROM || 'DK Market <no-reply@dkmarket.in>').trim();

  if (resendKey) {
    const payload = {
      from: fromEmail,
      to: [to],
      subject,
      text,
      html,
    };
    if (Array.isArray(attachments) && attachments.length > 0) {
      payload.attachments = attachments;
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify(payload),
    });
    const bodyText = await res.text().catch(() => '');
    let parsed = {};
    try {
      parsed = bodyText ? JSON.parse(bodyText) : {};
    } catch {
      parsed = {};
    }
    if (!res.ok) {
      throw new Error(
        `Email delivery failed (${res.status}): ${parsed.message || bodyText.slice(0, 120)}`
      );
    }
    return { sent: true, provider: 'resend', id: parsed.id || null };
  }

  // Safe non-production log when no email provider is configured
  if (process.env.NODE_ENV !== 'production') {
    console.info(`[DK Market Email Preview] To: ${to} | Subject: ${subject}`);
  }
  return { sent: false, provider: 'unconfigured', error: 'RESEND_API_KEY is not configured.' };
}
