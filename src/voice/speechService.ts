/**
 * Wrapper around the browser Web Speech API (SpeechRecognition) for
 * hands-free step description dictation.
 */

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export interface DictationCallbacks {
  onFinalText: (text: string) => void;
  onInterimText?: (text: string) => void;
  onStateChange: (listening: boolean) => void;
  onError: (message: string) => void;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Permiso de micrófono denegado.',
  'service-not-allowed': 'El servicio de dictado por voz no está permitido.',
  'no-speech': 'No se detectó voz. Intenta hablar más cerca del micrófono.',
  'audio-capture': 'No se encontró ningún micrófono disponible.',
  network: 'El dictado por voz requiere conexión para el motor del navegador.',
};

export class VoiceDictationSession {
  private recognition: SpeechRecognitionInstance | null = null;
  private listening = false;
  private callbacks: DictationCallbacks;

  constructor(callbacks: DictationCallbacks) {
    this.callbacks = callbacks;
  }

  get isListening(): boolean {
    return this.listening;
  }

  start(lang = 'es-ES'): boolean {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      this.callbacks.onError(
        'Tu navegador no soporta dictado por voz (usa Chrome o Edge).',
      );
      return false;
    }

    if (this.listening) {
      this.stop();
    }

    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalChunk += transcript;
        } else {
          interim += transcript;
        }
      }
      if (interim.trim()) {
        this.callbacks.onInterimText?.(interim.trim());
      }
      if (finalChunk.trim()) {
        this.callbacks.onInterimText?.('');
        this.callbacks.onFinalText(finalChunk.trim());
      }
    };

    rec.onerror = (event) => {
      if (event.error === 'aborted') return;
      const msg =
        ERROR_MESSAGES[event.error] ??
        `Error de dictado por voz (${event.error}).`;
      this.callbacks.onError(msg);
    };

    rec.onend = () => {
      this.listening = false;
      this.recognition = null;
      this.callbacks.onInterimText?.('');
      this.callbacks.onStateChange(false);
    };

    try {
      rec.start();
      this.recognition = rec;
      this.listening = true;
      this.callbacks.onStateChange(true);
      return true;
    } catch {
      this.listening = false;
      this.recognition = null;
      this.callbacks.onError('No se pudo iniciar el micrófono.');
      return false;
    }
  }

  stop(): void {
    if (!this.recognition) return;
    try {
      this.recognition.stop();
    } catch {
      this.recognition.abort();
    }
  }
}
