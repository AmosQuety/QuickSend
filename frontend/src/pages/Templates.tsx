import { Plus, Search, Mail, MessageSquare, Bell, Loader2 } from 'lucide-react';
import { useTemplates } from '../api/queries';

const TemplateCard = ({ name, type, lastEdited }: { name: string, type: string, lastEdited: string }) => (
  <div className="glass-panel p-5 neon-border group cursor-pointer hover:bg-white/5 transition-all">
    <div className="flex items-center gap-4">
      <div className="w-12 h-12 bg-white/5 rounded-xl flex items-center justify-center group-hover:bg-brand-primary/10 transition-colors">
        {type === 'email' && <Mail size={24} className="text-blue-400" />}
        {type === 'sms' && <MessageSquare size={24} className="text-green-400" />}
        {type === 'push' && <Bell size={24} className="text-brand-accent" />}
        {type === 'inapp' && <Bell size={24} className="text-brand-primary" />}
      </div>
      <div>
        <h4 className="font-bold group-hover:text-brand-primary transition-colors">{name}</h4>
        <p className="text-xs text-gray-500 capitalize">{type} Template • {lastEdited}</p>
      </div>
    </div>
  </div>
);

const Templates = () => {
  const { data: templates, isLoading } = useTemplates();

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
          <h2 className="text-3xl font-bold">Templates</h2>
          <p className="text-gray-400 mt-1">Design and manage your notification content.</p>
        </div>
        <div className="flex gap-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
            <input 
              type="text" 
              placeholder="Search templates..." 
              className="bg-white/5 border border-brand-border rounded-full py-2 pl-10 pr-4 text-sm focus:outline-none focus:border-brand-primary transition-colors w-64"
            />
          </div>
          <button className="btn-primary flex items-center gap-2">
            <Plus size={18} />
            New Template
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {templates?.map((template) => (
          <TemplateCard 
            key={template.id} 
            name={template.event_name} 
            type={template.channel} 
            lastEdited={new Date(template.created_at).toLocaleDateString()} 
          />
        ))}
        {(!templates || templates.length === 0) && (
          <div className="col-span-full py-20 text-center glass-panel">
            <p className="text-gray-500">No templates found. Design your first one!</p>
          </div>
        )}
      </div>
    </>
  );
};

export default Templates;
