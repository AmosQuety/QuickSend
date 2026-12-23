import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { loadSettings, saveSettings, type Settings } from "../api/settings";
import { SettingsContext } from "../settingsContext";

export default function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const queryClient = useQueryClient();

  const update = useCallback(
    (patch: Partial<Settings>) => {
      // Save before updating state so requests made right after see the new values.
      const next = { ...loadSettings(), ...patch };
      saveSettings(next);
      setSettings(next);
      queryClient.invalidateQueries();
    },
    [queryClient]
  );

  const value = useMemo(() => ({ settings, update }), [settings, update]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
