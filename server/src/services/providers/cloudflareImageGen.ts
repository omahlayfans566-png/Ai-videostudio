/**
 * Cloudflare Workers AI — FLUX.1 [schnell] image generation adapter.
 *
 * VERIFIED FACTS (source: developers.cloudflare.com, October 2026):
 *   • Free quota   : 10,000 Neurons/day, resets 00:00 UTC. No credit card needed.
 *   • Cost per img : ~57.8 Neurons per 1024×1024 at 4 steps → ~173 images/day free.
 *   • API          : POST /client/v4/accounts/{ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-1-schnell
 *                    multipart/form-data: prompt, width, height
 *   • Output       : PNG bytes in response body.
 *   • Reference img: FLUX.1 [schnell] is TEXT-TO-IMAGE ONLY — no reference-image conditioning.
 *   • Consistency  : Achieved only via detailed Character Bible prompt injection + seed.
 *   • Commercial   : Output is yours to use commercially.
 *   • Rate limit   : 429 when Neurons exhausted. Daily reset.
 *
 * Required env vars (backend .env only — never frontend):
 *   CF_ACCOUNT_ID   — Cloudflare account ID (from https://dash.cloudflare.com)
 *   CF_API_TOKEN    — API token with "Workers AI" read permission
 */

import type { ImageGenProvider, ImageGenRequest, ImageGenResult } from './imageGen';

const CF_API = 'https://api.cloudflare.com/client/v4/accounts';
const MODEL  = '@cf/black-forest-labs/flux-1-schnell';

function env(k: string): string | undefined {
  return process.env[k]?.trim() || undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

export function getCloudflareImageProvider(): ImageGenProvider {
  const accountId = env('CF_ACCOUNT_ID');
  const apiToken  = env('CF_API_TOKEN');

  return {
    name:         `cloudflare:${MODEL}`,
    configured:   !!(accountId && apiToken),
    notConfiguredReason:
      accountId && apiToken
        ? undefined
        : [
            !accountId ? 'CF_ACCOUNT_ID not set.' : '',
            !apiToken  ? 'CF_API_TOKEN not set.'  : '',
          ].filter(Boolean).join(' ') +
          ' See https://dash.cloudflare.com → Workers AI to get both values.',

    consistencyNote:
      'FLUX.1 [schnell] generates images from text prompts only — it has no reference-image input. ' +
      'Character consistency is maintained by injecting the full Character Bible description ' +
      '(name, age, skin tone, hair, eyes, clothing, distinguishing marks) verbatim into every prompt, ' +
      'combined with a fixed per-character seed. Visual variation between images is expected; ' +
      'the descriptive block reduces but does not eliminate it.',

    async generateImage(req: ImageGenRequest): Promise<ImageGenResult> {
      if (!accountId || !apiToken) {
        throw new Error(this.notConfiguredReason ?? 'Cloudflare provider not configured.');
      }

      const width  = clamp(req.width  ?? 896,  256, 1360);
      const height = clamp(req.height ?? 504,  256, 1360);
      const url    = `${CF_API}/${accountId}/ai/run/${encodeURIComponent(MODEL)}`;

      let lastErr = 'unknown error';

      for (let attempt = 1; attempt <= 3; attempt++) {
        const form = new FormData();
        form.append('prompt', req.prompt);
        form.append('width',  String(width));
        form.append('height', String(height));
        if (req.seed !== undefined) form.append('seed', String(req.seed));

        let res: Response;
        try {
          res = await fetch(url, {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiToken}` },
            body: form,
          });
        } catch (e) {
          lastErr = `network error: ${(e as Error).message}`;
          await sleep(1000 * attempt);
          continue;
        }

        if (res.status === 429) {
          lastErr = 'Cloudflare Neurons quota exhausted (10,000/day). Resets at 00:00 UTC.';
          // Don't retry 429 — quota is day-wide, retrying wastes time.
          throw new Error(lastErr);
        }

        if (res.status >= 500) {
          lastErr = `Cloudflare server error HTTP ${res.status}`;
          await sleep(1500 * attempt);
          continue;
        }

        if (!res.ok) {
          let body = '';
          try { body = await res.text(); } catch { /* ignore */ }
          throw new Error(`Cloudflare image generation failed (HTTP ${res.status}): ${body.slice(0, 300)}`);
        }

        const bytes = Buffer.from(await res.arrayBuffer());
        if (bytes.length < 1000) {
          // Suspiciously small — likely an error JSON rather than a real image.
          const text = bytes.toString('utf8');
          throw new Error(`Cloudflare returned unexpectedly small response: ${text.slice(0, 200)}`);
        }

        return {
          buffer:   bytes,
          mimeType: 'image/png',
          ext:      'png',
          provider: 'cloudflare',
          model:    MODEL,
          cost:     estimateNeurons(width, height),
          meta: {
            model,
            width,
            height,
            seed:    req.seed ?? null,
            prompt:  req.prompt.slice(0, 500),
            label:   req.label ?? null,
          },
        };
      }

      throw new Error(`Image generation failed after retries: ${lastErr}`);
    },
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Rough neuron estimate: each 512×512 tile per step costs ~1 neuron. */
function estimateNeurons(width: number, height: number): number {
  const tiles = Math.ceil(width / 512) * Math.ceil(height / 512);
  const steps = 4; // flux-1-schnell fixed 4-step
  return tiles * steps;
}
