import { NavLink, Outlet, Link } from "react-router-dom";
import { Activity, AppWindow, Bell, LayoutDashboard, Send, Settings, Users, Zap } from "lucide-react";
import type { ComponentType } from "react";
import { useApplications, useHealth } from "../api/queries";
import { useSettings } from "../settingsContext";

const NAV: Array<{ to: string; label: string; icon: ComponentType<{ size?: number }>; end?: boolean }> = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/activity", label: "Activity", icon: Activity },
  { to: "/templates", label: "Templates", icon: Bell },
  { to: "/subscribers", label: "Subscribers", icon: Users },
  { to: "/send", label: "Send test", icon: Send },
  { to: "/applications", label: "Applications", icon: AppWindow },
  { to: "/settings", label: "Settings", icon: Settings }
];

function AppPicker() {
  const { settings, update } = useSettings();
  const { data: applications } = useApplications();
  if (!applications || applications.length === 0) return null;

  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-gray-500">Application</span>
      <select
        value={settings.applicationId}
        onChange={(e) => update({ applicationId: e.target.value })}
        className="w-full rounded-xl border border-brand-border bg-white/5 px-3 py-2 text-sm focus:border-brand-primary focus:outline-none"
      >
        <option value="">Choose one…</option>
        {applications.map((app) => (
          <option key={app.id} value={app.id}>
            {app.name}
            {app.is_active ? "" : " (disabled)"}
          </option>
        ))}
      </select>
    </label>
  );
}

const Layout = () => {
  const { settings } = useSettings();
  const { data: health, isError } = useHealth();
  const healthy = health?.status === "ok";

  return (
    <div className="flex min-h-screen">
      <aside className="fixed z-50 flex h-full w-64 flex-col gap-6 border-r border-brand-border bg-brand-bg/50 p-6 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="neon-glow flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-primary to-brand-accent">
            <Zap className="text-black" size={24} fill="currentColor" />
          </div>
          <h1 className="text-xl font-bold tracking-tight">QuickSend</h1>
        </div>

        <AppPicker />

        <nav className="flex flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-all duration-200 ${
                  isActive ? "border border-brand-primary/20 bg-brand-primary/10 text-brand-primary" : "text-gray-400 hover:bg-white/5 hover:text-white"
                }`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto flex items-center gap-2 text-xs text-gray-500">
          <span className={`h-2 w-2 rounded-full ${healthy ? "bg-green-400" : isError ? "bg-red-400" : "bg-yellow-400"}`} />
          {healthy ? "API healthy" : isError ? "API unreachable" : health ? "API degraded" : "Checking API…"}
        </div>
      </aside>

      <main className="ml-64 flex-1 overflow-auto p-8">
        {!settings.adminKey && (
          <div className="mb-6 rounded-xl border border-brand-primary/30 bg-brand-primary/5 p-4 text-sm text-gray-300">
            Add your admin key in <Link to="/settings" className="text-brand-primary underline">Settings</Link> to load your data.
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;
