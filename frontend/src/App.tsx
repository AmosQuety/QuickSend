import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Activity from "./pages/Activity";
import Applications from "./pages/Applications";
import Home from "./pages/Home";
import SendTest from "./pages/SendTest";
import Settings from "./pages/Settings";
import Subscribers from "./pages/Subscribers";
import Templates from "./pages/Templates";
import { EmptyState } from "./components/ui";

function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="activity" element={<Activity />} />
        <Route path="campaigns" element={<Activity />} />
        <Route path="templates" element={<Templates />} />
        <Route path="subscribers" element={<Subscribers />} />
        <Route path="send" element={<SendTest />} />
        <Route path="applications" element={<Applications />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<EmptyState title="Page not found" />} />
      </Route>
    </Routes>
  );
}

export default App;
