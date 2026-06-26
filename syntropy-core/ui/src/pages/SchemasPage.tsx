import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { Database, ChevronDown, ChevronUp } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { FieldBuilder } from '../components/FieldBuilder';
import type { Field } from '../components/FieldBuilder';
import { EmptyState } from '../components/EmptyState';
import type { SchemaItem } from '../lib/api';

export function SchemasPage() {
  const { api } = useSettings();
  const qc = useQueryClient();

  const [name, setName] = useState('');
  const [fields, setFields] = useState<Field[]>([{ name: '', description: '' }]);
  const [expanded, setExpanded] = useState<string | null>(null);

  const { data: schemas = [], isLoading } = useQuery({
    queryKey: ['schemas'],
    queryFn: () => api.listSchemas(),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const config: Record<string, string> = {};
      for (const f of fields) {
        if (f.name.trim()) config[f.name.trim()] = f.description.trim() || f.name.trim();
      }
      return api.createSchema(name.trim(), config);
    },
    onSuccess: (_res) => {
      toast.success(`Schema "${name}" created`);
      qc.invalidateQueries({ queryKey: ['schemas'] });
      setName('');
      setFields([{ name: '', description: '' }]);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const isValid =
    name.trim() !== '' &&
    /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name.trim()) &&
    fields.some((f) => f.name.trim() !== '');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">

      {/* ── Create form ── */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
          <span className="w-6 h-6 bg-indigo-100 text-indigo-600 rounded-md flex items-center justify-center text-xs">+</span>
          Create Schema
        </h2>

        <div className="mb-4">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
            Schema Name
          </label>
          <input
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
            placeholder="e.g. invoice"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {name && !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name) && (
            <p className="text-xs text-red-500 mt-1">Use only letters, numbers, underscores.</p>
          )}
        </div>

        <div className="mb-5">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
            Fields
          </label>
          <FieldBuilder fields={fields} onChange={setFields} />
        </div>

        <button
          className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
          disabled={!isValid || createMutation.isPending}
          onClick={() => createMutation.mutate()}
        >
          {createMutation.isPending
            ? <><span className="animate-spin">⏳</span> Creating…</>
            : 'Create Schema'}
        </button>
      </div>

      {/* ── Schemas list ── */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
          <Database className="w-4 h-4 text-indigo-500" />
          Existing Schemas
          <span className="ml-auto text-xs font-normal text-slate-400">{schemas.length} total</span>
        </h2>

        {isLoading && (
          <div className="text-center py-10 text-sm text-slate-400 animate-pulse">Loading…</div>
        )}

        {!isLoading && schemas.length === 0 && (
          <EmptyState icon="📋" title="No schemas yet" description="Create one using the form" />
        )}

        <div className="space-y-2">
          {schemas.map((s: SchemaItem) => (
            <div key={s.id} className="border border-slate-200 rounded-lg overflow-hidden">
              <button
                className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-slate-50 transition-colors"
                onClick={() => setExpanded(expanded === s.id ? null : s.id)}
              >
                <div>
                  <span className="text-sm font-semibold text-slate-800">{s.name}</span>
                  <span className="ml-2 text-xs text-slate-400">
                    {Object.keys(s.schema_config).length} fields
                  </span>
                </div>
                {expanded === s.id
                  ? <ChevronUp className="w-4 h-4 text-slate-400" />
                  : <ChevronDown className="w-4 h-4 text-slate-400" />}
              </button>

              {expanded === s.id && (
                <div className="border-t border-slate-100 px-4 py-3 bg-slate-50">
                  <div className="space-y-1.5">
                    {Object.entries(s.schema_config).map(([k, v]) => (
                      <div key={k} className="flex gap-3 text-xs">
                        <span className="font-mono font-semibold text-indigo-700 w-32 truncate">{k}</span>
                        <span className="text-slate-500">{v as string}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-slate-300 mt-2 font-mono">id: {s.id}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
