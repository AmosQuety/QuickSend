import { useState } from "react";
import { apiRequest } from "../api/client";
import type { HealthStatus } from "../api/types";
import { Button, ErrorBox, Field, Input, PageHeader } from "../components/ui";
import { useSettings } from "../settingsContext";

const Settings = () => {
  const { settings, update } = useSettings();
  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [adminKey, setAdminKey] = useState(settings.adminKey);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const save = async () => {
    update({ apiUrl: apiUrl.trim(), adminKey: adminKey.trim() });
    setTesting(true);
    setResult(null);
    try {
      setHealth(await apiRequest<HealthStatus>("/health").catch(() => null));
      await apiRequest("/applications");
      setResult({ ok: true, message: "Connected. The admin key works." });
    } catch (error) {
      setResult({ ok: false, message: error instanceof Error ? error.message : String(error) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Where the dashboard connects. Saved in this browser only." />
      <div className="grid gap-8 lg:grid-cols-2">
        <form
          className="glass-panel space-y-4 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label="API URL" hint="Where the QuickSend backend runs, e.g. https://quicksend-api.onrender.com">
            <Input required value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} />
          </Field>
          <Field label="Admin key" hint="The ADMIN_API_KEY from the backend's environment.">
            <Input type="password" autoComplete="off" value={adminKey} onChange={(e) => setAdminKey(e.target.value)} />
          </Field>
          <Button type="submit" loading={testing}>
            Save and test
          </Button>
          {result && (result.ok ? <p className="text-sm text-green-400">{result.message}</p> : <ErrorBox error={result.message} />)}
        </form>

        {health && (
          <div className="glass-panel p-6">
            <h3 className="mb-4 font-bold">Backend status</h3>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              {Object.entries(health.services).map(([name, state]) => (
                <div key={name} className="contents">
                  <dt className="capitalize text-gray-400">{name}</dt>
                  <dd className={state === "ok" ? "text-green-400" : "text-red-400"}>{state}</dd>
                </div>
              ))}
              {Object.entries(health.providers).map(([channel, provider]) => (
                <div key={channel} className="contents">
                  <dt className="text-gray-400">{channel} provider</dt>
                  <dd className={provider.startsWith("mock") ? "text-yellow-300" : "text-white"}>
                    {provider}
                    {provider.startsWith("mock") ? " (logs only, add credentials to send)" : ""}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </>
  );
};

export default Settings;
