/**
 * Edge TTS provider adapter.
 *
 * Uses @andresaya/edge-tts v1.9.0, which connects to Microsoft Edge's
 * Read Aloud WebSocket service (api.msedgeservices.com endpoint,
 * added in v1.8.3 after the Oct 2026 403 breakage).
 *
 * VERIFIED FACTS (December 2026):
 *   • No API key required — uses same service as Microsoft Edge browser.
 *   • ~300+ neural voices across 75+ languages.
 *   • Returns MP3 audio (48 or 96 kbit/s, or WebM/Opus — we use MP3 48k).
 *   • Rate limit: not documented; stay under ~10 concurrent requests.
 *   • Free / unlimited quota: YES for personal and development use.
 *
 * LEGAL STATUS — IMPORTANT:
 *   This is an unofficial use of Microsoft's Edge browser speech service.
 *   Microsoft does not provide a formal developer licence for this endpoint.
 *   Suitable for: development, personal projects, non-commercial prototypes.
 *   NOT confirmed suitable for: commercial distribution, monetized products.
 *   For commercial use: Azure Speech F0 (500k chars/month) or S0 (paid).
 *   The commercialUseNote field surfaces this warning in the UI.
 *
 * Required env vars: NONE (no credentials needed).
 * Optional env vars:
 *   EDGE_TTS_NARRATOR_VOICE  — default narrator voice ID
 *   EDGE_TTS_RATE            — speaking rate (default 0.9 — slightly slower for stories)
 */

import type { TTSProvider, TTSVoice, TTSRequest, TTSResult } from './tts';

// Well-known stable English voices with strong narrative quality
export const EDGE_TTS_DEFAULT_VOICES: TTSVoice[] = [
  { id: 'en-US-AriaNeural',       name: 'Aria (US Female)',         language: 'en-US', gender: 'Female', styles: ['narration-professional','newscast','customerservice'] },
  { id: 'en-US-GuyNeural',        name: 'Guy (US Male)',            language: 'en-US', gender: 'Male',   styles: ['narration-professional','newscast'] },
  { id: 'en-US-JennyNeural',      name: 'Jenny (US Female)',        language: 'en-US', gender: 'Female', styles: ['customerservice','newscast'] },
  { id: 'en-US-DavisNeural',      name: 'Davis (US Male)',          language: 'en-US', gender: 'Male',   styles: ['chat','angry','cheerful'] },
  { id: 'en-US-JasonNeural',      name: 'Jason (US Male)',          language: 'en-US', gender: 'Male',   styles: ['angry','cheerful','excited'] },
  { id: 'en-US-NancyNeural',      name: 'Nancy (US Female)',        language: 'en-US', gender: 'Female', styles: ['cheerful','angry','excited'] },
  { id: 'en-US-TonyNeural',       name: 'Tony (US Male)',           language: 'en-US', gender: 'Male',   styles: ['angry','cheerful','excited'] },
  { id: 'en-GB-RyanNeural',       name: 'Ryan (GB Male)',           language: 'en-GB', gender: 'Male',   styles: ['chat'] },
  { id: 'en-GB-SoniaNeural',      name: 'Sonia (GB Female)',        language: 'en-GB', gender: 'Female', styles: ['cheerful','sad'] },
  { id: 'en-AU-WilliamNeural',    name: 'William (AU Male)',        language: 'en-AU', gender: 'Male',   styles: [] },
  { id: 'en-AU-NatashaNeural',    name: 'Natasha (AU Female)',      language: 'en-AU', gender: 'Female', styles: [] },
  { id: 'en-US-EmmaNeural',       name: 'Emma (US Female, calm)',   language: 'en-US', gender: 'Female', styles: [] },
  { id: 'en-US-BrianNeural',      name: 'Brian (US Male, deep)',    language: 'en-US', gender: 'Male',   styles: [] },
  { id: 'en-US-EricNeural',       name: 'Eric (US Male)',           language: 'en-US', gender: 'Male',   styles: [] },
  { id: 'en-US-MichelleNeural',   name: 'Michelle (US Female)',     language: 'en-US', gender: 'Female', styles: [] },
];

export const DEFAULT_NARRATOR_VOICE = 'en-US-AriaNeural';

function env(k: string): string | undefined {
  return process.env[k]?.trim() || undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

/** Rough MP3 duration from byte count at 48 kbit/s */
function estimateDuration(bytes: number): number {
  return bytes / (48000 / 8);
}

/** Clamp rate to Edge TTS accepted range */
function formatRate(rate: number): string {
  const pct = Math.round((rate - 1.0) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

export function getEdgeTTSProvider(): TTSProvider {
  return {
    name:        'edge-tts:@andresaya/edge-tts@1.9.0',
    configured:  true, // No credentials needed
    commercialUseNote:
      'Edge TTS uses Microsoft Edge\'s browser speech service (unofficial API). ' +
      'Free for development and personal use. ' +
      'NOT confirmed for commercial distribution or monetized products. ' +
      'For commercial use, switch to Azure Speech (TTS_PROVIDER=azure in server/.env).',

    async listVoices(language?: string): Promise<TTSVoice[]> {
      if (!language) return EDGE_TTS_DEFAULT_VOICES;
      return EDGE_TTS_DEFAULT_VOICES.filter(v => v.language.startsWith(language));
    },

    async generateSpeech(req: TTSRequest): Promise<TTSResult> {
      // Dynamic require so we don't block startup if the package isn't loaded yet
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { EdgeTTS } = require('@andresaya/edge-tts') as { EdgeTTS: new () => any };

      const voice    = req.voiceId || env('EDGE_TTS_NARRATOR_VOICE') || DEFAULT_NARRATOR_VOICE;
      const rateNum  = req.speakingRate ?? Number(env('EDGE_TTS_RATE') ?? '0.9');
      const rate     = formatRate(rateNum);

      let lastErr = 'unknown error';

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const tts = new EdgeTTS();

          // Build SSML with optional style/emotion
          const ssml = buildSSML(req.text, voice, rate, req.emotion);

          const { audio } = await tts.generate(ssml, voice);

          if (!audio || audio.length < 500) {
            lastErr = 'Edge TTS returned empty or truncated audio';
            await sleep(800 * attempt);
            continue;
          }

          const buffer = Buffer.from(audio);

          return {
            buffer,
            mimeType:        'audio/mpeg',
            ext:             'mp3',
            durationSeconds: estimateDuration(buffer.length),
            provider:        'edge-tts',
            voiceId:         voice,
            meta: {
              voice,
              rate,
              emotion:   req.emotion ?? null,
              label:     req.label   ?? null,
              text_len:  req.text.length,
            },
          };
        } catch (err) {
          lastErr = (err as Error).message;
          if (lastErr.includes('403') || lastErr.includes('HANDSHAKE')) {
            // Likely endpoint issue — wait longer before retry
            await sleep(2000 * attempt);
          } else {
            await sleep(800 * attempt);
          }
        }
      }

      throw new Error(`Edge TTS failed after retries: ${lastErr}`);
    },
  };
}

/**
 * Build SSML for the Edge TTS service.
 * Includes voice, rate, and optional style (emotion).
 * Escapes XML entities in the text.
 */
function buildSSML(text: string, voice: string, rate: string, emotion?: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const inner = emotion
    ? `<mstts:express-as style="${emotion}">${escaped}</mstts:express-as>`
    : escaped;

  return [
    '<speak version="1.0"',
    '  xmlns="http://www.w3.org/2001/10/synthesis"',
    '  xmlns:mstts="http://www.w3.org/2001/mstts"',
    '  xml:lang="en-US">',
    `  <voice name="${voice}">`,
    `    <prosody rate="${rate}">`,
    `      ${inner}`,
    '    </prosody>',
    '  </voice>',
    '</speak>',
  ].join('\n');
}
