import { apiUrl } from './api';

export type AssistantLanguage = 'indic-auto' | 'en-IN' | 'hi-IN' | 'kn-IN';
export type ResolvedTtsLanguage = 'en-IN' | 'hi-IN' | 'kn-IN';

export const LANGUAGE_OPTIONS: { code: AssistantLanguage; label: string }[] = [
  { code: 'indic-auto', label: 'Auto (Mix)' },
  { code: 'en-IN', label: 'English' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi)' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ (Kannada)' },
];

export function detectLanguageFromText(
  text: string,
  fallback: AssistantLanguage = 'en-IN'
): ResolvedTtsLanguage {
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (fallback === 'hi-IN' || fallback === 'kn-IN' || fallback === 'en-IN') {
    return fallback;
  }
  return 'en-IN';
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/**
 * Clean technical tokens / internal IDs and markdown before speaking aloud.
 */
export function sanitizeForSpeech(text: string): string {
  return text
    .replace(/\b(bb|dk)-[a-z0-9-]+\b/gi, '')
    .replace(/[*_`#|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;

export function stopSpeaking(): void {
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // ignore
    }
    activeObjectUrl = null;
  }
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

async function waitForVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!isSpeechSynthesisSupported()) return [];
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return existing;

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener('voiceschanged', done);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener('voiceschanged', done);
    setTimeout(done, 600);
  });
}

async function speakWithBrowserFallback(
  cleanText: string,
  lang: ResolvedTtsLanguage,
  callbacks: SpeakCallbacks
): Promise<void> {
  if (!isSpeechSynthesisSupported()) {
    callbacks.onError?.(
      'Speech playback is unavailable: Gnani TTS failed and browser speech synthesis is unsupported.'
    );
    callbacks.onEnd?.();
    return;
  }

  const voices = await waitForVoices();
  const langPrefix = lang.slice(0, 2).toLowerCase();
  const matched =
    voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));

  if (!matched && lang !== 'en-IN') {
    callbacks.onError?.(
      `No ${lang === 'hi-IN' ? 'Hindi' : 'Kannada'} voice is available in this browser, and Gnani TTS could not play.`
    );
    callbacks.onEnd?.();
    return;
  }

  const utter = new SpeechSynthesisUtterance(cleanText);
  utter.lang = lang;
  if (matched) utter.voice = matched;

  utter.onstart = () => callbacks.onStart?.();
  utter.onend = () => callbacks.onEnd?.();
  utter.onerror = () => {
    callbacks.onError?.('Browser speech synthesis failed.');
    callbacks.onEnd?.();
  };

  window.speechSynthesis.speak(utter);
}

export interface SpeakCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onAutoplayBlocked?: () => void;
  onError?: (message: string) => void;
}

export async function speakResponse(
  text: string,
  languageCode: AssistantLanguage,
  callbacks: SpeakCallbacks = {}
): Promise<void> {
  const clean = sanitizeForSpeech(text);
  if (!clean) {
    callbacks.onEnd?.();
    return;
  }

  stopSpeaking();
  const resolvedLang = detectLanguageFromText(clean, languageCode);

  try {
    const res = await fetch(apiUrl('/api/tts/synthesize'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ text: clean, language: resolvedLang }),
    });

    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 0) {
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        activeAudio = audio;
        activeObjectUrl = url;

        audio.onended = () => {
          if (activeObjectUrl === url) {
            URL.revokeObjectURL(url);
            activeObjectUrl = null;
          }
          if (activeAudio === audio) activeAudio = null;
          callbacks.onEnd?.();
        };

        audio.onerror = () => {
          if (activeObjectUrl === url) {
            URL.revokeObjectURL(url);
            activeObjectUrl = null;
          }
          if (activeAudio === audio) activeAudio = null;
          callbacks.onError?.('Audio playback failed for the synthesized response.');
          callbacks.onEnd?.();
        };

        callbacks.onStart?.();
        try {
          await audio.play();
          return;
        } catch (playErr) {
          const errName = playErr instanceof Error ? playErr.name : '';
          stopSpeaking();
          if (errName === 'NotAllowedError') {
            callbacks.onAutoplayBlocked?.();
            callbacks.onEnd?.();
            return;
          }
          throw playErr;
        }
      }
    }
  } catch {
    // Fall through to browser speech synthesis fallback
  }

  await speakWithBrowserFallback(clean, resolvedLang, callbacks);
}
