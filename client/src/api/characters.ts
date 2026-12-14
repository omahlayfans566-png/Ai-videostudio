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
    form.append('project_id', payload.project_id);
    form.append('name', payload.name);
    if (payload.description) form.append('description', payload.description);
    if (payload.appearance_notes) form.append('appearance_notes', payload.appearance_notes);
    form.append('reference_image', payload.referenceImage);
    const res = await apiClient.post<ApiSuccess<Character>>('/characters', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  }
  const res = await apiClient.post<ApiSuccess<Character>>('/characters', {
    project_id: payload.project_id,
    name: payload.name,
    description: payload.description,
    appearance_notes: payload.appearance_notes,
  });
  return res.data.data;
}

export interface UpdateCharacterPayload {
  name?: string;
  description?: string;
  appearance_notes?: string;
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
  visual_description?: string;
  referenceImage?: File;
}

export async function updateCharacter(id: string, payload: UpdateCharacterPayload): Promise<Character> {
  if (payload.referenceImage) {
    const form = new FormData();
    const { referenceImage, ...rest } = payload;
    Object.entries(rest).forEach(([k, v]) => { if (v !== undefined) form.append(k, v as string); });
    form.append('reference_image', referenceImage);
    const res = await apiClient.patch<ApiSuccess<Character>>(`/characters/${id}`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  }
  const { referenceImage: _drop, ...body } = payload;
  const res = await apiClient.patch<ApiSuccess<Character>>(`/characters/${id}`, body);
  return res.data.data;
}

export async function deleteCharacter(id: string): Promise<void> {
  await apiClient.delete(`/characters/${id}`);
}

/** Generate an AI reference image for a character. */
export async function generateReferenceImage(
  characterId: string,
  forceReplace = false,
): Promise<{ character: Character; consistency_note: string }> {
  const res = await apiClient.post<ApiSuccess<Character> & { consistency_note: string }>(
    `/characters/${characterId}/generate-image`,
    { force_replace: forceReplace },
  );
  return {
    character: res.data.data,
    consistency_note: res.data.consistency_note ?? '',
  };
}

/** Mark current reference image as approved. */
export async function approveReferenceImage(characterId: string): Promise<Character> {
  const res = await apiClient.post<ApiSuccess<Character>>(
    `/characters/${characterId}/approve-image`,
  );
  return res.data.data;
}

/** Remove approval so the image can be replaced. */
export async function revokeImageApproval(characterId: string): Promise<Character> {
  const res = await apiClient.post<ApiSuccess<Character>>(
    `/characters/${characterId}/revoke-approval`,
  );
  return res.data.data;
}

export interface ImageProviderStatus {
  name: string;
  configured: boolean;
  notConfiguredReason: string | null;
  consistencyNote: string;
  freeQuotaNote: string;
}

export async function fetchImageProviderStatus(): Promise<ImageProviderStatus> {
  const res = await apiClient.get<ApiSuccess<ImageProviderStatus>>(
    '/characters/image-provider/status',
  );
  return res.data.data;
}
