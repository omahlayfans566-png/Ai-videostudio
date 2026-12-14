import apiClient from './client';
import type { VideoJob, ApiSuccess } from '../types';

export async function fetchVideoJobs(projectId: string): Promise<VideoJob[]> {
  const res = await apiClient.get<ApiSuccess<VideoJob[]>>('/video-jobs', {
    params: { project_id: projectId },
  });
  return res.data.data;
}

export async function createVideoJob(projectId: string): Promise<VideoJob> {
  const res = await apiClient.post<ApiSuccess<VideoJob>>('/video-jobs', {
    project_id: projectId,
  });
  return res.data.data;
}
