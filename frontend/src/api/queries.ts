import { useQuery } from '@tanstack/react-query';
import { apiRequest } from './client';
import type { Application, Notification, Template, HealthStatus } from './types';

export const useApplications = () => {
  return useQuery<Application[]>({
    queryKey: ['applications'],
    queryFn: () => apiRequest('/applications'),
  });
};

export const useNotifications = () => {
  return useQuery<Notification[]>({
    queryKey: ['notifications'],
    queryFn: () => apiRequest('/notifications'),
  });
};

export const useTemplates = () => {
  return useQuery<Template[]>({
    queryKey: ['templates'],
    queryFn: () => apiRequest('/templates'),
  });
};

export const useHealth = () => {
  return useQuery<HealthStatus>({
    queryKey: ['health'],
    queryFn: () => apiRequest('/health'),
  });
};
