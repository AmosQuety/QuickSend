/** Dashboard connection settings, kept in the browser's local storage. */
export type Settings = {
  apiUrl: string;
  adminKey: string;
  applicationId: string;
};

const KEY = "quicksend.settings";
const DEFAULT_API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:4000";

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    return {
      apiUrl: saved.apiUrl || DEFAULT_API_URL,
      adminKey: saved.adminKey ?? "",
      applicationId: saved.applicationId ?? ""
    };
  } catch {
    return { apiUrl: DEFAULT_API_URL, adminKey: "", applicationId: "" };
  }
}

export function saveSettings(settings: Settings) {
  localStorage.setItem(KEY, JSON.stringify(settings));
}
