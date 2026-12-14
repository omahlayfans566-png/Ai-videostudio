import apiClient from './client';
import type {
  ApiSuccess, StoryAnalysis, Character, Scene,
  Project, GenerationJob, ProvidersInfo, AudioMode,
} from '../types';

export interface AnalyzeResponse {
  analysis: StoryAnalysis;
  characters: Character[];
  scenes: Scene[];
  project: Project;
  note?: string;
}

export interface StoredAnalysisResponse {
  analysis: StoryAnalysis;
  characters: Character[];
  scenes: Scene[];
  job: GenerationJob | null;
}

export async function fetchProviders(): Promise<ProvidersInfo> {
  const res = await apiClient.get<ApiSuccess<ProvidersInfo>>('/analysis/providers');
  return res.data.data;
}

export async function analyzeStory(
  projectId: string,
  settings: { target_duration_seconds?: number; audio_mode?: AudioMode },
): Promise<AnalyzeResponse> {
  const res = await apiClient.post<ApiSuccess<AnalyzeResponse>>(
    `/analysis/projects/${projectId}/analyze`,
    settings,
  );
  return res.data.data;
}

export async function fetchStoredAnalysis(projectId: string): Promise<StoredAnalysisResponse> {
  const res = await apiClient.get<ApiSuccess<StoredAnalysisResponse>>(
    `/analysis/projects/${projectId}/analysis`,
  );
  return res.data.data;
}
