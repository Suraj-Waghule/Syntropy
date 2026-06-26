import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { RefreshCw, Table2, Braces } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { EmptyState } from '../components/EmptyState';

export function RecordsPage() {
  const { api } = useSettings();
  const [selectedSchema, setSelectedSchema] = useState('');
  const [fetchSchema, setFetchSchema] = useState('');
  const [view, setView] = useState<'table' | 'json'>('table');

  const { data: schemas = [] } = useQuery({
    queryKey: ['schemas'],
    queryFn: () => api.listSchemas(),
  });

  const { data: result, isFetching, refetch } = useQuery({
    queryKey: ['records', fetchSchema],
    queryFn: () => api.getRecords(fetchSchema),
    enabled: fetchSchema !== '',
    retry: false,
    throwOnError: false,
    meta: { onError: (e: Error) => toast.error(e.message) },
  });

  const records = result?.records ?? [];
  const allKeys = [...new Set(records.flatMap((r) => Object.keys(r)))];

  const handleFetch = () => {
    if (!selectedSchema) { toast.error('Select a schema first'); return; }
    setFetchSchema(selectedSchema);
    refetch();
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
      <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
        <span className="w-6 h-6 bg-indigo-100 text-indigo-600 rounded-md flex items-center justify-center text-xs">
          ⊞
        </span>
        Extracted Records
      </h2>

      {/* Controls */}
      <div className="flex flex-wrap gap-3 items-end mb-5">
        <div className="flex-1 min-w-[180px]">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
            Schema
          </label>
          <select
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
            value={selectedSchema}
            onChange={(e) => setSelectedSchema(e.target.value)}
          >
            <option value="">— select schema —</option>
            {schemas.map((s) => (
              <option key={s.id} value={s.name}>{s.name}</option>
            ))}
          </select>
        </div>

        <button
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
          disabled={!selectedSchema || isFetching}
          onClick={handleFetch}
        >
          <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
          {isFetching ? 'Loading…' : 'Fetch Records'}
        </button>

        {records.length > 0 && (
          <div className="flex rounded-lg border border-slate-200 overflow-hidden">
            <button
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold transition-colors ${view === 'table' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}
              onClick={() => setView('table')}
            >
              <Table2 className="w-3.5 h-3.5" /> Table
            </button>
            <button
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold transition-colors border-l border-slate-200 ${view === 'json' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}
              onClick={() => setView('json')}
            >
              <Braces className="w-3.5 h-3.5" /> JSON
            </button>
          </div>
        )}
      </div>

      {/* Empty state */}
      {!fetchSchema && (
        <EmptyState icon="📊" title="Select a schema and click Fetch" description="Extracted records will appear here" />
      )}

      {fetchSchema && !isFetching && records.length === 0 && (
        <EmptyState
          icon="🔍"
          title={`No records for "${fetchSchema}"`}
          description="Upload and process a document first"
        />
      )}

      {/* Table view */}
      {view === 'table' && records.length > 0 && (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wide w-10">#</th>
                {allKeys.map((k) => (
                  <th key={k} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wide whitespace-nowrap">
                    {k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((row, i) => (
                <tr key={i} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3 text-xs text-slate-300 font-mono">#{i + 1}</td>
                  {allKeys.map((k) => (
                    <td key={k} className="px-4 py-3 text-slate-700 max-w-xs">
                      <span className="block truncate" title={String(row[k] ?? '')}>
                        {row[k] == null ? <span className="text-slate-300">—</span> : String(row[k])}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* JSON view */}
      {view === 'json' && records.length > 0 && (
        <pre className="bg-slate-900 text-green-300 rounded-xl p-5 text-xs overflow-auto font-mono leading-relaxed max-h-[520px]">
          {JSON.stringify(records, null, 2)}
        </pre>
      )}
    </div>
  );
}
