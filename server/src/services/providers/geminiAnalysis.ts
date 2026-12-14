/**
 * Gemini story-analysis provider.
 *
 * Uses the Gemini Developer API REST endpoint (no SDK dependency) to turn a
 * story into a structured storyboard JSON. Implements:
 *   - free-tier friendly model selection (default gemini-2.5-flash-lite)
 *   - exponential-backoff retry on 429 / 5xx
 *   - request-body downgrade retry (thinkingConfig removed) on 400
 *   - strict runtime validation of the returned storyboard
 *
 * The API key is read only from the backend environment — never exposed to
 * the frontend.
 */
import type { StoryAnalysis, AnalyzedCharacter, AnalyzedScene, AnalyzedDialogue } from '../../types';
import type { StoryAnalysisProvider } from './storyAnalysis';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

interface GeminiPart { text?: string }
interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
  error?: { message?: string; status?: string };
}

function env(key: string): string | undefined {
  return process.env[key]?.trim() || undefined;
}

function buildPrompt(input: {
  storyText: string;
  targetDurationSeconds: number;
  audioMode: string;
  artStyle: string;
}): string {
  const targetSceneCount = Math.max(3, Math.round(input.targetDurationSeconds / 12));

  return [
    'You are a professional story analyst and storyboard writer for an automated illustrated-video production system.',
    'Analyse the STORY below and return ONLY a JSON object matching this exact shape (no markdown, no commentary):',
    '{',
    '  "logline": string,',
    '  "sufficient_material": boolean,',
    '  "duration_note": string,',
    '  "characters": [ { "name": string, "role": string, "age": string, "skin_tone": string, "facial_features": string, "hair": string, "eyes": string, "body": string, "clothing": string, "distinguishing_marks": string, "personality": string, "voice_hint": string } ],',
    '  "scenes": [ { "title": string, "source_passage": string, "narration_text": string, "dialogue": [ { "speaker": string, "line": string, "emotion": string } ], "characters": [string], "location": string, "mood": string, "actions": string, "visual_description": string, "image_prompt": string, "camera_notes": string, "audio_notes": string, "suggested_duration_seconds": number } ]',
    '}',
    '',
    'RULES:',
    `1. TARGET VIDEO DURATION: ${input.targetDurationSeconds} seconds. Aim for roughly ${targetSceneCount} scenes; choose each scene duration (6-20 seconds) so the total narrated length is close to the target.`,
    '2. If the story is clearly too short to honestly fill the target duration, set sufficient_material=false, explain briefly in duration_note, and still produce the scenes the material supports. NEVER invent events, characters, or endings to stretch duration.',
    '3. Divide the story into meaningful cinematic scenes at natural narrative beats (time jumps, location changes, emotional shifts, key events). Do not split mechanically by paragraph.',
    '4. source_passage must quote the exact story text the scene covers (verbatim, may span paragraphs). Together all source_passages must cover the whole story in order without gaps.',
    '5. narration_text is clean storyteller prose for the narrator voice — condensed where needed for pacing, faithful to the meaning. Dialogue lines that appear in the story go in the dialogue array with the speaking character\'s name, NOT in narration_text.',
    `6. Dialogue output is ${input.audioMode === 'narration_dialogue' ? 'REQUIRED: extract every spoken line as a dialogue entry with speaker matching a characters[] name' : 'still expected for reference, but keep arrays minimal'}.`,
    '7. characters[] lists every character speaking or visibly present in the scene, matching characters[].name exactly.',
    '8. For EVERY character include ALL appearance fields (age, skin_tone, facial_features, hair, eyes, body, clothing, distinguishing_marks). Invent reasonable, consistent details when the story omits them, and keep them stable across scenes. voice_hint describes vocal quality (e.g. "warm elderly female, slow pace").',
    '9. visual_description describes the single illustration for the scene: composition, character placement and expressions, environment, lighting.',
    `10. image_prompt is a self-contained text-to-image prompt in a "${input.artStyle}" art style. Begin it with the style, then describe environment and every character PRESENT in that scene using their appearance fields verbatim (name + age + skin tone + hair + eyes + clothing + distinguishing marks), then the action and mood. Specify wide 16:9 cinematic composition. Consistency of these descriptors across scenes is critical.`,
    '11. camera_notes: short camera movement/composition suggestion (e.g. "slow push-in on hero at left third"). audio_notes: music/ambience/SFX suggestion matching mood.',
    '12. Output must be valid JSON. No trailing commas. Strings plain (no unescaped newlines).',
    '',
    `AUDIO MODE: ${input.audioMode}`,
    `ART STYLE: ${input.artStyle}`,
    '',
    'STORY:',
    input.storyText,
  ].join('\n');
}

function extractText(res: GeminiResponse): string {
  const text = res.candidates?.[0]?.content?.parts?.map(p => p.text ?? '').join('') ?? '';
  return text.trim();
}

function stripFences(raw: string): string {
  let s = raw.trim();
  if (s.startsWith('```')) {
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  }
  return s.trim();
}

function str(v: unknown): string { return typeof v === 'string' ? v : ''; }
function optStr(v: unknown): string | undefined { const s = str(v).trim(); return s || undefined; }
function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;
}

/** Runtime validation — trust nothing from the model. */
export function validateStoryAnalysis(parsed: unknown): StoryAnalysis {
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Analysis response was not a JSON object.');
  }
  const o = parsed as Record<string, unknown>;

  const rawChars = Array.isArray(o.characters) ? o.characters : [];
  const characters: AnalyzedCharacter[] = rawChars.map((c) => {
    const ch = (c ?? {}) as Record<string, unknown>;
    const name = str(ch.name).trim();
    if (!name) throw new Error('Analysis contained a character without a name.');
    return {
      name,
      role: str(ch.role) || 'supporting',
      age: optStr(ch.age),
      skin_tone: optStr(ch.skin_tone),
      facial_features: optStr(ch.facial_features),
      hair: optStr(ch.hair),
      eyes: optStr(ch.eyes),
      body: optStr(ch.body),
      clothing: optStr(ch.clothing),
      distinguishing_marks: optStr(ch.distinguishing_marks),
      personality: optStr(ch.personality),
      voice_hint: optStr(ch.voice_hint),
    };
  });

  const rawScenes = Array.isArray(o.scenes) ? o.scenes : [];
  if (rawScenes.length === 0) {
    throw new Error('Analysis contained no scenes.');
  }
  const scenes: AnalyzedScene[] = rawScenes.map((s, i) => {
    const sc = (s ?? {}) as Record<string, unknown>;
    const narration = str(sc.narration_text).trim();
    if (!narration) throw new Error(`Scene ${i + 1} is missing narration_text.`);
    const dialogueRaw = Array.isArray(sc.dialogue) ? sc.dialogue : [];
    const dialogue: AnalyzedDialogue[] = dialogueRaw
      .map((d) => {
        const dg = (d ?? {}) as Record<string, unknown>;
        return { speaker: str(dg.speaker).trim(), line: str(dg.line).trim(), emotion: optStr(dg.emotion) };
      })
      .filter(d => d.speaker && d.line);
    const charsRaw = Array.isArray(sc.characters) ? sc.characters : [];
    const chars = charsRaw.map(x => str(x).trim()).filter(Boolean);
    return {
      title: str(sc.title) || `Scene ${i + 1}`,
      source_passage: str(sc.source_passage),
      narration_text: narration,
      dialogue,
      characters: chars,
      location: str(sc.location),
      mood: str(sc.mood),
      actions: optStr(sc.actions),
      visual_description: str(sc.visual_description),
      image_prompt: str(sc.image_prompt),
      camera_notes: str(sc.camera_notes),
      audio_notes: str(sc.audio_notes),
      suggested_duration_seconds: num(sc.suggested_duration_seconds, 10),
    };
  });

  // Normalize scene character references against the character list.
  const known = new Set(characters.map(c => c.name.toLowerCase()));
  for (const scene of scenes) {
    scene.characters = scene.characters.filter(n => known.has(n.toLowerCase()));
    for (const d of scene.dialogue) {
      if (!known.has(d.speaker.toLowerCase())) {
        // Keep unmatched dialogue as narrator-quote narration rather than dropping it.
        scene.narration_text += ` "${d.speaker}: ${d.line}"`.replace(/\s+/g, ' ');
      }
    }
    scene.dialogue = scene.dialogue.filter(d => known.has(d.speaker.toLowerCase()));
  }

  return {
    logline: optStr(o.logline),
    sufficient_material: o.sufficient_material === true,
    duration_note: optStr(o.duration_note),
    characters,
    scenes,
  };
}

export function getGeminiStoryAnalysisProvider(): StoryAnalysisProvider {
  const apiKey = env('GEMINI_API_KEY');
  const model = env('STORY_MODEL') ?? 'gemini-2.5-flash-lite';

  return {
    name: `gemini:${model}`,
    configured: !!apiKey,
    notConfiguredReason: apiKey
      ? undefined
      : 'GEMINI_API_KEY is not set in server/.env. Get a free key at https://aistudio.google.com/apikey and restart the backend.',

    async analyzeStory(input) {
      if (!apiKey) throw new Error(this.notConfiguredReason);

      const body = {
        contents: [{ role: 'user', parts: [{ text: buildPrompt(input) }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
          maxOutputTokens: 49152,
          // Keep thinking small so the JSON body survives the output budget.
          thinkingConfig: { thinkingBudget: 512 },
        },
      };

      const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent`;

      const send = async (payload: unknown) =>
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey! },
          body: JSON.stringify(payload),
        });

      let lastError = 'unknown error';

      for (let attempt = 1; attempt <= 4; attempt++) {
        let res: Response;
        try {
          res = await send(body);
        } catch (e) {
          lastError = `network error: ${(e as Error).message}`;
          await sleep(800 * 2 ** (attempt - 1));
          continue;
        }

        if (res.status === 429 || res.status >= 500) {
          lastError = `HTTP ${res.status}`;
          await sleep(1000 * 2 ** (attempt - 1));
          continue;
        }

        const json = (await res.json().catch(() => null)) as GeminiResponse | null;

        if (!res.ok) {
          const msg = json?.error?.message ?? `HTTP ${res.status}`;
          // Some model versions reject thinkingConfig — retry once without it.
          if (res.status === 400 && /thinkingConfig|thinking budget/i.test(msg)) {
            const stripped = JSON.parse(JSON.stringify(body)) as typeof body;
            delete (stripped.generationConfig as Record<string, unknown>).thinkingConfig;
            try {
              const retry = await send(stripped);
              if (retry.ok) {
                const rj = (await retry.json()) as GeminiResponse;
                return validateStoryAnalysis(JSON.parse(stripFences(extractText(rj))));
              }
            } catch { /* fall through to error below */ }
          }
          throw new Error(`Gemini API error: ${msg}`);
        }

        const text = extractText(json ?? {});
        if (!text) {
          lastError = 'empty response from Gemini';
          await sleep(800 * 2 ** (attempt - 1));
          continue;
        }

        try {
          return validateStoryAnalysis(JSON.parse(stripFences(text)));
        } catch (e) {
          // Truncated JSON is the classic free-tier failure — retry once with a larger budget.
          lastError = `invalid analysis JSON: ${(e as Error).message}`;
          await sleep(500 * attempt);
        }
      }

      throw new Error(`Story analysis failed after retries (${lastError}).`);
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}
