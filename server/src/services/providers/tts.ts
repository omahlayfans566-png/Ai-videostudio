/**
 * TTS provider contract and factory.
 *
 * Any provider that converts text to an MP3/WAV audio buffer
 * implements TTSProvider. Routes and services only ever depend
 * on this interface — never on a concrete provider.
 *
 * PROVIDER SELECTION:
 *   TTS_PROVIDER=edge  (default) — @andresaya/edge-tts v1.9.0
 *   TTS_PROVIDER=azure            — Azure Speech F0 (500k chars/month)
 *
 * Both providers are accessed via backend env vars only.
 * No TTS credentials are ever sent to the frontend.
 */

export interface TTSVoice {
  id:       string;   // stable identifier passed back to generateSpeech
  name:     string;   // human label (e.g. "Aria - Female, en-US")
  language: string;   // BCP-47 (e.g. "en-US")
  gender:   'Male' | 'Female' | 'Unknown';
  styles?:  string[]; // speaking styles if supported
}

export interface TTSRequest {
  text:          string;
  voiceId:       string;
  speakingRate?: number;    // 0.5 – 2.0; default 1.0
  emotion?:      string;    // speaking style/emotion tag if supported
  label?:        string;    // internal label for logs
}

export interface TTSResult {
  buffer:          Buffer;
  mimeType:        string;   // 'audio/mpeg' or 'audio/wav'
  ext:             string;   // 'mp3' or 'wav'
  durationSeconds: number;   // best-effort estimate from byte count
  provider:        string;
  voiceId:         string;
  meta:            Record<string, unknown>;
}

export interface TTSProvider {
  readonly name:                string;
  readonly configured:          boolean;
  readonly notConfiguredReason?: string;
  readonly commercialUseNote:   string;
  /** Returns the available voices. May be cached. */
  listVoices(language?: string): Promise<TTSVoice[]>;
  generateSpeech(req: TTSRequest): Promise<TTSResult>;
}

import { getEdgeTTSProvider } from './edgeTts';

let _cached: TTSProvider | null = null;

export function getTTSProvider(): TTSProvider {
  if (!_cached) {
    _cached = getEdgeTTSProvider();
  }
  return _cached;
}

export function resetTTSProvider(): void {
  _cached = null;
}
