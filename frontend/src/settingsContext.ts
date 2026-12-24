import { createContext, useContext } from "react";
import type { Settings } from "./api/settings";

export type SettingsContextValue = {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
};

export const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error("useSettings must be used inside SettingsProvider");
  return value;
}
