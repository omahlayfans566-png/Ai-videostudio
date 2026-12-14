import apiClient from './client';
import type { Character, ApiSuccess } from '../types';

export async function fetchCharacters(projectId: string): Promise<Character[]> {
  const res = await apiClient.get<ApiSuccess<Character[]>>('/characters', {
    params: { project_id: projectId },
  });
  return res.data.data;
}

export async function fetchCharacter(id: string): Promise<Character> {
  const res = await apiClient.get<ApiSuccess<Character>>(`/characters/${id}`);
  return res.data.data;
}

/**
 * Create a character, optionally with a reference image.
 * When referenceImage is provided the request is sent as multipart/form-data.
 */
export async function createCharacter(payload: {
  project_id: string;
  name: string;
  description?: string;
  appearance_notes?: string;
  referenceImage?: File;
}): Promise<Character> {
  if (payload.referenceImage) {
    const form = new FormData();
    form.append('project_id',       payload.project_id);
    form.append('name',             payload.name);
    if (payload.description)      form.append('description',      payload.description);
    if (payload.appearance_notes) form.append('appearance_notes', payload.appearance_notes);
    form.append('reference_image', payload.referenceImage);

    const res = await apiClient.post<ApiSuccess<Character>>('/characters', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  }

  const res = await apiClient.post<ApiSuccess<Character>>('/characters', {
    project_id:       payload.project_id,
    name:             payload.name,
    description:      payload.description,
    appearance_notes: payload.appearance_notes,
  });
  return res.data.data;
}

export async function updateCharacter(
  id: string,
  payload: {
    name?: string;
    description?: string;
    appearance_notes?: string;
    referenceImage?: File;
  },
): Promise<Character> {
  if (payload.referenceImage) {
    const form = new FormData();
    if (payload.name)             form.append('name',             payload.name);
    if (payload.description)      form.append('description',      payload.description);
    if (payload.appearance_notes) form.append('appearance_notes', payload.appearance_notes);
    form.append('reference_image', payload.referenceImage);

    const res = await apiClient.patch<ApiSuccess<Character>>(`/characters/${id}`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  }

  const res = await apiClient.patch<ApiSuccess<Character>>(`/characters/${id}`, payload);
  return res.data.data;
}

export async function deleteCharacter(id: string): Promise<void> {
  await apiClient.delete(`/characters/${id}`);
}
