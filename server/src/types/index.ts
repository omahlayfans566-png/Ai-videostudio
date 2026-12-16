// ─── Project ───────────────────────────────────────────────────────────────

export type AudioMode = 'narration_only' | 'narration_dialogue';

export interface Project {
  id: string;
  title: string;
  description: string | null;
  status: 'draft' | 'processing' | 'completed' | 'failed';
  story_text: string | null;
  style: string;
  created_at: string;
  updated_at: string;
  // M3 fields
  target_duration_seconds: number | null;
  audio_mode: AudioMode;
  production_status: string;
  analysis_json: string | null;
}

export type CreateProjectInput = Pick<Project, 'title' | 'description' | 'story_text' | 'style'>;
export type UpdateProjectInput = Partial<
  CreateProjectInput & {
    status: Project['status'];
    target_duration_seconds: number;
    audio_mode: AudioMode;
  }
>;

// ─── Character (Character Bible) ────────────────────────────────────────────

export interface Character {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  reference_image_path: string | null;
  appearance_notes: string | null;
  created_at: string;
  updated_at: string;
  // Character Bible fields (M3/M4)
  age: string | null;
  skin_tone: string | null;
  facial_features: string | null;
  hair: string | null;
  eyes: string | null;
  body: string | null;
  clothing: string | null;
  distinguishing_marks: string | null;
  personality: string | null;
  voice_hint: string | null;
  visual_description: string | null;
  source: 'ai' | 'user';
  // M4 reference image generation tracking
  reference_image_status: 'none' | 'generating' | 'ready' | 'failed';
  reference_image_provider: string | null;
  reference_image_gen_meta: string | null;
  reference_image_approved: number; // 0 = not approved, 1 = approved
  // M6 voice identity
  voice_id: string | null;
  voice_provider: string | null;
}

export type CreateCharacterInput = Pick<
  Character,
  'project_id' | 'name' | 'description' | 'appearance_notes'
>;

// ─── Scene ──────────────────────────────────────────────────────────────────

export interface SceneDialogue {
  speaker: string;
  line: string;
  emotion?: string;
}

export type SceneApprovalStatus = 'pending' | 'approved' | 'rejected';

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
  // Storyboard fields (M3)
  title: string | null;
  source_passage: string | null;
  dialogue_json: string | null;
  characters_json: string | null;
  location: string | null;
  mood: string | null;
  visual_description: string | null;
  camera_notes: string | null;
  audio_notes: string | null;
  image_status: string;
  audio_status: string;
  approval_status: string;
}

export type CreateSceneInput = Pick<
  Scene,
  'project_id' | 'scene_order' | 'narration_text' | 'image_prompt'
>;

// ─── Story Analysis contract ────────────────────────────────────────────────

/** Raw structured output expected from the story-analysis provider. */
export interface AnalyzedCharacter {
  name: string;
  role: string;
  age?: string;
  skin_tone?: string;
  facial_features?: string;
  hair?: string;
  eyes?: string;
  body?: string;
  clothing?: string;
  distinguishing_marks?: string;
  personality?: string;
  voice_hint?: string;
}

export interface AnalyzedDialogue {
  speaker: string;
  line: string;
  emotion?: string;
}

export interface AnalyzedScene {
  title: string;
  source_passage: string;
  narration_text: string;
  dialogue: AnalyzedDialogue[];
  characters: string[];
  location: string;
  mood: string;
  actions?: string;
  visual_description: string;
  image_prompt: string;
  camera_notes: string;
  audio_notes: string;
  suggested_duration_seconds: number;
}

export interface StoryAnalysis {
  logline?: string;
  sufficient_material: boolean;
  duration_note?: string;
  characters: AnalyzedCharacter[];
  scenes: AnalyzedScene[];
}

// ─── Audio Segment (M6) ──────────────────────────────────────────────────────

export type AudioSegmentType = 'narration' | 'dialogue';
export type AudioSegmentStatus = 'pending' | 'generating' | 'ready' | 'failed';

export interface AudioSegment {
  id: string;
  project_id: string;
  scene_id: string;
  character_id: string | null;
  segment_order: number;
  segment_type: AudioSegmentType;
  text: string;
  voice_id: string | null;
  provider: string | null;
  model: string | null;
  emotion: string | null;
  speaking_rate: number | null;
  audio_path: string | null;
  duration_seconds: number | null;
  status: AudioSegmentStatus;
  approval_status: 'pending' | 'approved' | 'rejected';
  error_message: string | null;
  gen_meta: string | null;
  created_at: string;
  updated_at: string;
}

// ─── Generation Jobs ────────────────────────────────────────────────────────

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

export type GenerationJobStage =
  | 'analyze' | 'characters' | 'illustrations' | 'audio' | 'assembly';

export interface GenerationJob {
  id: string;
  project_id: string;
  stage: GenerationJobStage;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progress_percent: number;
  attempts: number;
  error_message: string | null;
  payload_json: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

// ─── API Response Shapes ─────────────────────────────────────────────────────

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

// ─── Dashboard Stats ─────────────────────────────────────────────────────────

export interface DashboardStats {
  total_projects: number;
  completed_videos: number;
  processing_jobs: number;
  total_characters: number;
  recent_projects: Project[];
}
