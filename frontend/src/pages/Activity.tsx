import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { useAllNotifications, useApplications, useNotification, useRetryNotification, type NotificationFilters } from "../api/queries";
import { CHANNELS, STATUSES, type Notification } from "../api/types";
import { Button, EmptyState, ErrorBox, Input, Modal, PageHeader, Select, Spinner, StatusBadge } from "../components/ui";
import { timeAgo } from "../lib/format";

const PAGE_SIZE = 25;

function Detail({ notification, onClose }: { notification: Notification; onClose: () => void }) {
  const { data, isLoading, error } = useNotification(notification.id, notification.application_id);
  const retry = useRetryNotification();
  const canRetry = ["failed", "skipped"].includes((data ?? notification).status);

  return (
    <Modal open title={`${notification.event_name} · ${notification.channel}`} onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-gray-400">
        <StatusBadge status={(data ?? notification).status} />
        <span>To {notification.recipient_id}</span>
        <span>· {notification.priority}</span>
        <span>· {new Date(notification.created_at).toLocaleString()}</span>
        <span className="font-mono text-xs">· {notification.id}</span>
      </div>

      {isLoading && <Spinner size={24} />}
      <ErrorBox error={error || retry.error} />

      {data && (
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <h4 className="mb-2 text-sm font-semibold text-gray-300">Delivery timeline</h4>
            <ol className="space-y-3 border-l border-brand-border pl-4">
              <li className="text-sm">
                <p>Queued</p>
                <p className="text-xs text-gray-500">{new Date(data.created_at).toLocaleString()}</p>
              </li>
              {data.timeline.map((d) => (
                <li key={d.id} className="text-sm">
                  <p>
                    Attempt {d.attempt}: <StatusBadge status={d.delivery_status} /> via {d.provider_name}
                  </p>
                  {d.error && <p className="text-xs text-red-300">{d.error}</p>}
                  {d.provider_message_id && <p className="font-mono text-xs text-gray-500">{d.provider_message_id}</p>}
                  <p className="text-xs text-gray-500">{new Date(d.created_at).toLocaleString()}</p>
                </li>
              ))}
            </ol>
            {typeof data.metadata.error === "string" && <p className="mt-4 text-sm text-red-300">{data.metadata.error}</p>}
            {canRetry && (
              <Button className="mt-6" onClick={() => retry.mutate({ id: data.id, applicationId: data.application_id })} loading={retry.isPending}>
                <RotateCcw size={16} /> Retry now
              </Button>
            )}
          </div>
          <div className="space-y-4">
            {data.rendered_subject && (
              <div>
                <h4 className="mb-1 text-sm font-semibold text-gray-300">Subject</h4>
                <p className="text-sm">{data.rendered_subject}</p>
              </div>
            )}
            {data.rendered_body && (
              <div>
                <h4 className="mb-1 text-sm font-semibold text-gray-300">Message</h4>
                {data.channel === "email" && data.rendered_body.includes("<") ? (
                  <iframe title="Email preview" sandbox="" srcDoc={data.rendered_body} className="h-64 w-full rounded-xl bg-white" />
                ) : (
                  <pre className="whitespace-pre-wrap rounded-xl bg-white/5 p-3 text-sm">{data.rendered_body}</pre>
                )}
              </div>
            )}
            <div>
              <h4 className="mb-1 text-sm font-semibold text-gray-300">Data</h4>
              <pre className="max-h-48 overflow-auto rounded-xl bg-white/5 p-3 text-xs">{JSON.stringify(data.data, null, 2)}</pre>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

const Activity = () => {
  const [filters, setFilters] = useState<NotificationFilters & { application_id?: string }>({});
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Notification | null>(null);
  const { data: applications } = useApplications();
  const { data, isLoading, error, isFetching } = useAllNotifications(filters, PAGE_SIZE, page * PAGE_SIZE);
  const appName = (id: string) => applications?.find((a) => a.id === id)?.name ?? "–";

  const setFilter = (key: keyof typeof filters, value: string) => {
    setPage(0);
    setFilters((f) => ({ ...f, [key]: value || undefined }));
  };

  return (
    <>
      <PageHeader title="Activity" subtitle="Every notification, its status and its delivery attempts." />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Select value={filters.application_id ?? ""} onChange={(e) => setFilter("application_id", e.target.value)}>
          <option value="">All applications</option>
          {applications?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <Select value={filters.status ?? ""} onChange={(e) => setFilter("status", e.target.value)}>
          <option value="">Any status</option>
          {STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <Select value={filters.channel ?? ""} onChange={(e) => setFilter("channel", e.target.value)}>
          <option value="">Any channel</option>
          {CHANNELS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <Input placeholder="Event name" value={filters.event_name ?? ""} onChange={(e) => setFilter("event_name", e.target.value)} />
        <Input placeholder="Recipient id" value={filters.recipient_id ?? ""} onChange={(e) => setFilter("recipient_id", e.target.value)} />
      </div>

      <ErrorBox error={error} />
      {isLoading && <Spinner />}

      {data && data.data.length === 0 && <EmptyState title="No notifications match these filters" />}

      {data && data.data.length > 0 && (
        <div className="glass-panel overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-brand-border text-xs uppercase tracking-wider text-gray-500">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Application</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className={isFetching ? "opacity-70" : ""}>
              {data.data.map((n) => (
                <tr key={n.id} onClick={() => setSelected(n)} className="cursor-pointer border-b border-white/5 last:border-0 hover:bg-white/5">
                  <td className="px-4 py-3 font-medium">{n.event_name}</td>
                  <td className="px-4 py-3 text-gray-400">{n.channel}</td>
                  <td className="px-4 py-3 text-gray-400">{n.recipient_id}</td>
                  <td className="px-4 py-3 text-gray-400">{appName(n.application_id)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={n.status} />
                    {n.retry_count > 0 && <span className="ml-2 text-xs text-gray-500">retry {n.retry_count}</span>}
                  </td>
                  <td className="px-4 py-3 text-gray-400">{timeAgo(n.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-brand-border px-4 py-3 text-sm text-gray-400">
            <span>
              {data.pagination.offset + 1}–{data.pagination.offset + data.data.length} of {data.pagination.total}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button variant="secondary" disabled={!data.pagination.has_more} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        </div>
      )}

      {selected && <Detail notification={selected} onClose={() => setSelected(null)} />}
    </>
  );
};

export default Activity;
