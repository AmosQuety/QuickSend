import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useSettings } from "../settingsContext";
import { EmptyState } from "./ui";

/** Pages that work on one application show a prompt until one is chosen. */
export default function RequireApp({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  if (!settings.adminKey) return <EmptyState title="Connect the dashboard first">Add your admin key in Settings.</EmptyState>;
  if (!settings.applicationId) {
    return (
      <EmptyState title="Choose an application">
        Pick one in the sidebar, or <Link to="/applications" className="text-brand-primary underline">create one</Link>.
      </EmptyState>
    );
  }
  return <>{children}</>;
}
