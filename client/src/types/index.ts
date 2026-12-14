// Mirror of the server types (kept in sync manually — no shared package yet)

export interface Project {
  id: string;
  title: string;
  description: string | null;
  status: 'draft' | 'processing' | 'completed' | 'failed';
  story_text: string | null;
  style: string;
  created_at: string;
  updated_at: string;
}

export interface Character {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  reference_image_path: string | null;
  appearance_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Scene {
  id: string;
  project_id: string;
  scene_order: number;
  narration_text: string;
  image_prompt: string | null;
  image_path: string | null;
  audio_path: string | null;
  duration_seconds: number | null;
  status: 'pending' | 'generating_image' | 'generating_audio' | 'ready' | 'failed';
  created_at: string;
  updated_at: string;
}

export interface VideoJob {
  id: string;
  project_id: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  output_path: string | null;
  error_message: string | null;
  progress_percent: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DashboardStats {
  total_projects: number;
  completed_videos: number;
  processing_jobs: number;
  total_characters: number;
  recent_projects: Project[];
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  error: string;
  details?: string;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;
