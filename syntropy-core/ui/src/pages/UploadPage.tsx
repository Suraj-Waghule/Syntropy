import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { X, FileText } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { FileDropZone } from '../components/FileDropZone';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/EmptyState';
import type { FileItem } from '../lib/api';

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 ** 2).toFixed(1)} MB`;
}

function timeAgo(iso: string) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

const ACTIVE_STATUSES = new Set(['PENDING', 'PROCESSING']);

export function UploadPage() {
  const { api } = useSettings();
  const qc = useQueryClient();

  const [selectedSchema, setSelectedSchema] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: schemas = [] } = useQuery({
    queryKey: ['schemas'],
    queryFn: () => api.listSchemas(),
  });

  const { data: files = [] } = useQuery({
    queryKey: ['files'],
    queryFn: () => api.listFiles(),
    refetchInterval: (query) => {
      const data = query.state.data as FileItem[] | undefined;
      return data?.some((f) => ACTIVE_STATUSES.has(f.status)) ? 3000 : false;
    },
  });

  const hasActive = files.some((f) => ACTIVE_STATUSES.has(f.status));

  const uploadMutation = useMutation({
    mutationFn: () => api.uploadFile(file!),
    onSuccess: (res) => {
      toast.success(`Upload started — file_id: ${res.file_id.slice(0, 8)}…`);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      qc.invalidateQueries({ queryKey: ['files'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const canUpload = !!file && !!selectedSchema && !uploadMutation.isPending;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">

      {/* ── Upload card ── */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
          <span className="w-6 h-6 bg-indigo-100 text-indigo-600 rounded-md flex items-center justify-center text-xs">↑</span>
          Upload Document
        </h2>

        <div className="mb-4">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
            Schema
          </label>
          <select
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
            value={selectedSchema}
            onChange={(e) => setSelectedSchema(e.target.value)}
          >
            <option value="">— select a schema —</option>
            {schemas.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name} ({Object.keys(s.schema_config).length} fields)
              </option>
            ))}
          </select>
          {schemas.length === 0 && (
            <p className="text-xs text-amber-600 mt-1">No schemas yet — create one in the Schemas tab first.</p>
          )}
        </div>

        <FileDropZone onFile={setFile} disabled={!selectedSchema} />

        {file && (
          <div className="mt-3 flex items-center gap-3 px-3 py-2.5 bg-indigo-50 border border-indigo-100 rounded-lg">
            <FileText className="w-5 h-5 text-indigo-500 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800 truncate">{file.name}</p>
              <p className="text-xs text-slate-400">{formatBytes(file.size)}</p>
            </div>
            <button
              onClick={() => { setFile(null); if (inputRef.current) inputRef.current.value = ''; }}
              className="p-1 rounded text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <button
          className="mt-4 w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
          disabled={!canUpload}
          onClick={() => uploadMutation.mutate()}
        >
          {uploadMutation.isPending
            ? <><span className="animate-spin">⏳</span> Uploading…</>
            : 'Upload & Extract'}
        </button>
      </div>

      {/* ── Recent uploads ── */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
          <span className="w-6 h-6 bg-slate-100 text-slate-500 rounded-md flex items-center justify-center text-xs">≡</span>
          Recent Uploads
          {hasActive && (
            <span className="ml-auto inline-flex items-center gap-1 text-xs text-blue-600 font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" /> Live
            </span>
          )}
        </h2>

        {files.length === 0 && (
          <EmptyState icon="📂" title="No uploads yet" description="Upload a document to get started" />
        )}

        {files.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="pb-2 text-left text-xs font-semibold text-slate-400 uppercase tracking-wide">File</th>
                  <th className="pb-2 text-left text-xs font-semibold text-slate-400 uppercase tracking-wide">Status</th>
                  <th className="pb-2 text-left text-xs font-semibold text-slate-400 uppercase tracking-wide">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {files.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 pr-3 max-w-[180px]">
                      <span className="truncate block font-medium text-slate-700" title={f.filename}>{f.filename}</span>
                      <span className="text-xs text-slate-300 font-mono">{f.id.slice(0, 8)}…</span>
                    </td>
                    <td className="py-2.5 pr-3"><StatusBadge status={f.status} /></td>
                    <td className="py-2.5 text-xs text-slate-400 whitespace-nowrap">{timeAgo(f.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
