/**
 * Story analysis provider contract.
 *
 * Any provider that can turn raw story text + production settings into a
 * validated StoryAnalysis JSON implements this interface. The pipeline and
 * routes only ever depend on this interface — never on a concrete provider.
 */
import type { StoryAnalysis, AudioMode } from '../../types';

export interface AnalyzeStoryInput {
  storyText: string;
  targetDurationSeconds: number;
  audioMode: AudioMode;
  artStyle: string;
}

export interface StoryAnalysisProvider {
  /** Stable identifier used in settings/logs. */
  readonly name: string;
  /** True when the provider is usable in this process (keys present etc.). */
  readonly configured: boolean;
  /** Human explanation shown in the UI when not configured. */
  readonly notConfiguredReason?: string;
  analyzeStory(input: AnalyzeStoryInput): Promise<StoryAnalysis>;
}

import { getGeminiStoryAnalysisProvider } from './geminiAnalysis';

let cached: StoryAnalysisProvider | null = null;

/** Returns the active provider, or null with a reason surfaced via /api/providers. */
export function getStoryAnalysisProvider(): StoryAnalysisProvider {
  if (!cached) {
    cached = getGeminiStoryAnalysisProvider();
  }
  return cached;
}
