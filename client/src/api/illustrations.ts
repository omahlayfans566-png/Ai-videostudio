import apiClient from './client';
import type { Scene, ApiSuccess, GenerationJob } from '../types';

export interface IllustrationStatus {
  scenes: (Scene & { _prompt_preview?: string })[];
  summary: {
    total:    number;
    pending:  number;
    ready:    number;
    failed:   number;
    approved: number;
    generating: number;
  };
  job: GenerationJob | null;
}

export interface BatchGenerationResult {
  generated:        number;
  skipped:          number;
  errors:           Array<{ scene_id: string; error: string }>;
  job:              GenerationJob | null;
  consistency_note: string;
}

export interface ImageProviderStatus {
  name:                string;
  configured:          boolean;
  notConfiguredReason: string | null;
  consistencyNote:     string;
  freeQuotaNote:       string;
}

export async function fetchIllustrationStatus(projectId: string): Promise<IllustrationStatus> {
  const res = await apiClient.get<ApiSuccess<IllustrationStatus>>(
    `/illustrations/projects/${projectId}/status`,
  );
  return res.data.data;
}

export async function generateAllIllustrations(
  projectId: string,
  options: { forceRegenerate?: boolean; sceneIds?: string[] } = {},
): Promise<BatchGenerationResult> {
  const res = await apiClient.post<ApiSuccess<BatchGenerationResult>>(
    `/illustrations/projects/${projectId}/generate`,
    {
      force_regenerate: options.forceRegenerate ?? false,
      scene_ids:        options.sceneIds,
    },
  );
  return res.data.data;
}

export async function generateSingleSceneImage(
  sceneId: string,
  forceRegenerate = false,
): Promise<{ scene: Scene; prompt: string; skipped: boolean; reason?: string; consistency_note: string }> {
  const res = await apiClient.post<ApiSuccess<Scene> & { prompt: string; skipped: boolean; reason?: string; consistency_note: string }>(
    `/illustrations/scenes/${sceneId}/generate`,
    { force_regenerate: forceRegenerate },
  );
  return {
    scene:            res.data.data,
    prompt:           res.data.prompt,
    skipped:          res.data.skipped,
    reason:           res.data.reason,
    consistency_note: res.data.consistency_note,
  };
}

export async function approveSceneImage(sceneId: string): Promise<Scene> {
  const res = await apiClient.post<ApiSuccess<Scene>>(`/illustrations/scenes/${sceneId}/approve`);
  return res.data.data;
}

export async function rejectSceneImage(sceneId: string): Promise<Scene> {
  const res = await apiClient.post<ApiSuccess<Scene>>(`/illustrations/scenes/${sceneId}/reject`);
  return res.data.data;
}

export async function fetchPromptPreview(sceneId: string): Promise<{ prompt: string; length: number }> {
  const res = await apiClient.get<ApiSuccess<{ prompt: string; length: number }>>(
    `/illustrations/scenes/${sceneId}/prompt-preview`,
  );
  return res.data.data;
}

export async function fetchIllustrationProvider(): Promise<ImageProviderStatus> {
  const res = await apiClient.get<ApiSuccess<ImageProviderStatus>>('/illustrations/provider');
  return res.data.data;
}
