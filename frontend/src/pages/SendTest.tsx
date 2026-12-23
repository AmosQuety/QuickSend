import { useState } from "react";
import { Link } from "react-router-dom";
import { Send } from "lucide-react";
import { useTrigger } from "../api/queries";
import { CHANNELS, type Channel, type Priority } from "../api/types";
import RequireApp from "../components/RequireApp";
import { Button, ErrorBox, Field, Input, PageHeader, Select, StatusBadge, TextArea } from "../components/ui";
import { useSettings } from "../settingsContext";

function SendForm() {
  const { settings } = useSettings();
  const trigger = useTrigger();
  const [event, setEvent] = useState("WELCOME");
  const [recipientId, setRecipientId] = useState("test_user");
  const [channels, setChannels] = useState<Channel[]>([]);
  const [priority, setPriority] = useState<Priority>("transactional");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [data, setData] = useState('{\n  "name": "Amos",\n  "message": "Hello from QuickSend"\n}');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const toggle = (c: Channel) => setChannels((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));

  const body = () => {
    const parsed = JSON.parse(data || "{}");
    const recipient: Record<string, string> = {};
    if (email) recipient.email = email;
    if (phone) recipient.phone_number = phone;
    return {
      event,
      recipient_id: recipientId,
      priority,
      data: parsed,
      ...(channels.length ? { channels } : {}),
      ...(Object.keys(recipient).length ? { recipient } : {})
    };
  };

  let curl = "";
  try {
    curl = `curl -X POST ${settings.apiUrl}/api/v1/notifications/trigger \\
  -H "x-api-key: $QUICKSEND_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(body())}'`;
  } catch {
    curl = "";
  }

  return (
    <>
      <PageHeader title="Send a test" subtitle="Trigger a notification for the selected application, exactly as your app would." />
      <div className="grid gap-8 lg:grid-cols-2">
        <form
          className="glass-panel space-y-4 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              const payload = body();
              setJsonError(null);
              trigger.mutate(payload);
            } catch (error) {
              setJsonError(`Data is not valid JSON: ${(error as Error).message}`);
            }
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <Field label="Event">
              <Input required value={event} onChange={(e) => setEvent(e.target.value)} />
            </Field>
            <Field label="Recipient id">
              <Input required value={recipientId} onChange={(e) => setRecipientId(e.target.value)} />
            </Field>
            <Field label="Email (optional)">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Phone (optional)" hint="E.164, e.g. +256700000000">
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
          </div>
          <Field label="Channels" hint="Leave all off to use every channel that has a template for this event.">
            <div className="flex gap-2">
              {CHANNELS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => toggle(c)}
                  className={`rounded-full border px-3 py-1 text-sm ${channels.includes(c) ? "border-brand-primary bg-brand-primary/10 text-brand-primary" : "border-brand-border text-gray-400"}`}
                >
                  {c}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Priority">
            <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              <option value="immediate">Immediate (OTP, security)</option>
              <option value="transactional">Transactional (receipts, updates)</option>
              <option value="batch">Batch (newsletters)</option>
            </Select>
          </Field>
          <Field label="Data (JSON)" hint="Template variables. Without a template, data.message is sent as is.">
            <TextArea rows={7} value={data} onChange={(e) => setData(e.target.value)} />
          </Field>
          {jsonError && <p className="text-sm text-red-300">{jsonError}</p>}
          <ErrorBox error={trigger.error} />
          <Button type="submit" loading={trigger.isPending}>
            <Send size={16} /> Send
          </Button>
        </form>

        <div className="space-y-6">
          {trigger.data && (
            <div className="glass-panel p-6">
              <h3 className="mb-3 font-bold">{trigger.data.duplicate ? "Already sent (same request id)" : "Queued"}</h3>
              <ul className="space-y-2 text-sm">
                {trigger.data.notifications.map((n) => (
                  <li key={n.id} className="flex items-center gap-3">
                    <StatusBadge status={n.status} /> {n.channel} <span className="font-mono text-xs text-gray-500">{n.id}</span>
                  </li>
                ))}
              </ul>
              <Link to="/activity" className="mt-4 block text-sm text-brand-primary">
                Follow it in Activity →
              </Link>
            </div>
          )}
          {curl && (
            <div className="glass-panel p-6">
              <h3 className="mb-3 font-bold">The same request from your server</h3>
              <pre className="overflow-auto whitespace-pre-wrap rounded-xl bg-black/40 p-4 text-xs text-gray-300">{curl}</pre>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const SendTest = () => (
  <RequireApp>
    <SendForm />
  </RequireApp>
);

export default SendTest;
