import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import Applications from './pages/Applications';
import Templates from './pages/Templates';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="campaigns" element={<div className="p-8"><h2 className="text-3xl font-bold">Campaigns</h2><p className="text-gray-400 mt-2">Manage your notification campaigns here.</p></div>} />
        <Route path="templates" element={<Templates />} />
        <Route path="settings" element={<div className="p-8"><h2 className="text-3xl font-bold">Settings</h2><p className="text-gray-400 mt-2">Configure your API keys and provider settings.</p></div>} />
        <Route path="applications" element={<Applications />} />
      </Route>
    </Routes>
  );
}

export default App;
