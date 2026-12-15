// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  isSpeechRecognitionSupported,
  VoiceDictationSession,
} from '../voice/speechService';

describe('VoiceDictationSession', () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  });

  it('reports unsupported and triggers onError when SpeechRecognition is absent', () => {
    expect(isSpeechRecognitionSupported()).toBe(false);
    const onError = vi.fn();
    const session = new VoiceDictationSession({
      onFinalText: vi.fn(),
      onStateChange: vi.fn(),
      onError,
    });

    expect(session.start()).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('streams interim and final transcripts and stops cleanly', () => {
    let instance: {
      onresult: ((e: unknown) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    } | null = null;

    class MockSpeechRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn(() => {
        this.onend?.();
      });
      abort = vi.fn();
      constructor() {
        instance = this;
      }
    }

    (window as unknown as Record<string, unknown>).webkitSpeechRecognition =
      MockSpeechRecognition;
    expect(isSpeechRecognitionSupported()).toBe(true);

    const onFinalText = vi.fn();
    const onInterimText = vi.fn();
    const onStateChange = vi.fn();
    const session = new VoiceDictationSession({
      onFinalText,
      onInterimText,
      onStateChange,
      onError: vi.fn(),
    });

    expect(session.start('es-ES')).toBe(true);
    expect(session.isListening).toBe(true);
    expect(onStateChange).toHaveBeenCalledWith(true);

    instance!.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: false, length: 1, 0: { transcript: 'abrir menú' } }],
    });
    expect(onInterimText).toHaveBeenCalledWith('abrir menú');

    instance!.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, length: 1, 0: { transcript: 'Abrir menú archivo' } }],
    });
    expect(onFinalText).toHaveBeenCalledWith('Abrir menú archivo');

    session.stop();
    expect(session.isListening).toBe(false);
    expect(onStateChange).toHaveBeenCalledWith(false);
  });
});
