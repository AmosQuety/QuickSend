import { Plus, MoreVertical, Globe, Shield, Loader2 } from 'lucide-react';
import { useApplications } from '../api/queries';

const AppCard = ({ name, id, status, type }: { name: string, id: string, status: string, type: string }) => (
  <div className="glass-panel p-6 neon-border group">
    <div className="flex justify-between items-start mb-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-white/5 rounded-lg flex items-center justify-center">
          {type === 'web' ? <Globe size={20} className="text-brand-primary" /> : <Shield size={20} className="text-brand-accent" />}
        </div>
        <div>
          <h4 className="font-bold">{name}</h4>
          <p className="text-xs text-gray-500 font-mono">{id}</p>
        </div>
      </div>
      <button className="text-gray-500 hover:text-white transition-colors">
        <MoreVertical size={20} />
      </button>
    </div>
    <div className="flex items-center justify-between mt-6">
      <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full ${status === 'Active' ? 'bg-green-500/10 text-green-400' : 'bg-yellow-500/10 text-yellow-400'}`}>
        {status || 'Active'}
      </span>
      <button className="text-xs font-medium text-gray-400 hover:text-brand-primary transition-colors">
        Configure →
      </button>
    </div>
  </div>
);

const Applications = () => {
  const { data: applications, isLoading } = useApplications();

  if (isLoading) {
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
          <h2 className="text-3xl font-bold">Applications</h2>
          <p className="text-gray-400 mt-1">Manage your API keys and application settings.</p>
        </div>
        <button className="btn-primary flex items-center gap-2">
          <Plus size={18} />
          Create App
        </button>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {applications?.map((app) => (
          <AppCard 
            key={app.id} 
            name={app.name} 
            id={app.id} 
            status="Active" 
            type={app.type} 
          />
        ))}
        {(!applications || applications.length === 0) && (
          <div className="col-span-full py-20 text-center glass-panel">
            <p className="text-gray-500">No applications found. Create your first one to get started!</p>
          </div>
        )}
      </div>
    </>
  );
};

export default Applications;
