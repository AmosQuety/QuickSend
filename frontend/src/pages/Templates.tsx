import { useEffect, useMemo, useState } from "react";
import { History, Mail, MessageSquare, Plus, Search, Smartphone, Bell, Trash2 } from "lucide-react";
import { previewTemplate, useActivateTemplate, useDeleteTemplate, useSaveTemplate, useTemplates, type TemplateInput } from "../api/queries";
import { CHANNELS, type Channel, type Template } from "../api/types";
import RequireApp from "../components/RequireApp";
import { Button, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, TextArea } from "../components/ui";

const CHANNEL_ICON: Record<Channel, typeof Mail> = { email: Mail, sms: MessageSquare, push: Smartphone, inapp: Bell };

const STARTERS: Record<Channel, { subject: string; content: string }> = {
  email: {
    subject: "Welcome, {{ name }}",
    content: `<mjml>
  <mj-body>
    <mj-section>
      <mj-column>
        <mj-text font-size="20px">Hello {{ name }} 👋</mj-text>
        <mj-text>Thanks for joining. Your account is ready.</mj-text>
        <mj-button href="{{ link }}">Get started</mj-button>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`
  },
  sms: { subject: "", content: "Hi {{ name }}, your code is {{ code }}. It expires in 10 minutes." },
  push: { subject: "Order {{ order_id }}", content: "Your order has shipped and arrives {{ eta }}." },
  inapp: { subject: "New message", content: "{{ sender }} sent you a message." }
};

function Editor({ template, onClose }: { template: Template | null; onClose: () => void }) {
  const isNew = template === null;
  const [form, setForm] = useState<TemplateInput>(() =>
    template
      ? { event_name: template.event_name, channel: template.channel, language: template.language, subject: template.subject, template_content: template.template_content }
      : { event_name: "", channel: "email", language: "en", subject: STARTERS.email.subject, template_content: STARTERS.email.content }
  );
  const [sample, setSample] = useState('{\n  "name": "Amos",\n  "code": "482913",\n  "link": "https://example.com",\n  "order_id": "ORD-1001",\n  "eta": "tomorrow",\n  "sender": "Happy"\n}');
  const [preview, setPreview] = useState<{ subject?: string; body: string; isHtml: boolean } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const save = useSaveTemplate();

  useEffect(() => {
    const handle = setTimeout(async () => {
      try {
        const data = JSON.parse(sample || "{}");
        setPreview(await previewTemplate({ channel: form.channel, subject: form.subject || null, template_content: form.template_content || " ", data }));
        setPreviewError(null);
      } catch (error) {
        setPreviewError(error instanceof Error ? error.message : String(error));
      }
    }, 400);
    return () => clearTimeout(handle);
  }, [form.channel, form.subject, form.template_content, sample]);

  const setChannel = (channel: Channel) =>
    setForm((f) => ({ ...f, channel, ...(isNew ? { subject: STARTERS[channel].subject, template_content: STARTERS[channel].content } : {}) }));

  return (
    <Modal open title={isNew ? "New template" : `${template.event_name} · ${template.channel} · v${template.version}`} onClose={onClose} wide>
      <form
        className="grid gap-6 lg:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ id: template?.id, input: { ...form, subject: form.subject || null } }, { onSuccess: onClose });
        }}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-3">
              <Field label="Event name" hint="The name your app sends, e.g. ORDER_SHIPPED">
                <Input required disabled={!isNew} value={form.event_name} onChange={(e) => setForm({ ...form, event_name: e.target.value.toUpperCase().replace(/\s+/g, "_") })} />
              </Field>
            </div>
            <Field label="Channel">
              <Select disabled={!isNew} value={form.channel} onChange={(e) => setChannel(e.target.value as Channel)}>
                {CHANNELS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Language">
              <Input disabled={!isNew} value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} />
            </Field>
          </div>
          {form.channel !== "sms" && (
            <Field label={form.channel === "email" ? "Subject" : "Title"}>
              <Input value={form.subject ?? ""} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            </Field>
          )}
          <Field label="Content" hint={form.channel === "email" ? "LiquidJS variables like {{ name }}. MJML or plain HTML." : "LiquidJS variables like {{ name }}."}>
            <TextArea required rows={14} value={form.template_content} onChange={(e) => setForm({ ...form, template_content: e.target.value })} />
          </Field>
          <ErrorBox error={save.error} />
          <div className="flex gap-3">
            <Button type="submit" loading={save.isPending}>
              {isNew ? "Create template" : "Save as new version"}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </div>

        <div className="space-y-4">
          <Field label="Sample data (JSON)">
            <TextArea rows={6} value={sample} onChange={(e) => setSample(e.target.value)} />
          </Field>
          <div>
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Preview</span>
            {previewError && <p className="text-sm text-red-300">{previewError}</p>}
            {preview && !previewError && (
              <div className="space-y-2">
                {preview.subject && <p className="text-sm font-semibold">{preview.subject}</p>}
                {preview.isHtml ? (
                  <iframe title="Preview" sandbox="" srcDoc={preview.body} className="h-80 w-full rounded-xl bg-white" />
                ) : (
                  <pre className="whitespace-pre-wrap rounded-xl bg-white/5 p-3 text-sm">{preview.body}</pre>
                )}
                {form.channel === "sms" && <p className="text-xs text-gray-500">{preview.body.length} characters</p>}
              </div>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}

function TemplateList() {
  const { data: templates, isLoading, error } = useTemplates();
  const activate = useActivateTemplate();
  const remove = useDeleteTemplate();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Template | null | undefined>(undefined);
  const [showHistory, setShowHistory] = useState<string | null>(null);

  // Group versions under event + channel + language.
  const groups = useMemo(() => {
    const map = new Map<string, Template[]>();
    for (const t of templates ?? []) {
      if (search && !t.event_name.toLowerCase().includes(search.toLowerCase())) continue;
      const key = `${t.event_name}|${t.channel}|${t.language}`;
      map.set(key, [...(map.get(key) ?? []), t].sort((a, b) => b.version - a.version));
    }
    return [...map.entries()];
  }, [templates, search]);

  return (
    <>
      <PageHeader
        title="Templates"
        subtitle="Message content for each event and channel. Saving creates a new version."
        actions={
          <>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={16} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search events…"
                className="w-56 rounded-full border border-brand-border bg-white/5 py-2 pl-9 pr-4 text-sm focus:border-brand-primary focus:outline-none"
              />
            </div>
            <Button onClick={() => setEditing(null)}>
              <Plus size={16} /> New template
            </Button>
          </>
        }
      />

      <ErrorBox error={error || activate.error || remove.error} />
      {isLoading && <Spinner />}
      {templates && groups.length === 0 && <EmptyState title={search ? "No templates match" : "No templates yet"}>Create one for each event your app sends.</EmptyState>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {groups.map(([key, versions]) => {
          const active = versions.find((v) => v.is_active) ?? versions[0];
          const Icon = CHANNEL_ICON[active.channel];
          return (
            <div key={key} className="glass-panel neon-border p-5">
              <div className="flex items-start justify-between gap-4">
                <button className="flex min-w-0 items-center gap-4 text-left" onClick={() => setEditing(active)}>
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/5">
                    <Icon size={22} className="text-brand-primary" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="truncate font-bold hover:text-brand-primary">{active.event_name}</h4>
                    <p className="text-xs text-gray-500">
                      {active.channel} · {active.language} · v{active.version}
                      {active.is_active ? "" : " · inactive"}
                    </p>
                  </div>
                </button>
                <div className="flex gap-1">
                  {versions.length > 1 && (
                    <Button variant="ghost" onClick={() => setShowHistory(showHistory === key ? null : key)} aria-label="Versions">
                      <History size={16} />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    aria-label="Delete"
                    onClick={() => {
                      if (confirm(`Delete version ${active.version} of ${active.event_name} (${active.channel})?`)) remove.mutate(active.id);
                    }}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              </div>
              {showHistory === key && (
                <ul className="mt-4 space-y-2 border-t border-white/5 pt-3 text-sm">
                  {versions.map((v) => (
                    <li key={v.id} className="flex items-center justify-between">
                      <span>
                        v{v.version} · {new Date(v.created_at).toLocaleString()}
                      </span>
                      {v.is_active ? (
                        <span className="text-xs text-green-400">active</span>
                      ) : (
                        <Button variant="secondary" onClick={() => activate.mutate(v.id)} loading={activate.isPending}>
                          Make active
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {editing !== undefined && <Editor template={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}

const Templates = () => (
  <RequireApp>
    <TemplateList />
  </RequireApp>
);

export default Templates;
