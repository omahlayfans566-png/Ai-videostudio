/**
 * Image generation provider contract and factory.
 *
 * Any provider that can convert a text prompt into a PNG/JPEG buffer
 * implements ImageGenProvider. The character-reference route and future
 * scene-illustration stage only ever depend on this interface.
 */

export interface ImageGenRequest {
  prompt: string;
  /** Width in pixels. Provider may clamp to its supported range. */
  width?: number;
  /** Height in pixels. Provider may clamp to its supported range. */
  height?: number;
  /** Deterministic seed for reproducibility (best-effort — not all providers support). */
  seed?: number;
  /** Internal label used in logs and generation metadata. */
  label?: string;
}

export interface ImageGenResult {
  /** Raw image bytes (PNG or JPEG). */
  buffer: Buffer;
  /** MIME type, e.g. 'image/png'. */
  mimeType: string;
  /** File extension without dot, e.g. 'png'. */
  ext: string;
  /** Provider name used. */
  provider: string;
  /** Model identifier used. */
  model: string;
  /** Approximate Neurons/credits consumed (0 when unknown). */
  cost: number;
  /** Generation metadata for storage. */
  meta: Record<string, unknown>;
}

export interface ImageGenProvider {
  readonly name: string;
  readonly configured: boolean;
  readonly notConfiguredReason?: string;
  /** Honest description of consistency support. */
  readonly consistencyNote: string;
  generateImage(req: ImageGenRequest): Promise<ImageGenResult>;
}

import { getCloudflareImageProvider } from './cloudflareImageGen';

let _cached: ImageGenProvider | null = null;

export function getImageGenProvider(): ImageGenProvider {
  if (!_cached) {
    _cached = getCloudflareImageProvider();
  }
  return _cached;
}

/** Invalidate cache (used in tests to reload env after change). */
export function resetImageGenProvider(): void {
  _cached = null;
}
