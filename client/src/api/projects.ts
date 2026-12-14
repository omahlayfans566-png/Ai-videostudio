import apiClient from './client';
import type { Project, ApiSuccess } from '../types';

export async function fetchProjects(): Promise<Project[]> {
  const res = await apiClient.get<ApiSuccess<Project[]>>('/projects');
  return res.data.data;
}

export async function fetchProject(id: string): Promise<Project> {
  const res = await apiClient.get<ApiSuccess<Project>>(`/projects/${id}`);
  return res.data.data;
}

export async function createProject(payload: {
  title: string;
  description?: string;
  story_text?: string;
  style?: string;
}): Promise<Project> {
  const res = await apiClient.post<ApiSuccess<Project>>('/projects', payload);
  return res.data.data;
}

export async function updateProject(
  id: string,
  payload: Partial<{ title: string; description: string; story_text: string; style: string; status: string }>,
): Promise<Project> {
  const res = await apiClient.patch<ApiSuccess<Project>>(`/projects/${id}`, payload);
  return res.data.data;
}

export async function deleteProject(id: string): Promise<void> {
  await apiClient.delete(`/projects/${id}`);
}
