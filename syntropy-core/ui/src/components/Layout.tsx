import { useState, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { Database, UploadCloud, Table2, Settings, X, Zap } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';

const NAV = [
  { to: '/schemas', icon: Database,    label: 'Schemas' },
  { to: '/upload',  icon: UploadCloud, label: 'Upload'  },
  { to: '/records', icon: Table2,      label: 'Records' },
];

export function Layout() {
  const { settings, save } = useSettings();
  const { api } = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [form, setForm] = useState(settings);
  

  // Open settings on first visit
  useEffect(() => {
    if (!settings.apiKey || !settings.tenantId) setSettingsOpen(true);
  }, []);

  // Connection indicator
  const { data: isOnline } = useQuery({
    queryKey: ['health'],
    queryFn: () => api.health(),
    refetchInterval: 30_000,
    retry: false,
  });

  const handleSave = () => {
    if (!form.base || !form.apiKey || !form.tenantId) {
      toast.error('All fields are required');
      return;
    }
    save(form);
    setSettingsOpen(false);
    toast.success('Settings saved');
  };

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">

      {/* ── Sidebar ── */}
      <aside className="w-52 bg-zinc-900 flex flex-col flex-shrink-0">
        {/* Logo */}
        <div className="px-4 py-5 flex items-center gap-2.5 border-b border-zinc-800">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center flex-shrink-0">
            <Zap className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-bold text-white">Syntropy</p>
            <p className="text-xs text-zinc-500">Universal Engine</p>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 py-3">
          {NAV.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                [
                  'flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-zinc-700 text-white'
                    : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200',
                ].join(' ')
              }
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-zinc-800">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <span
              className={`w-2 h-2 rounded-full flex-shrink-0 ${
                isOnline === true  ? 'bg-green-500' :
                isOnline === false ? 'bg-red-500' : 'bg-zinc-600'
              }`}
            />
            {isOnline === true
              ? settings.tenantId ? `tenant: ${settings.tenantId}` : 'Connected'
              : isOnline === false ? 'Unreachable'
              : 'Checking…'}
          </div>
        </div>
      </aside>

      {/* ── Main ── */}
      <div className="flex-1 flex flex-col min-w-0">

        {/* Topbar */}
        <header className="h-14 bg-white border-b border-slate-200 flex items-center justify-between px-6 flex-shrink-0">
          <div />
          <button
            onClick={() => { setForm(settings); setSettingsOpen(true); }}
            className={[
              'w-8 h-8 rounded-lg border flex items-center justify-center transition-colors',
              settingsOpen
                ? 'bg-indigo-600 border-indigo-600 text-white'
                : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50',
            ].join(' ')}
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </header>

        {/* Settings drawer */}
        {settingsOpen && (
          <div className="bg-zinc-900 border-b border-zinc-700 px-6 py-4 flex flex-wrap gap-4 items-end">
            <Field label="API Base URL">
              <input
                className="inp"
                placeholder="http://localhost:8080"
                value={form.base}
                onChange={(e) => setForm((f) => ({ ...f, base: e.target.value }))}
              />
            </Field>
            <Field label="API Key">
              <input
                type="password"
                className="inp"
                placeholder="your-api-secret-key"
                value={form.apiKey}
                onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))}
              />
            </Field>
            <Field label="Tenant ID">
              <input
                className="inp w-36"
                placeholder="e.g. acme"
                value={form.tenantId}
                onChange={(e) => setForm((f) => ({ ...f, tenantId: e.target.value }))}
              />
            </Field>
            <div className="flex gap-2">
              <button
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg transition-colors"
                onClick={handleSave}
              >
                Save &amp; Connect
              </button>
              <button
                className="p-2 rounded-lg border border-zinc-700 text-zinc-400 hover:text-white hover:border-zinc-500 transition-colors"
                onClick={() => setSettingsOpen(false)}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">{label}</span>
      {children}
    </label>
  );
}
