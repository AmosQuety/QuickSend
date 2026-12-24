import { loadSettings } from "./settings";

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

type RequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  /** Act for an application (adds x-application-id): true for the selected one, or an application id. */
  tenant?: boolean | string;
};

export async function apiRequest<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const settings = loadSettings();
  const { body, tenant, headers, ...rest } = options;

  const finalHeaders: Record<string, string> = { ...(headers as Record<string, string>) };
  if (body !== undefined) finalHeaders["Content-Type"] = "application/json";
  if (settings.adminKey) finalHeaders.Authorization = `Bearer ${settings.adminKey}`;
  if (tenant) {
    const applicationId = typeof tenant === "string" ? tenant : settings.applicationId;
    if (!applicationId) throw new ApiError(0, "Pick an application first");
    finalHeaders["x-application-id"] = applicationId;
  }

  let response: Response;
  try {
    response = await fetch(`${settings.apiUrl.replace(/\/$/, "")}/api/v1${endpoint}`, {
      ...rest,
      headers: finalHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new ApiError(0, `Can't reach the QuickSend API at ${settings.apiUrl}`);
  }

  if (response.status === 204) return undefined as T;

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(response.status, payload.error ?? `Request failed (${response.status})`, payload.details);
  }
  return payload as T;
}
