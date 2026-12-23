import { useState } from "react";
import { Link } from "react-router-dom";
import { Activity, AlertTriangle, CheckCircle2, Send } from "lucide-react";
import type { ComponentType } from "react";
import { useAllNotifications, useApplications, useHealth, useStats } from "../api/queries";
import { ErrorBox, PageHeader, Select, Spinner, StatusBadge } from "../components/ui";
import { timeAgo } from "../lib/format";
import { useSettings } from "../settingsContext";

const StatCard = ({ title, value, icon: Icon, note, tone = "text-brand-primary" }: { title: string; value: string | number; icon: ComponentType<{ size?: number; className?: string }>; note?: string; tone?: string }) => (
  <div className="glass-panel neon-border relative overflow-hidden p-6">
    <div className="absolute right-0 top-0 p-4 opacity-10">
      <Icon size={64} className={tone} />
    </div>
    <p className="text-sm font-medium text-gray-400">{title}</p>
    <h3 className="mt-2 text-3xl font-bold">{value}</h3>
    {note && <p className="mt-2 text-xs text-gray-500">{note}</p>}
  </div>
);

function DailyChart({ daily }: { daily: Array<{ date: string; total: number; sent: number; failed: number }> }) {
  const max = Math.max(1, ...daily.map((d) => d.total));
  return (
    <div>
      <div className="flex h-56 items-end gap-2">
        {daily.map((day) => (
          <div key={day.date} className="group relative flex h-full flex-1 flex-col justify-end" title={`${day.date}: ${day.total} total, ${day.sent} sent, ${day.failed} failed`}>
            <div className="flex flex-col justify-end overflow-hidden rounded-t-sm" style={{ height: `${(day.total / max) * 100}%` }}>
              <div className="bg-red-400/80" style={{ height: day.total ? `${(day.failed / day.total) * 100}%` : 0 }} />
              <div className="flex-1 bg-gradient-to-t from-brand-primary/30 to-brand-primary" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2 text-[10px] font-medium text-gray-500">
        {daily.map((day) => (
          <span key={day.date} className="flex-1 text-center">
            {new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })}
          </span>
        ))}
      </div>
    </div>
  );
}

const Home = () => {
  const { settings } = useSettings();
  const [scope, setScope] = useState("");
  const [days, setDays] = useState(7);
  const { data: applications } = useApplications();
  const { data: health } = useHealth();
  const { data: stats, isLoading, error } = useStats(days, scope || undefined);
  const { data: recent } = useAllNotifications({ application_id: scope || undefined }, 8, 0);

  if (!settings.adminKey) return <PageHeader title="Dashboard" subtitle="Connect the dashboard in Settings to see your numbers." />;

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={health ? `Queue: ${health.drivers.queue} · Cache: ${health.drivers.cache}` : undefined}
        actions={
          <>
            <Select value={scope} onChange={(e) => setScope(e.target.value)} className="w-48">
              <option value="">All applications</option>
              {applications?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
            <Select value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-36">
              <option value={1}>Today</option>
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
            </Select>
          </>
        }
      />

      <ErrorBox error={error} />
      {isLoading && <Spinner />}

      {stats && (
        <>
          <div className="mb-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Notifications" value={stats.total} icon={Send} note={`${stats.by_status.queued ?? 0} queued, ${stats.by_status.retrying ?? 0} retrying`} />
            <StatCard title="Delivery rate" value={stats.delivery_rate === null ? "–" : `${stats.delivery_rate}%`} icon={CheckCircle2} note="Sent out of finished" tone="text-green-400" />
            <StatCard title="Failed" value={stats.by_status.failed ?? 0} icon={AlertTriangle} note={stats.failure_rate === null ? undefined : `${stats.failure_rate}% of finished`} tone="text-red-400" />
            <StatCard title="Skipped by preference" value={stats.by_status.skipped ?? 0} icon={Activity} tone="text-yellow-400" />
          </div>

          <section className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            <div className="glass-panel p-8 lg:col-span-2">
              <div className="mb-6 flex items-center justify-between">
                <h3 className="text-xl font-bold">Daily volume</h3>
                <div className="flex gap-4 text-xs text-gray-400">
                  {Object.entries(stats.by_channel).map(([channel, count]) => (
                    <span key={channel}>
                      {channel}: <b className="text-white">{count}</b>
                    </span>
                  ))}
                </div>
              </div>
              <DailyChart daily={stats.daily} />
            </div>

            <div className="glass-panel p-8">
              <h3 className="mb-6 text-xl font-bold">Recent</h3>
              <div className="flex flex-col gap-3">
                {recent?.data.map((n) => (
                  <div key={n.id} className="flex items-center justify-between border-b border-white/5 py-2 last:border-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{n.event_name}</p>
                      <p className="truncate text-xs text-gray-500">
                        {n.channel} → {n.recipient_id}
                      </p>
                    </div>
                    <div className="text-right">
                      <StatusBadge status={n.status} />
                      <p className="mt-1 text-[10px] text-gray-500">{timeAgo(n.created_at)}</p>
                    </div>
                  </div>
                ))}
                {recent && recent.data.length === 0 && <p className="py-4 text-center text-sm text-gray-500">Nothing sent yet.</p>}
              </div>
              <Link to="/activity" className="mt-6 block text-center text-sm text-gray-400 hover:text-white">
                View all activity →
              </Link>
            </div>
          </section>
        </>
      )}
    </>
  );
};

export default Home;
