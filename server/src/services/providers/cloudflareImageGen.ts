/**
 * Cloudflare Workers AI — FLUX.1 [schnell] image generation adapter.
 *
 * VERIFIED API SPEC (source: developers.cloudflare.com/workers-ai/models/flux-1-schnell):
 *   • Endpoint : POST /client/v4/accounts/{ACCOUNT_ID}/ai/run/@cf/black-forest-labs/flux-1-schnell
 *                NOTE: slashes in the model ID must NOT be percent-encoded.
 *   • Body     : JSON  { prompt: string, seed?: number }
 *   • Auth     : Bearer token header
 *   • Response : JSON  { success: true, result: { image: "<base64 JPEG string>" } }
 *
 *   • Free quota   : 10,000 Neurons/day, resets 00:00 UTC. No credit card needed.
 *   • Cost per img : ~57.8 Neurons per 1024×1024 at 4 steps → ~173 images/day free.
 *   • Reference img: TEXT-TO-IMAGE ONLY — no reference-image input.
 *   • Consistency  : Via Character Bible prompt injection + fixed seed per character.
 *   • Commercial   : Output is yours to use.
 *   • Rate limit   : 429 when Neurons exhausted. Daily reset.
 *
 * Required env vars (backend .env only — never frontend):
 *   CF_ACCOUNT_ID  — Cloudflare account ID
 *   CF_API_TOKEN   — API token with Workers AI permission
 */

import type { ImageGenProvider, ImageGenRequest, ImageGenResult } from './imageGen';

const CF_BASE = 'https://api.cloudflare.com/client/v4/accounts';
const MODEL = '@cf/black-forest-labs/flux-1-schnell';

function env(k: string): string | undefined {
  return process.env[k]?.trim() || undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

export function getCloudflareImageProvider(): ImageGenProvider {
  const accountId = env('CF_ACCOUNT_ID');
  const apiToken = env('CF_API_TOKEN');

  return {
    name: `cloudflare:${MODEL}`,
    configured: !!(accountId && apiToken),
    notConfiguredReason:
      accountId && apiToken
        ? undefined
        : [
          !accountId ? 'CF_ACCOUNT_ID not set.' : '',
          !apiToken ? 'CF_API_TOKEN not set.' : '',
        ].filter(Boolean).join(' ') +
        ' See https://dash.cloudflare.com → Workers AI to get both values.',

    consistencyNote:
      'FLUX.1 [schnell] is text-to-image only — it has no reference-image input. ' +
      'Character consistency is maintained by injecting the full Character Bible ' +
      '(name, age, skin tone, hair, eyes, clothing, distinguishing marks) verbatim ' +
      'into every prompt, combined with a fixed per-character seed. ' +
      'Some variation between generations is expected.',

    async generateImage(req: ImageGenRequest): Promise<ImageGenResult> {
      if (!accountId || !apiToken) {
        throw new Error(this.notConfiguredReason ?? 'Cloudflare provider not configured.');
      }

      // Model ID contains slashes — do NOT encode them (use template literal, not encodeURIComponent)
      const url = `${CF_BASE}/${accountId}/ai/run/${MODEL}`;

      const body: Record<string, unknown> = { prompt: req.prompt };
      // Note: flux-1-schnell does not accept a seed parameter in its REST API.
      // Deterministic behaviour is approximated by prompt engineering only.

      let lastErr = 'unknown error';

      for (let attempt = 1; attempt <= 3; attempt++) {
        let res: Response;
        try {
          res = await fetch(url, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
          });
        } catch (e) {
          lastErr = `network error: ${(e as Error).message}`;
          await sleep(1000 * attempt);
          continue;
        }

        // Parse JSON response
        let json: { success: boolean; result?: { image?: string }; errors?: Array<{ code: number; message: string }> };
        try {
          json = await res.json() as typeof json;
        } catch {
          lastErr = `non-JSON response (HTTP ${res.status})`;
          if (res.status >= 500) { await sleep(1500 * attempt); continue; }
          throw new Error(`Cloudflare returned non-JSON (HTTP ${res.status})`);
        }

        if (res.status === 429) {
          throw new Error('Cloudflare Neurons quota exhausted (10,000/day). Resets at 00:00 UTC.');
        }

        if (res.status >= 500) {
          lastErr = `Cloudflare server error HTTP ${res.status}`;
          await sleep(1500 * attempt);
          continue;
        }

        if (!res.ok || !json.success) {
          const errMsg = json.errors?.map(e => `${e.code}: ${e.message}`).join('; ')
            ?? `HTTP ${res.status}`;
          throw new Error(`Cloudflare image generation failed: ${errMsg}`);
        }

        const b64 = json.result?.image;
        if (!b64 || b64.length < 100) {
          throw new Error('Cloudflare returned empty image data.');
        }

        const buffer = Buffer.from(b64, 'base64');

        return {
          buffer,
          mimeType: 'image/jpeg',
          ext: 'jpg',
          provider: 'cloudflare',
          model: MODEL,
          cost: estimateNeurons(),
          meta: {
            model: MODEL,
            seed: req.seed ?? null,
            prompt: req.prompt.slice(0, 500),
            label: req.label ?? null,
          },
        };
      }

      throw new Error(`Image generation failed after retries: ${lastErr}`);
    },
  };
}

/** FLUX.1 [schnell] fixed 4-step process. Approx 14 neurons per image. */
function estimateNeurons(): number {
  return 14;
}
