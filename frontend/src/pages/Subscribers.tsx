import { useState } from "react";
import { useSubscribers } from "../api/queries";
import RequireApp from "../components/RequireApp";
import { Button, EmptyState, ErrorBox, PageHeader, Spinner } from "../components/ui";
import { timeAgo } from "../lib/format";

const PAGE_SIZE = 25;

function SubscriberTable() {
  const [page, setPage] = useState(0);
  const { data, isLoading, error } = useSubscribers(PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <PageHeader title="Subscribers" subtitle="People this application sends to, with their contact details." />
      <ErrorBox error={error} />
      {isLoading && <Spinner />}
      {data && data.data.length === 0 && (
        <EmptyState title="No subscribers yet">
          They're added when your app calls PUT /api/v1/subscribers/:id or includes "recipient" in a trigger.
        </EmptyState>
      )}
      {data && data.data.length > 0 && (
        <div className="glass-panel overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-brand-border text-xs uppercase tracking-wider text-gray-500">
              <tr>
                <th className="px-4 py-3">Id</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Push devices</th>
                <th className="px-4 py-3">Language</th>
                <th className="px-4 py-3">Added</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((s) => (
                <tr key={s.id} className="border-b border-white/5 last:border-0">
                  <td className="px-4 py-3 font-mono">{s.external_id}</td>
                  <td className="px-4 py-3 text-gray-400">{s.email ?? "–"}</td>
                  <td className="px-4 py-3 text-gray-400">{s.phone_number ?? "–"}</td>
                  <td className="px-4 py-3 text-gray-400">{s.push_tokens.length}</td>
                  <td className="px-4 py-3 text-gray-400">{s.preferred_language}</td>
                  <td className="px-4 py-3 text-gray-400">{timeAgo(s.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-brand-border px-4 py-3 text-sm text-gray-400">
            <span>{data.pagination.total} subscribers</span>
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
    </>
  );
}

const Subscribers = () => (
  <RequireApp>
    <SubscriberTable />
  </RequireApp>
);

export default Subscribers;
