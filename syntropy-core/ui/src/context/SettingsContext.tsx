import { createContext, useContext, useState, useMemo } from 'react';
import type { ReactNode } from 'react';
import { createApiClient } from '../lib/api';
import type { ApiClient } from '../lib/api';

interface Settings {
  base: string;
  apiKey: string;
  tenantId: string;
}

interface SettingsCtx {
  settings: Settings;
  save: (s: Settings) => void;
  api: ApiClient;
}

const DEFAULTS: Settings = {
  base: 'http://localhost:8080',
  apiKey: '',
  tenantId: '',
};

function load(): Settings {
  try {
    return {
      base:     localStorage.getItem('syn_base')     || DEFAULTS.base,
      apiKey:   localStorage.getItem('syn_apiKey')   || '',
      tenantId: localStorage.getItem('syn_tenantId') || '',
    };
  } catch {
    return DEFAULTS;
  }
}

const Ctx = createContext<SettingsCtx | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(load);

  const save = (s: Settings) => {
    localStorage.setItem('syn_base',     s.base);
    localStorage.setItem('syn_apiKey',   s.apiKey);
    localStorage.setItem('syn_tenantId', s.tenantId);
    setSettings(s);
  };

  const api = useMemo(() => createApiClient(settings), [settings]);

  return <Ctx.Provider value={{ settings, save, api }}>{children}</Ctx.Provider>;
}

export function useSettings() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
