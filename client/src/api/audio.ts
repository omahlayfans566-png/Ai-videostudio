import apiClient from './client';
import type { ApiSuccess, AudioSegment, TTSVoice, GenerationJob } from '../types';

export interface AudioProviderStatus {
  name:                string;
  configured:          boolean;
  notConfiguredReason: string | null;
  commercialUseNote:   string;
  voice_count:         number;
  sample_voices:       TTSVoice[];
}

export interface AudioProjectStatus {
  project:  { id: string; audio_mode: string; production_status: string };
  summary:  { total: number; pending: number; ready: number; failed: number; approved: number };
  segments: AudioSegment[];
  by_scene: Record<string, AudioSegment[]>;
  job:      GenerationJob | null;
}

export interface AudioBatchResult {
  generated:          number;
  skipped:            number;
  errors:             Array<{ segment_id: string; error: string }>;
  job:                GenerationJob | null;
  commercial_use_note: string;
}

export async function fetchAudioProvider(): Promise<AudioProviderStatus> {
  const res = await apiClient.get<ApiSuccess<AudioProviderStatus>>('/audio/provider');
  return res.data.data;
}

export async function fetchVoices(language?: string): Promise<TTSVoice[]> {
  const res = await apiClient.get<ApiSuccess<TTSVoice[]>>('/audio/voices', {
    params: language ? { language } : undefined,
  });
  return res.data.data;
}

export async function fetchAudioStatus(projectId: string): Promise<AudioProjectStatus> {
  const res = await apiClient.get<ApiSuccess<AudioProjectStatus>>(
    `/audio/projects/${projectId}/status`,
  );
  return res.data.data;
}

export async function prepareAudioSegments(
  projectId: string,
): Promise<{ segments: AudioSegment[]; count: number }> {
  const res = await apiClient.post<ApiSuccess<{ segments: AudioSegment[]; count: number }>>(
    `/audio/projects/${projectId}/prepare`,
  );
  return res.data.data;
}

export async function generateAllAudio(
  projectId: string,
  options: { forceRegenerate?: boolean; segmentIds?: string[] } = {},
): Promise<AudioBatchResult> {
  const res = await apiClient.post<ApiSuccess<AudioBatchResult>>(
    `/audio/projects/${projectId}/generate`,
    {
      force_regenerate: options.forceRegenerate ?? false,
      segment_ids:      options.segmentIds,
    },
  );
  return res.data.data;
}

export async function generateSingleSegment(
  segmentId: string,
  forceRegenerate = false,
): Promise<AudioSegment> {
  const res = await apiClient.post<ApiSuccess<AudioSegment>>(
    `/audio/segments/${segmentId}/generate`,
    { force_regenerate: forceRegenerate },
  );
  return res.data.data;
}

export async function approveSegment(segmentId: string): Promise<AudioSegment> {
  const res = await apiClient.post<ApiSuccess<AudioSegment>>(
    `/audio/segments/${segmentId}/approve`,
  );
  return res.data.data;
}

export async function rejectSegment(segmentId: string): Promise<AudioSegment> {
  const res = await apiClient.post<ApiSuccess<AudioSegment>>(
    `/audio/segments/${segmentId}/reject`,
  );
  return res.data.data;
}

export async function assignCharacterVoice(
  characterId: string,
  voiceId: string,
): Promise<void> {
  await apiClient.patch(`/audio/characters/${characterId}/voice`, { voice_id: voiceId });
}
