import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns';
import { fileURLToPath } from 'node:url';

dns.setDefaultResultOrder('ipv4first');
import {
  checkProductAvailability,
  getCart,
  getCustomerOrders,
  getOrderStatus,
  getProductDetails,
  getProductPrice,
  getStorePolicies,
  listCategories,
  proposeCartAction,
  recommendForBudget,
  searchProducts,
  suggestRecipeIngredients,
} from './catalogTools.mjs';
import { getAuthUser, handleStoreApi } from './storeApi.mjs';
import { logServerError } from './errorLogger.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

// Load .env if present (without overriding existing env vars)
function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

const PORT = Number(process.env.PORT) || 8787;
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const GROQ_MODEL_FALLBACKS = [
  ...new Set([GROQ_MODEL, 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']),
];
const GNANI_API_KEY = process.env.GNANI_API_KEY || '';
const GNANI_STT_URL = process.env.GNANI_STT_URL || 'https://api.vachana.ai/stt/v3';
const GNANI_STT_MODEL = process.env.GNANI_STT_MODEL || 'prisma-v3.0';
const GNANI_TTS_URL = process.env.GNANI_TTS_URL || 'https://api.vachana.ai/api/v1/tts/inference';
const GNANI_TTS_MODEL = process.env.GNANI_TTS_MODEL || 'timbre-v3.0';
const GNANI_TTS_VOICES = {
  'en-IN': process.env.GNANI_VOICE_EN || 'Avinash',
  'hi-IN': process.env.GNANI_VOICE_HI || 'Shivani',
  'kn-IN': process.env.GNANI_VOICE_KN || 'Shruthi',
};
const MAX_BODY_BYTES = 64 * 1024;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 30;
const rateMap = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  const entry = rateMap.get(ip) || [];
  const recent = entry.filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQ) return false;
  recent.push(now);
  rateMap.set(ip, recent);
  return true;
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readRawBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  const raw = await readRawBody(req, maxBytes);
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error('INVALID_JSON');
  }
}

async function transcribeWithGnani({ audioBase64, languageCode }) {
  const allowedLangs = new Set(['en-IN', 'hi-IN', 'kn-IN', 'indic-auto']);
  const lang = allowedLangs.has(languageCode) ? languageCode : 'indic-auto';

  const audioBuffer = Buffer.from(audioBase64, 'base64');
  if (!audioBuffer.length || audioBuffer.length > MAX_AUDIO_BYTES) {
    throw new Error('INVALID_AUDIO_SIZE');
  }

  const form = new FormData();
  form.append('audio_file', new Blob([audioBuffer], { type: 'audio/wav' }), 'speech.wav');
  form.append('model', GNANI_STT_MODEL);
  form.append('language_code', lang);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(GNANI_STT_URL, {
      method: 'POST',
      headers: {
        'X-API-Key-ID': GNANI_API_KEY,
      },
      signal: controller.signal,
      body: form,
    });

    const rawText = await res.text();
    let data = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { raw: rawText };
    }

    if (!res.ok) {
      const err = new Error(data.message || data.error || `Gnani STT error (${res.status})`);
      err.status = res.status;
      throw err;
    }

    const transcript =
      data.transcript ||
      data.text ||
      data.data?.transcript ||
      data.results?.[0]?.transcript ||
      '';

    return {
      transcript: String(transcript).trim(),
      detectedLanguage: data.detected_language_code || data.language_code || lang,
      provider: 'gnani',
    };
  } finally {
    clearTimeout(timer);
  }
}

function detectResponseLanguage(text, requestedLang = 'en-IN') {
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (requestedLang === 'hi-IN' || requestedLang === 'kn-IN' || requestedLang === 'en-IN') {
    return requestedLang;
  }
  return 'en-IN';
}

async function synthesizeWithGnani({ text, language }) {
  const lang = language === 'hi-IN' || language === 'kn-IN' ? language : 'en-IN';
  const voice = GNANI_TTS_VOICES[lang] || GNANI_TTS_VOICES['en-IN'];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(GNANI_TTS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key-ID': GNANI_API_KEY,
      },
      signal: controller.signal,
      body: JSON.stringify({
        text: text.slice(0, 1500),
        voice,
        model: GNANI_TTS_MODEL,
        language: lang,
        speed: 1.0,
        audio_config: {
          sample_rate: 24000,
          num_channels: 1,
          sample_width: 2,
          encoding: 'linear_pcm',
          container: 'wav',
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      const err = new Error(`Gnani TTS error (${res.status}): ${errBody.slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }

    const audioBuffer = Buffer.from(await res.arrayBuffer());
    return {
      audioBuffer,
      contentType: res.headers.get('content-type') || 'audio/wav',
      language: lang,
      voice,
    };
  } finally {
    clearTimeout(timer);
  }
}

const TOOL_DECLARATIONS = [
  {
    type: 'function',
    function: {
      name: 'searchProducts',
      description: 'Search DK Market grocery catalog by query keywords, category name, or maximum INR price.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          category: { type: 'string' },
          maxPrice: { type: 'number' },
          limit: { type: 'integer' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getProductDetails',
      description: 'Get full details of a specific product by its ID.',
      parameters: {
        type: 'object',
        properties: { productId: { type: 'string' } },
        required: ['productId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getProductPrice',
      description: 'Get pack variants and INR prices for a product.',
      parameters: {
        type: 'object',
        properties: { productId: { type: 'string' } },
        required: ['productId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'checkProductAvailability',
      description: 'Check if a product is in stock and its delivery ETA.',
      parameters: {
        type: 'object',
        properties: { productId: { type: 'string' } },
        required: ['productId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getCart',
      description: 'Inspect the customer current shopping basket items, subtotal, delivery fee, and total.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'proposeCartAction',
      description: 'Propose adding, updating, or removing a specific product variant in the customer basket.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'update', 'remove'] },
          productId: { type: 'string' },
          variantId: { type: 'string' },
          quantity: { type: 'integer' },
        },
        required: ['action', 'productId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getCustomerOrders',
      description: 'Retrieve customer order history (requires authentication).',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getOrderStatus',
      description: 'Check status of a specific order ID (requires authentication).',
      parameters: {
        type: 'object',
        properties: { orderId: { type: 'string' } },
        required: ['orderId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'getStorePolicies',
      description: 'Get DK Market delivery options, free delivery threshold, payment methods, return policy, and support contact.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listCategories',
      description: 'List all DK Market primary grocery categories and subcategories.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'recommendForBudget',
      description: 'Recommend a basket of in-stock groceries for a goal (breakfast, dinner, cooking oil, snacks, groceries) strictly within maxBudgetInr.',
      parameters: {
        type: 'object',
        properties: {
          goal: { type: 'string' },
          maxBudgetInr: { type: 'number' },
        },
        required: ['maxBudgetInr'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'suggestRecipeIngredients',
      description: 'Suggest real in-stock DK Market ingredients for an Indian recipe or dish (e.g. dal tadka, biryani, poha, idli, paneer, chai).',
      parameters: {
        type: 'object',
        properties: {
          recipe: { type: 'string' },
        },
        required: ['recipe'],
      },
    },
  },
];

function executeTool(name, args, context) {
  switch (name) {
    case 'searchProducts':
      return searchProducts(args);
    case 'getProductDetails':
      return getProductDetails(args);
    case 'getProductPrice':
      return getProductPrice(args);
    case 'checkProductAvailability':
      return checkProductAvailability(args);
    case 'getCart':
      return getCart({ cart: context.cart });
    case 'proposeCartAction':
      return proposeCartAction(args);
    case 'getCustomerOrders':
      return getCustomerOrders({ authenticated: context.authenticated, userId: context.userId });
    case 'getOrderStatus':
      return getOrderStatus({ ...args, authenticated: context.authenticated, userId: context.userId });
    case 'getStorePolicies':
      return getStorePolicies();
    case 'listCategories':
      return listCategories();
    case 'recommendForBudget':
      return recommendForBudget(args);
    case 'suggestRecipeIngredients':
      return suggestRecipeIngredients(args);
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

async function runGroqConversation({ message, history, language, cart, authenticated, userId }) {
  const effectiveLang =
    language === 'indic-auto' ? detectResponseLanguage(message, 'indic-auto') : language;
  const langLabel =
    effectiveLang === 'hi-IN'
      ? 'Hindi (MUST write reply in Devanagari script हिन्दी, even if the customer wrote in Romanized Hindi)'
      : effectiveLang === 'kn-IN'
      ? 'Kannada (MUST write reply in Kannada script ಕನ್ನಡ, even if the customer wrote in Romanized Kannada)'
      : 'the same language the customer used (English, Hindi in Devanagari script, or Kannada in Kannada script)';

  const systemPrompt = `You are DK Assistant, a helpful, friendly grocery shopping employee at DK Market ("Fresh Products. Better Prices.").
Respond naturally in ${langLabel}. Keep replies concise, conversational, and easy to speak aloud (avoid complex markdown tables).
Rules:
1. NEVER invent product names, prices, stock status, discounts, ratings, delivery times, or order statuses. Always call the provided tools first.
2. When the customer asks to add, update, or remove an item:
   - If the request is ambiguous (multiple products or pack sizes match and the customer did NOT specify a size), list the matching options briefly and ask which one they want.
   - If the product and pack size are clear (e.g. "1 litre milk" matches the 1 L variant), you MUST call proposeCartAction first and ask the customer to confirm using the confirmation card. NEVER say "I have added" or claim a cart update succeeded before the customer confirms.
3. Never read internal product IDs aloud in your prose.
4. For budget requests (e.g. "breakfast under ₹200" or "dinner vegetables under ₹150"), call recommendForBudget and state the exact total without exceeding the budget.
5. If searchProducts returns 0 matches, suggest the returned alternatives instead of inventing items.
6. Never claim a payment or order placement succeeded.
7. When the customer asks about their orders or order status, ALWAYS call getCustomerOrders (or getOrderStatus if an order ID was provided) first. If authorized is false, tell the customer to sign in first rather than asking for an order ID.`;

  const messages = [{ role: 'system', content: systemPrompt }];
  for (const h of history.slice(-8)) {
    if (!h || typeof h.text !== 'string') continue;
    messages.push({
      role: h.role === 'assistant' ? 'assistant' : 'user',
      content: h.text.slice(0, 1000),
    });
  }
  messages.push({ role: 'user', content: message });

  const collectedProducts = [];
  let pendingCartAction = null;
  let cartSummary = null;

  for (let round = 0; round < 4; round++) {
    let apiRes = null;
    let lastErr = '';

    for (const modelName of GROQ_MODEL_FALLBACKS) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${GROQ_API_KEY}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            model: modelName,
            messages,
            tools: TOOL_DECLARATIONS,
            tool_choice: 'auto',
            temperature: 0.3,
          }),
        });
        if (res.ok) {
          apiRes = res;
          break;
        }
        lastErr = `Groq API error (${res.status}): ${(await res.text()).slice(0, 200)}`;
        if (res.status !== 404 && res.status !== 503 && res.status !== 429) {
          throw new Error(lastErr);
        }
      } finally {
        clearTimeout(timer);
      }
    }

    if (!apiRes) {
      throw new Error(lastErr || 'All Groq models unavailable.');
    }

    const data = await apiRes.json();
    const assistantMsg = data.choices?.[0]?.message;
    if (!assistantMsg) {
      throw new Error('Empty response from Groq.');
    }

    const toolCalls = assistantMsg.tool_calls || [];
    if (toolCalls.length === 0) {
      const replyText =
        (assistantMsg.content || '').trim() ||
        'I checked the DK Market catalog. How else can I help you?';
      return {
        reply: replyText,
        responseLanguage: detectResponseLanguage(replyText, language),
        products: collectedProducts.slice(0, 6),
        cartAction: pendingCartAction,
        cartSummary,
      };
    }

    messages.push(assistantMsg);

    for (const tc of toolCalls) {
      const fnName = tc.function?.name;
      let fnArgs = {};
      try {
        fnArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
      } catch {
        fnArgs = {};
      }
      const result = executeTool(fnName, fnArgs, { cart, authenticated, userId });

      if (
        (fnName === 'searchProducts' ||
          fnName === 'recommendForBudget' ||
          fnName === 'suggestRecipeIngredients') &&
        Array.isArray(result.products)
      ) {
        const list =
          result.products.length > 0 ? result.products : result.alternatives || [];
        for (const prod of list) {
          if (!collectedProducts.some((x) => x.id === prod.id)) {
            collectedProducts.push(prod);
          }
        }
      }
      if (fnName === 'getCart') {
        cartSummary = result;
      }
      if (fnName === 'getProductDetails' && result.found && result.product) {
        if (!collectedProducts.some((x) => x.id === result.product.id)) {
          collectedProducts.push(result.product);
        }
      }
      if (fnName === 'proposeCartAction' && result.valid && result.cartAction) {
        pendingCartAction = {
          ...result.cartAction,
          requiresConfirmation: Boolean(result.requiresConfirmation),
        };
      }

      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(result),
      });
    }
  }

  return {
    reply: 'Here is what I found in the DK Market catalog.',
    products: collectedProducts.slice(0, 6),
    cartAction: pendingCartAction,
  };
}

const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGIN || 'http://127.0.0.1:5173,http://localhost:5173'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (origin && (ALLOWED_ORIGINS.includes('*') || ALLOWED_ORIGINS.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
}

const server = http.createServer(async (req, res) => {
  applyCors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const ip = req.socket.remoteAddress || 'unknown';

  if (req.method === 'GET' && url.pathname === '/api/assistant/health') {
    return sendJson(res, 200, {
      ok: true,
      db: 'sqlite',
      provider: 'groq',
      configured: Boolean(GROQ_API_KEY),
      sttProvider: 'gnani',
      sttConfigured: Boolean(GNANI_API_KEY),
      ttsProvider: 'gnani',
      ttsConfigured: Boolean(GNANI_API_KEY),
      razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/tts/synthesize') {
    if (!checkRateLimit(ip)) {
      return sendJson(res, 429, {
        error: 'Too many speech synthesis requests. Please wait a moment.',
      });
    }
    if (!GNANI_API_KEY) {
      return sendJson(res, 503, {
        code: 'GNANI_NOT_CONFIGURED',
        error: 'Gnani AI TTS is not configured (GNANI_API_KEY missing).',
      });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { error: 'Invalid TTS request payload.' });
    }

    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1500) : '';
    if (!text) {
      return sendJson(res, 400, { error: 'Text is required for speech synthesis.' });
    }

    const requestedLang =
      typeof body.language === 'string' ? body.language : detectResponseLanguage(text);
    const resolvedLang = detectResponseLanguage(text, requestedLang);

    try {
      const tts = await synthesizeWithGnani({ text, language: resolvedLang });
      res.writeHead(200, {
        'Content-Type': tts.contentType,
        'Content-Length': tts.audioBuffer.length,
        'X-TTS-Language': tts.language,
        'X-TTS-Voice': tts.voice,
      });
      res.end(tts.audioBuffer);
      return;
    } catch (err) {
      const isTimeout = err.name === 'AbortError';
      const status = isTimeout ? 504 : err.status && err.status >= 400 ? err.status : 502;
      return sendJson(res, status, {
        error: isTimeout
          ? 'Gnani TTS timed out. Falling back to browser speech.'
          : err.message || 'Gnani TTS synthesis failed.',
      });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/stt/transcribe') {
    if (!checkRateLimit(ip)) {
      return sendJson(res, 429, {
        error: 'Too many transcription requests. Please wait a moment.',
      });
    }
    if (!GNANI_API_KEY) {
      return sendJson(res, 503, {
        code: 'GNANI_NOT_CONFIGURED',
        error:
          'Gnani AI speech-to-text is not configured yet. Please set GNANI_API_KEY in your backend .env file and restart the backend server.',
      });
    }

    let body;
    try {
      body = await readJsonBody(req, MAX_AUDIO_BYTES * 2);
    } catch (err) {
      const code = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      return sendJson(res, code, { error: 'Invalid or oversized audio payload.' });
    }

    if (typeof body.audioBase64 !== 'string' || !body.audioBase64.trim()) {
      return sendJson(res, 400, { error: 'Missing audioBase64 payload.' });
    }

    try {
      const result = await transcribeWithGnani({
        audioBase64: body.audioBase64,
        languageCode: typeof body.language === 'string' ? body.language : 'indic-auto',
      });
      return sendJson(res, 200, result);
    } catch (err) {
      const isTimeout = err.name === 'AbortError';
      const status = isTimeout ? 504 : err.status && err.status >= 400 ? err.status : 502;
      return sendJson(res, status, {
        error: isTimeout
          ? 'Gnani STT request timed out. Please try speaking again.'
          : err.message || 'Gnani STT transcription failed.',
      });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/assistant/chat') {
    if (!checkRateLimit(ip)) {
      return sendJson(res, 429, {
        error: 'Too many requests. Please wait a moment before sending another message.',
      });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      const code = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      return sendJson(res, code, { error: 'Invalid or oversized request payload.' });
    }

    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1000) : '';
    if (!message) {
      return sendJson(res, 400, { error: 'Message cannot be empty.' });
    }

    if (!GROQ_API_KEY) {
      return sendJson(res, 503, {
        code: 'AI_NOT_CONFIGURED',
        error:
          'DK Assistant Groq provider is not configured yet. Please set GROQ_API_KEY in your backend .env file and restart the backend server.',
      });
    }

    try {
      const authUser = getAuthUser(req);
      const result = await runGroqConversation({
        message,
        history: Array.isArray(body.history) ? body.history : [],
        language: typeof body.language === 'string' ? body.language : 'en-IN',
        cart: Array.isArray(body.cart) ? body.cart : [],
        authenticated: Boolean(authUser),
        userId: authUser?.id || '',
      });
      return sendJson(res, 200, result);
    } catch (err) {
      const isTimeout = err.name === 'AbortError';
      return sendJson(res, isTimeout ? 504 : 502, {
        error: isTimeout
          ? 'The AI assistant timed out. Please try again.'
          : 'Unable to reach the Groq AI provider right now. Please try again shortly.',
      });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/client-errors') {
    if (!checkRateLimit(ip)) {
      return sendJson(res, 429, { error: 'Rate limit exceeded.' });
    }
    try {
      const body = await readJsonBody(req, 16 * 1024);
      await logServerError('client-error', String(body.message || 'Unknown client error').slice(0, 300), {
        route: String(body.route || '').slice(0, 120),
        source: String(body.source || '').slice(0, 120),
      });
    } catch {
      // Ignore malformed error reports
    }
    return sendJson(res, 202, { ok: true });
  }

  try {
    const handled = await handleStoreApi({ req, res, url, sendJson, readJsonBody, readRawBody });
    if (handled !== false) return;
  } catch (err) {
    await logServerError('api-unhandled', err, { path: url.pathname, method: req.method });
    return sendJson(res, 500, { error: 'An unexpected server error occurred.' });
  }

  sendJson(res, 404, { error: 'Not found' });
});

const HOST = process.env.HOST || '0.0.0.0';
server.listen(PORT, HOST, () => {
  console.log(
    `DK Market API listening on http://${HOST}:${PORT} (Provider: groq, configured: ${Boolean(
      GROQ_API_KEY
    )})`
  );
});
