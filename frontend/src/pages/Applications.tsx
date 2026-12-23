import { useState } from "react";
import { Globe, KeyRound, Plus, Power, Server, Smartphone, Trash2 } from "lucide-react";
import { useApplications, useCreateApplication, useDeleteApplication, useRotateKey, useUpdateApplication } from "../api/queries";
import type { Application, ApplicationWithKey } from "../api/types";
import { Button, CopyButton, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner } from "../components/ui";
import { useSettings } from "../settingsContext";

const TYPE_ICON = { web: Globe, mobile: Smartphone, backend: Server, other: Globe };

function KeyReveal({ application, onClose }: { application: ApplicationWithKey; onClose: () => void }) {
  return (
    <Modal open title={`API key for ${application.name}`} onClose={onClose}>
      <p className="mb-4 text-sm text-gray-300">Copy this key now. QuickSend only stores a hash of it, so it can't be shown again.</p>
      <div className="flex items-center gap-3 rounded-xl border border-brand-primary/30 bg-black/40 p-3 font-mono text-sm">
        <span className="flex-1 break-all">{application.api_key}</span>
        <CopyButton value={application.api_key} />
      </div>
      <p className="mt-4 text-xs text-gray-500">Send it from your server as the x-api-key header. Never put it in a browser or mobile app.</p>
      <Button className="mt-6" onClick={onClose}>
        I've saved it
      </Button>
    </Modal>
  );
}

function CreateForm({ onCreated, onClose }: { onCreated: (app: ApplicationWithKey) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<Application["type"]>("web");
  const [rateLimit, setRateLimit] = useState(1000);
  const create = useCreateApplication();

  return (
    <Modal open title="New application" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ name, type, rate_limit: rateLimit }, { onSuccess: onCreated });
        }}
      >
        <Field label="Name">
          <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Xemora" />
        </Field>
        <Field label="Type">
          <Select value={type} onChange={(e) => setType(e.target.value as Application["type"])}>
            <option value="web">Web</option>
            <option value="mobile">Mobile</option>
            <option value="backend">Backend</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        <Field label="Rate limit" hint="Trigger requests allowed per minute">
          <Input type="number" min={1} value={rateLimit} onChange={(e) => setRateLimit(Number(e.target.value))} />
        </Field>
        <ErrorBox error={create.error} />
        <Button type="submit" loading={create.isPending}>
          Create application
        </Button>
      </form>
    </Modal>
  );
}

const Applications = () => {
  const { settings, update: updateSettings } = useSettings();
  const { data: applications, isLoading, error } = useApplications();
  const updateApp = useUpdateApplication();
  const rotate = useRotateKey();
  const remove = useDeleteApplication();
  const [creating, setCreating] = useState(false);
  const [revealed, setRevealed] = useState<ApplicationWithKey | null>(null);

  if (!settings.adminKey) return <EmptyState title="Connect the dashboard first">Add your admin key in Settings.</EmptyState>;

  return (
    <>
      <PageHeader
        title="Applications"
        subtitle="Each product that sends through QuickSend gets its own key, templates and limits."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus size={16} /> New application
          </Button>
        }
      />

      <ErrorBox error={error || updateApp.error || rotate.error || remove.error} />
      {isLoading && <Spinner />}
      {applications?.length === 0 && <EmptyState title="No applications yet">Create one to get an API key.</EmptyState>}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {applications?.map((app) => {
          const Icon = TYPE_ICON[app.type] ?? Globe;
          const selected = settings.applicationId === app.id;
          return (
            <div key={app.id} className={`glass-panel p-6 ${selected ? "border-brand-primary/50" : "neon-border"}`}>
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/5">
                  <Icon size={20} className="text-brand-primary" />
                </div>
                <div className="min-w-0">
                  <h4 className="truncate font-bold">{app.name}</h4>
                  <p className="font-mono text-xs text-gray-500">{app.api_key_prefix ? `${app.api_key_prefix}…` : "no key"}</p>
                </div>
                <span className={`ml-auto rounded-full px-2 py-1 text-[10px] font-bold uppercase ${app.is_active ? "bg-green-500/10 text-green-400" : "bg-yellow-500/10 text-yellow-300"}`}>
                  {app.is_active ? "Active" : "Disabled"}
                </span>
              </div>
              <p className="text-xs text-gray-500">
                {app.rate_limit.toLocaleString()} requests/min · created {new Date(app.created_at).toLocaleDateString()}
              </p>
              <p className="mt-1 flex items-center gap-2 font-mono text-[10px] text-gray-600">
                {app.id} <CopyButton value={app.id} />
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button variant={selected ? "primary" : "secondary"} onClick={() => updateSettings({ applicationId: app.id })}>
                  {selected ? "Selected" : "Select"}
                </Button>
                <Button
                  variant="ghost"
                  title="Issue a new key"
                  onClick={() => {
                    if (confirm(`Issue a new key for ${app.name}? The current key stops working within 30 seconds.`)) {
                      rotate.mutate(app.id, { onSuccess: setRevealed });
                    }
                  }}
                >
                  <KeyRound size={16} />
                </Button>
                <Button variant="ghost" title={app.is_active ? "Disable" : "Enable"} onClick={() => updateApp.mutate({ id: app.id, is_active: !app.is_active })}>
                  <Power size={16} />
                </Button>
                <Button
                  variant="ghost"
                  title="Delete"
                  onClick={() => {
                    if (confirm(`Delete ${app.name} and all of its templates, subscribers and notifications? This can't be undone.`)) {
                      remove.mutate(app.id, { onSuccess: () => selected && updateSettings({ applicationId: "" }) });
                    }
                  }}
                >
                  <Trash2 size={16} />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {creating && (
        <CreateForm
          onClose={() => setCreating(false)}
          onCreated={(app) => {
            setCreating(false);
            setRevealed(app);
            if (!settings.applicationId) updateSettings({ applicationId: app.id });
          }}
        />
      )}
      {revealed && <KeyReveal application={revealed} onClose={() => setRevealed(null)} />}
    </>
  );
};

export default Applications;
