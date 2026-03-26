import { Send, Activity, Zap, Bell, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useNotifications, useHealth } from '../api/queries';

const StatCard = ({ title, value, icon: Icon, trend, colorClass = "" }: { title: string, value: string | number, icon: any, trend?: string, colorClass?: string }) => (
  <div className="glass-panel p-6 neon-border relative overflow-hidden group">
    <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
      <Icon size={64} className={colorClass} />
    </div>
    <p className="text-gray-400 text-sm font-medium">{title}</p>
    <h3 className="text-3xl font-bold mt-2">{value}</h3>
    {trend && (
      <p className="text-brand-primary text-xs mt-2 flex items-center gap-1">
        <Activity size={12} /> {trend}
      </p>
    )}
  </div>
);

const Home = () => {
  const { data: notifications, isLoading: isNotisLoading } = useNotifications();
  const { data: health } = useHealth();

  const totalSent = notifications?.length || 0;
  const deliveredCount = notifications?.filter(n => n.status === 'delivered').length || 0;
  const deliveryRate = totalSent > 0 ? ((deliveredCount / totalSent) * 100).toFixed(1) : "0.0";
  const errorCount = notifications?.filter(n => n.status === 'failed').length || 0;
  const errorRate = totalSent > 0 ? ((errorCount / totalSent) * 100).toFixed(2) : "0.00";

  if (isNotisLoading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-100px)]">
        <Loader2 className="animate-spin text-brand-primary" size={48} />
      </div>
    );
  }

  return (
    <>
      <header className="flex justify-between items-center mb-10">
        <div>
          <h2 className="text-3xl font-bold">Welcome back, Developer</h2>
          <p className="text-gray-400 mt-1">
            System Status: 
            <span className={`ml-2 ${health?.status === 'ok' ? 'text-green-400' : 'text-red-400'}`}>
              {health?.status === 'ok' ? 'Healthy' : 'Issues Detected'}
            </span>
          </p>
        </div>
        <button className="btn-primary flex items-center gap-2">
          <Zap size={18} fill="currentColor" />
          New Campaign
        </button>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
        <StatCard title="Total Sent" value={totalSent} icon={Send} trend="Today's live count" />
        <StatCard title="Delivery Rate" value={`${deliveryRate}%`} icon={Activity} trend="Based on recent data" colorClass="text-brand-primary" />
        <StatCard title="Active Services" value={Object.values(health?.services || {}).filter(v => v === 'ok').length} icon={Zap} colorClass="text-yellow-400" />
        <StatCard title="Error Rate" value={`${errorRate}%`} icon={Bell} trend="Last 50 events" colorClass="text-red-400" />
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 glass-panel p-8">
          <h3 className="text-xl font-bold mb-6">Delivery Performance</h3>
          <div className="h-64 flex items-end gap-2 px-4">
            {[40, 70, 45, 90, 65, 80, 50, 85, 100, 75, 60, 40].map((h, i) => (
              <div 
                key={i} 
                className="flex-1 bg-gradient-to-t from-brand-primary/20 to-brand-primary rounded-t-sm transition-all duration-500 hover:to-brand-secondary cursor-pointer"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
          <div className="flex justify-between mt-4 text-xs text-gray-500 font-medium px-4">
            <span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span><span>SAT</span><span>SUN</span>
          </div>
        </div>

        <div className="glass-panel p-8">
          <h3 className="text-xl font-bold mb-6">Recent Events</h3>
          <div className="flex flex-col gap-4">
            {notifications?.slice(0, 5).map((ev) => (
              <div key={ev.id} className="flex items-center justify-between py-2 border-b border-white/5 last:border-0">
                <div>
                  <p className="text-sm font-medium">{ev.event_name}</p>
                  <p className="text-xs text-gray-500">{ev.recipient_id}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-gray-400 truncate w-20">
                    {new Date(ev.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                  <p className={`text-[10px] font-bold uppercase tracking-wider ${ev.status === 'failed' ? 'text-red-400' : 'text-brand-primary'}`}>
                    {ev.status}
                  </p>
                </div>
              </div>
            ))}
            {(!notifications || notifications.length === 0) && (
              <p className="text-sm text-gray-500 text-center py-4">No recent events found.</p>
            )}
          </div>
          <Link to="/campaigns" className="block w-full text-center mt-6 py-2 text-sm text-gray-400 hover:text-white transition-colors">
            View all activity →
          </Link>
        </div>
      </section>
    </>
  );
};

export default Home;
