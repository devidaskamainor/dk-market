import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiUrl } from '../services/api';
import {
  AlertCircle,
  Check,
  Globe,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  Minus,
  Play,
  Plus,
  Send,
  ShoppingBag,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BB_PRODUCTS, Product } from '../data/mockData';
import { useApp } from '../context/AppContext';
import {
  AssistantLanguage,
  blobToBase64,
  detectLanguageFromText,
  LANGUAGE_OPTIONS,
  ResolvedTtsLanguage,
  speakResponse,
  stopSpeaking,
} from '../services/speech';
import {
  isAudioRecordingSupported,
  startWavRecorder,
  WavRecorderHandle,
} from '../services/audioRecorder';
import './DKAssistant.css';

interface CartProposal {
  action: 'add' | 'update' | 'remove';
  productId: string;
  variantId: string;
  quantity: number;
  productName: string;
  brand: string;
  packSize: string;
  unitPriceInr: number;
  requiresConfirmation?: boolean;
  applied?: boolean;
}

interface CartSummaryData {
  itemCount: number;
  subtotalInr: number;
  deliveryFeeInr: number;
  estimatedTotalInr: number;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  languageCode?: ResolvedTtsLanguage;
  products?: Product[];
  cartAction?: CartProposal | null;
  cartSummary?: CartSummaryData | null;
  isError?: boolean;
}

const WELCOME_MESSAGE =
  "Hi! Welcome to DK Market. I'm your shopping assistant. You can ask me to find groceries, compare prices, recommend products, or help you manage your cart. What would you like today?";

const SUGGESTED_QUESTIONS = [
  'Find fresh fruits.',
  'Show rice under ₹100.',
  'Recommend breakfast items.',
  'Add milk to my shopping list.',
  'Find household cleaning products.',
  'Help me choose vegetables for dinner.',
];

export const DKAssistant: React.FC = () => {
  const { basket, addToBasket, removeFromBasket, deleteFromBasket, user } = useApp();

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: WELCOME_MESSAGE,
      languageCode: 'en-IN',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [language, setLanguage] = useState<AssistantLanguage>('indic-auto');
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('dk_assistant_voice_enabled');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [autoplayBlockedMsgId, setAutoplayBlockedMsgId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const [sttStatus, setSttStatus] = useState<'checking' | 'ready' | 'needs-key' | 'offline'>(
    'checking'
  );

  const recorderRef = useRef<WavRecorderHandle | null>(null);
  const spokenIdsRef = useRef<Set<string>>(new Set());
  const endRef = useRef<HTMLDivElement>(null);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const micSupported = isAudioRecordingSupported();

  useEffect(() => {
    try {
      localStorage.setItem('dk_assistant_voice_enabled', String(voiceEnabled));
    } catch {
      // ignore
    }
  }, [voiceEnabled]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen, loading, isTranscribing]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetch(apiUrl('/api/assistant/health'), { credentials: 'include' })
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        setSttStatus(d.sttConfigured ? 'ready' : 'needs-key');
      })
      .catch(() => {
        if (active) setSttStatus('offline');
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
      stopSpeaking();
    };
  }, []);

  const playMessageAudio = async (
    msgId: string,
    text: string,
    lang: AssistantLanguage
  ) => {
    setVoiceError('');
    setAutoplayBlockedMsgId(null);
    await speakResponse(text, lang, {
      onStart: () => setSpeakingMsgId(msgId),
      onEnd: () => setSpeakingMsgId((prev) => (prev === msgId ? null : prev)),
      onAutoplayBlocked: () => setAutoplayBlockedMsgId(msgId),
      onError: (err) => setVoiceError(err),
    });
  };

  const sendMessage = async (rawText?: string, overrideLang?: AssistantLanguage) => {
    const text = (rawText ?? input).trim();
    if (!text || loading) return;

    const reqLang = overrideLang ?? language;
    setVoiceError('');
    setInput('');
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const res = await fetch(apiUrl('/api/assistant/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          message: text,
          language: reqLang,
          authenticated: Boolean(user),
          history: nextHistory
            .filter((m) => !m.isError)
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })),
          cart: basket.map((b) => ({
            productId: b.product.id,
            variantId: b.variant.id,
            quantity: b.quantity,
          })),
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const errText =
          data.error ||
          `Assistant request failed (HTTP ${res.status}). Please try again.`;
        setMessages((prev) => [
          ...prev,
          { id: `e-${Date.now()}`, role: 'assistant', text: errText, isError: true },
        ]);
        return;
      }

      const replyText =
        typeof data.reply === 'string' && data.reply.trim()
          ? data.reply
          : 'Here is what I found in DK Market.';

      const resolvedLang: ResolvedTtsLanguage =
        data.responseLanguage === 'hi-IN' ||
        data.responseLanguage === 'kn-IN' ||
        data.responseLanguage === 'en-IN'
          ? data.responseLanguage
          : detectLanguageFromText(replyText, reqLang);

      const msgId = `a-${Date.now()}`;
      const assistantMsg: ChatMessage = {
        id: msgId,
        role: 'assistant',
        text: replyText,
        languageCode: resolvedLang,
        products: Array.isArray(data.products) ? data.products : undefined,
        cartAction: data.cartAction || null,
        cartSummary: data.cartSummary || null,
      };

      setMessages((prev) => [...prev, assistantMsg]);

      if (voiceEnabled && !spokenIdsRef.current.has(msgId)) {
        spokenIdsRef.current.add(msgId);
        void playMessageAudio(msgId, replyText, resolvedLang);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: 'Could not reach the DK Market assistant server. Please ensure the backend server is running (`npm run server`).',
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleMic = async () => {
    setVoiceError('');
    if (isTranscribing || loading) return;

    if (isListening) {
      const handle = recorderRef.current;
      recorderRef.current = null;
      setIsListening(false);
      if (!handle) return;

      setIsTranscribing(true);
      try {
        const wavBlob = await handle.stop();
        const audioBase64 = await blobToBase64(wavBlob);
        const res = await fetch(apiUrl('/api/stt/transcribe'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ audioBase64, language }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setVoiceError(data.error || `Gnani STT failed (HTTP ${res.status}).`);
          return;
        }
        const transcript = (data.transcript || '').trim();
        if (!transcript) {
          setVoiceError('No speech detected. Please speak clearly or type your message.');
          return;
        }
        const detectedLang: AssistantLanguage =
          data.detectedLanguage === 'hi-IN' ||
          data.detectedLanguage === 'kn-IN' ||
          data.detectedLanguage === 'en-IN'
            ? data.detectedLanguage
            : language;
        setIsTranscribing(false);
        await sendMessage(transcript, detectedLang);
      } catch {
        setVoiceError('Failed to transcribe audio via Gnani AI. Please type your request.');
      } finally {
        setIsTranscribing(false);
      }
      return;
    }

    stopSpeaking();
    setSpeakingMsgId(null);
    try {
      const handle = await startWavRecorder();
      recorderRef.current = handle;
      setIsListening(true);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'UNSUPPORTED_BROWSER') {
        setVoiceError('Audio recording is not supported in this browser. Please use text chat.');
      } else if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setVoiceError('Microphone permission denied. Allow mic access or type your message below.');
      } else if (name === 'NotFoundError') {
        setVoiceError('No microphone found. Please connect a mic or type your message.');
      } else {
        setVoiceError('Could not start microphone recording.');
      }
    }
  };

  const applyProposedCartAction = (msgId: string, proposal: CartProposal) => {
    const product = BB_PRODUCTS.find((p) => p.id === proposal.productId);
    if (!product) return;
    const variant =
      product.variants.find((v) => v.id === proposal.variantId) || product.variants[0];

    if (proposal.action === 'add') {
      for (let i = 0; i < proposal.quantity; i++) {
        addToBasket(product, variant);
      }
    } else if (proposal.action === 'remove') {
      deleteFromBasket(product.id, variant.id);
    } else if (proposal.action === 'update') {
      const current =
        basket.find((b) => b.product.id === product.id && b.variant.id === variant.id)
          ?.quantity || 0;
      const diff = proposal.quantity - current;
      if (diff > 0) {
        for (let i = 0; i < diff; i++) addToBasket(product, variant);
      } else if (diff < 0) {
        for (let i = 0; i < Math.abs(diff); i++) removeFromBasket(product.id, variant.id);
      }
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.cartAction
          ? { ...m, cartAction: { ...m.cartAction, applied: true } }
          : m
      )
    );
  };

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          className="dk-assistant-fab"
          onClick={() => setIsOpen(true)}
          aria-label="Ask DK Assistant"
        >
          <MessageCircle size={22} />
          <span>Ask DK Assistant</span>
        </button>
      )}

      {isOpen && (
        <section className="dk-assistant-panel" aria-label="DK Market Shopping Assistant">
          {/* Header */}
          <header className="dk-assistant-head">
            <div className="dk-assistant-head__title">
              <div className="dk-assistant-avatar">
                <ShoppingBag size={18} />
              </div>
              <div>
                <strong>DK Assistant</strong>
                <span>
                  {speakingMsgId
                    ? 'Speaking...'
                    : sttStatus === 'ready'
                    ? 'Gnani Voice Ready'
                    : sttStatus === 'needs-key'
                    ? 'Voice needs GNANI_API_KEY'
                    : sttStatus === 'offline'
                    ? 'Backend offline'
                    : 'Fresh Products. Better Prices.'}
                </span>
              </div>
            </div>

            <div className="dk-assistant-head__controls">
              <label className="dk-lang-select" title="Assistant Language">
                <Globe size={14} />
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as AssistantLanguage)}
                  aria-label="Select assistant language"
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {speakingMsgId && (
                <button
                  type="button"
                  className="dk-head-icon-btn"
                  onClick={() => {
                    stopSpeaking();
                    setSpeakingMsgId(null);
                  }}
                  title="Stop speaking"
                  aria-label="Stop speech playback"
                >
                  <Square size={14} fill="currentColor" />
                </button>
              )}

              <button
                type="button"
                className="dk-head-icon-btn"
                onClick={() => {
                  if (voiceEnabled) {
                    stopSpeaking();
                    setSpeakingMsgId(null);
                  }
                  setVoiceEnabled((v) => !v);
                }}
                title={voiceEnabled ? 'Mute voice replies' : 'Unmute voice replies'}
                aria-label={voiceEnabled ? 'Mute voice replies' : 'Unmute voice replies'}
              >
                {voiceEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>

              <button
                type="button"
                className="dk-head-icon-btn"
                onClick={() => setIsOpen(false)}
                aria-label="Close assistant"
              >
                <X size={18} />
              </button>
            </div>
          </header>

          {/* Messages */}
          <div className="dk-assistant-body">
            {messages.map((msg) => {
              const isThisSpeaking = speakingMsgId === msg.id;
              const isAutoplayBlocked = autoplayBlockedMsgId === msg.id;
              return (
                <div
                  key={msg.id}
                  className={`dk-msg ${msg.role === 'user' ? 'dk-msg--user' : 'dk-msg--bot'} ${
                    msg.isError ? 'dk-msg--error' : ''
                  }`}
                >
                  {msg.isError && <AlertCircle size={15} className="dk-msg__err-icon" />}
                  <p>{msg.text}</p>

                  {msg.role === 'assistant' && !msg.isError && (
                    <div className="dk-msg-audio-bar">
                      {isThisSpeaking ? (
                        <button
                          type="button"
                          className="dk-msg-audio-btn is-playing"
                          onClick={() => {
                            stopSpeaking();
                            setSpeakingMsgId(null);
                          }}
                        >
                          <Square size={11} fill="currentColor" /> Stop
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={`dk-msg-audio-btn ${
                            isAutoplayBlocked ? 'is-blocked' : ''
                          }`}
                          onClick={() =>
                            void playMessageAudio(
                              msg.id,
                              msg.text,
                              msg.languageCode || language
                            )
                          }
                        >
                          {isAutoplayBlocked ? <Play size={12} /> : <Volume2 size={12} />}
                          {isAutoplayBlocked ? 'Play Audio' : 'Listen'}
                        </button>
                      )}
                    </div>
                  )}

                  {msg.products && msg.products.length > 0 && (
                    <div className="dk-msg-products">
                      {msg.products.map((p) => {
                        const chosenId = selectedVariants[p.id] || p.variants[0]?.id;
                        const v =
                          p.variants.find((vr) => vr.id === chosenId) || p.variants[0];
                        const inStock = p.inStock !== false;
                        const inCartQty =
                          basket.find(
                            (b) => b.product.id === p.id && b.variant.id === v.id
                          )?.quantity || 0;
                        return (
                          <div key={p.id} className="dk-chat-prod">
                            <img
                              src={p.image}
                              alt={p.name}
                              onError={(e) => {
                                e.currentTarget.src = '/images/product-fallback.svg';
                              }}
                            />
                            <div className="dk-chat-prod__info">
                              <span className="dk-chat-prod__brand">{p.brand}</span>
                              <strong>{p.name}</strong>
                              <span className="dk-chat-prod__meta">
                                ₹{v.price.toFixed(2)} • {inStock ? 'In Stock' : 'Out of Stock'}
                              </span>
                              {p.variants.length > 1 ? (
                                <select
                                  className="dk-chat-prod__pack"
                                  value={v.id}
                                  onChange={(e) =>
                                    setSelectedVariants((prev) => ({
                                      ...prev,
                                      [p.id]: e.target.value,
                                    }))
                                  }
                                  aria-label={`Select pack size for ${p.name}`}
                                >
                                  {p.variants.map((vr) => (
                                    <option key={vr.id} value={vr.id}>
                                      {vr.label} (₹{vr.price})
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="dk-chat-prod__pack-label">{v.label}</span>
                              )}
                            </div>
                            {inCartQty === 0 ? (
                              <button
                                type="button"
                                className="dk-chat-prod__add"
                                disabled={!inStock}
                                onClick={() => addToBasket(p, v)}
                              >
                                Add
                              </button>
                            ) : (
                              <div className="dk-chat-prod__qty">
                                <button
                                  type="button"
                                  onClick={() => removeFromBasket(p.id, v.id)}
                                  aria-label="Decrease quantity"
                                >
                                  <Minus size={12} />
                                </button>
                                <span>{inCartQty}</span>
                                <button
                                  type="button"
                                  onClick={() => addToBasket(p, v)}
                                  aria-label="Increase quantity"
                                >
                                  <Plus size={12} />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {msg.cartSummary && (
                    <div className="dk-cart-summary-card">
                      <div>
                        <strong>
                          Basket: {msg.cartSummary.itemCount} items • ₹
                          {msg.cartSummary.estimatedTotalInr.toFixed(2)}
                        </strong>
                        <span>
                          Subtotal ₹{msg.cartSummary.subtotalInr.toFixed(2)} • Delivery{' '}
                          {msg.cartSummary.deliveryFeeInr === 0
                            ? 'FREE'
                            : `₹${msg.cartSummary.deliveryFeeInr}`}
                        </span>
                      </div>
                      <Link
                        to="/basket"
                        className="dk-cart-summary-link"
                        onClick={() => setIsOpen(false)}
                      >
                        View Basket
                      </Link>
                    </div>
                  )}

                  {msg.cartAction && (
                    <div className="dk-cart-confirm">
                      <div>
                        <strong>
                          {msg.cartAction.action.toUpperCase()}: {msg.cartAction.quantity} ×{' '}
                          {msg.cartAction.productName} ({msg.cartAction.packSize})
                        </strong>
                        <span>
                          ₹{(msg.cartAction.unitPriceInr * msg.cartAction.quantity).toFixed(2)}
                        </span>
                      </div>
                      {msg.cartAction.applied ? (
                        <span className="dk-cart-applied">
                          <Check size={14} /> Updated Cart
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="dk-cart-confirm__btn"
                          onClick={() => applyProposedCartAction(msg.id, msg.cartAction!)}
                        >
                          Confirm
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {messages.length === 1 && (
              <div className="dk-suggestions">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="dk-suggestion-chip"
                    onClick={() => sendMessage(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {(loading || isTranscribing) && (
              <div className="dk-msg dk-msg--bot dk-msg--loading">
                <Loader2 size={15} className="dk-spin" />
                <span>
                  {isTranscribing
                    ? 'Transcribing speech with Gnani AI...'
                    : 'Checking DK Market catalog...'}
                </span>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Voice / Input Footer */}
          {voiceError && <div className="dk-voice-err">{voiceError}</div>}
          {isListening && (
            <div className="dk-listening-bar">
              <span className="dk-pulse-dot" /> Recording ({language})... Click mic again to
              send.
            </div>
          )}

          <form
            className="dk-assistant-footer"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <button
              type="button"
              className={`dk-mic-btn ${isListening ? 'is-listening' : ''}`}
              onClick={handleToggleMic}
              disabled={!micSupported || isTranscribing || loading}
              title={
                micSupported
                  ? isListening
                    ? 'Stop recording & transcribe'
                    : 'Speak using Gnani AI STT'
                  : 'Audio recording unsupported in this browser'
              }
              aria-label={isListening ? 'Stop voice recording' : 'Start voice recording'}
            >
              {micSupported ? <Mic size={18} /> : <MicOff size={18} />}
            </button>

            <input
              type="text"
              placeholder="Ask about groceries, prices, or your cart..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />

            <button
              type="submit"
              className="dk-send-btn"
              disabled={!input.trim() || loading || isTranscribing}
              aria-label="Send message"
            >
              <Send size={17} />
            </button>
          </form>
        </section>
      )}
    </>
  );
};
