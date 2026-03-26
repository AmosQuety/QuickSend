import { Outlet, Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Send, Settings, Bell, Zap } from 'lucide-react';

const SidebarItem = ({ icon: Icon, label, to, active }: { icon: any, label: string, to: string, active: boolean }) => (
  <Link 
    to={to} 
    className={`flex items-center gap-3 px-4 py-3 rounded-xl cursor-pointer transition-all duration-300 ${active ? 'bg-brand-primary/10 text-brand-primary border border-brand-primary/20' : 'text-gray-400 hover:bg-white/5 hover:text-white'}`}
  >
    <Icon size={20} />
    <span className="font-medium">{label}</span>
  </Link>
);

const Layout = () => {
  const location = useLocation();

  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <aside className="w-64 border-r border-brand-border p-6 flex flex-col gap-8 fixed h-full bg-brand-bg/50 backdrop-blur-md z-50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-brand-primary to-brand-accent rounded-xl flex items-center justify-center neon-glow">
            <Zap className="text-black" size={24} fill="currentColor" />
          </div>
          <h1 className="text-xl font-bold tracking-tight">QuickSend</h1>
        </div>
        
        <nav className="flex flex-col gap-2">
          <SidebarItem icon={LayoutDashboard} label="Dashboard" to="/" active={location.pathname === '/'} />
          <SidebarItem icon={Send} label="Campaigns" to="/campaigns" active={location.pathname === '/campaigns'} />
          <SidebarItem icon={Bell} label="Templates" to="/templates" active={location.pathname === '/templates'} />
          <SidebarItem icon={Settings} label="Settings" to="/settings" active={location.pathname === '/settings'} />
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 ml-64 p-8 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;
