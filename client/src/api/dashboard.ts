import apiClient from './client';
import type { DashboardStats, ApiSuccess } from '../types';

export async function fetchDashboardStats(): Promise<DashboardStats> {
  const response = await apiClient.get<ApiSuccess<DashboardStats>>('/dashboard');
  return response.data.data;
}
