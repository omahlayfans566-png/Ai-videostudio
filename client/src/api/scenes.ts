import apiClient from './client';
import type { Scene, ApiSuccess } from '../types';

export async function fetchScenes(projectId: string): Promise<Scene[]> {
  const res = await apiClient.get<ApiSuccess<Scene[]>>('/scenes', {
    params: { project_id: projectId },
  });
  return res.data.data;
}

export async function createScene(payload: {
  project_id: string;
  scene_order: number;
  narration_text: string;
  image_prompt?: string;
}): Promise<Scene> {
  const res = await apiClient.post<ApiSuccess<Scene>>('/scenes', payload);
  return res.data.data;
}

export async function bulkCreateScenes(
  projectId: string,
  scenes: Array<{ scene_order: number; narration_text: string; image_prompt?: string }>,
): Promise<Scene[]> {
  const res = await apiClient.post<ApiSuccess<Scene[]>>('/scenes/bulk', {
    project_id: projectId,
    scenes,
  });
  return res.data.data;
}

export async function updateScene(
  id: string,
  payload: Partial<Pick<Scene, 'scene_order' | 'narration_text' | 'image_prompt' | 'status'>>,
): Promise<Scene> {
  const res = await apiClient.patch<ApiSuccess<Scene>>(`/scenes/${id}`, payload);
  return res.data.data;
}

export async function reorderScenes(
  projectId: string,
  order: Array<{ id: string; scene_order: number }>,
): Promise<Scene[]> {
  const res = await apiClient.patch<ApiSuccess<Scene[]>>('/scenes/reorder', {
    project_id: projectId,
    order,
  });
  return res.data.data;
}

export async function deleteScene(id: string): Promise<void> {
  await apiClient.delete(`/scenes/${id}`);
}
