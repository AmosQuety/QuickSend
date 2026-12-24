import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "./client";
import { useSettings } from "../settingsContext";
import type {
  Application,
  ApplicationWithKey,
  Channel,
  HealthStatus,
  Notification,
  NotificationDetail,
  Page,
  Stats,
  Subscriber,
  Template,
  TriggerResponse
} from "./types";

const toQuery = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== "") search.set(k, String(v));
  });
  const text = search.toString();
  return text ? `?${text}` : "";
};

export const useHealth = () => {
  const { settings } = useSettings();
  return useQuery<HealthStatus>({
    queryKey: ["health", settings.apiUrl],
    queryFn: () => apiRequest("/health"),
    refetchInterval: 30_000,
    retry: false
  });
};

export const useApplications = () => {
  const { settings } = useSettings();
  return useQuery<Application[]>({
    queryKey: ["applications", settings.apiUrl, settings.adminKey],
    queryFn: () => apiRequest("/applications"),
    enabled: Boolean(settings.adminKey)
  });
};

export const useStats = (days: number, applicationId?: string) => {
  const { settings } = useSettings();
  return useQuery<Stats>({
    queryKey: ["stats", days, applicationId, settings.adminKey],
    queryFn: () => apiRequest(`/admin/stats${toQuery({ days, application_id: applicationId })}`),
    enabled: Boolean(settings.adminKey),
    refetchInterval: 30_000
  });
};

export type NotificationFilters = { status?: string; channel?: string; event_name?: string; recipient_id?: string };

export const useAllNotifications = (filters: NotificationFilters & { application_id?: string }, limit: number, offset: number) => {
  const { settings } = useSettings();
  return useQuery<Page<Notification>>({
    queryKey: ["admin-notifications", filters, limit, offset, settings.adminKey],
    queryFn: () => apiRequest(`/admin/notifications${toQuery({ ...filters, limit, offset })}`),
    enabled: Boolean(settings.adminKey),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000
  });
};

export const useNotification = (id: string | null, applicationId: string | null) => {
  const { settings } = useSettings();
  return useQuery<NotificationDetail>({
    queryKey: ["notification", id, applicationId],
    queryFn: () => apiRequest(`/notifications/${id}`, { tenant: applicationId ?? true }),
    enabled: Boolean(id && applicationId && settings.adminKey)
  });
};

export const useTemplates = () => {
  const { settings } = useSettings();
  return useQuery<Template[]>({
    queryKey: ["templates", settings.applicationId],
    queryFn: () => apiRequest("/templates", { tenant: true }),
    enabled: Boolean(settings.adminKey && settings.applicationId)
  });
};

export const useSubscribers = (limit: number, offset: number) => {
  const { settings } = useSettings();
  return useQuery<Page<Subscriber>>({
    queryKey: ["subscribers", settings.applicationId, limit, offset],
    queryFn: () => apiRequest(`/subscribers${toQuery({ limit, offset })}`, { tenant: true }),
    enabled: Boolean(settings.adminKey && settings.applicationId),
    placeholderData: keepPreviousData
  });
};

// --- mutations -------------------------------------------------------------

export const useCreateApplication = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; type: Application["type"]; rate_limit: number }) =>
      apiRequest<ApplicationWithKey>("/applications", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["applications"] })
  });
};

export const useUpdateApplication = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string } & Partial<Pick<Application, "name" | "rate_limit" | "is_active">>) =>
      apiRequest<Application>(`/applications/${id}`, { method: "PATCH", body: patch }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["applications"] })
  });
};

export const useRotateKey = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest<ApplicationWithKey>(`/applications/${id}/rotate-key`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["applications"] })
  });
};

export const useDeleteApplication = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/applications/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["applications"] })
  });
};

export type TemplateInput = {
  event_name: string;
  channel: Channel;
  language: string;
  subject: string | null;
  template_content: string;
};

export const useSaveTemplate = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: TemplateInput }) =>
      id
        ? apiRequest<Template>(`/templates/${id}`, {
            method: "PUT",
            tenant: true,
            body: { subject: input.subject, template_content: input.template_content }
          })
        : apiRequest<Template>("/templates", { method: "POST", tenant: true, body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["templates"] })
  });
};

export const useActivateTemplate = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest<Template>(`/templates/${id}/activate`, { method: "POST", tenant: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["templates"] })
  });
};

export const useDeleteTemplate = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/templates/${id}`, { method: "DELETE", tenant: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["templates"] })
  });
};

export const previewTemplate = (input: { channel: Channel; subject: string | null; template_content: string; data: Record<string, unknown> }) =>
  apiRequest<{ subject?: string; body: string; isHtml: boolean }>("/templates/preview", { method: "POST", tenant: true, body: input });

export const useTrigger = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest<TriggerResponse>("/notifications/trigger", { method: "POST", tenant: true, body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
    }
  });
};

export const useRetryNotification = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, applicationId }: { id: string; applicationId: string }) =>
      apiRequest(`/notifications/${id}/retry`, { method: "POST", tenant: applicationId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
      qc.invalidateQueries({ queryKey: ["notification"] });
    }
  });
};
