# QuickSend dashboard

React 19 + Tailwind v4 + Vite + TanStack Query.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build
npm run lint
```

Set the default API URL with `VITE_API_URL` (see `.env.example`), or change it on the **Settings** page. The dashboard uses the backend's `ADMIN_API_KEY`, which is kept in this browser's local storage, so only use it on a computer you trust. Add the dashboard's address to the backend's `CORS_ORIGINS`.

Pages: Dashboard (stats), Activity (every notification and its delivery timeline, with retry), Templates (editor with live preview and versions), Subscribers, Send test, Applications (keys and limits), Settings.
