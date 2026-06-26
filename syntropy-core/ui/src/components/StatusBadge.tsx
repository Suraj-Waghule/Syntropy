import type { FileStatus } from '../lib/api';

const config: Record<FileStatus, { label: string; classes: string; dot: string }> = {
  PENDING:          { label: 'Pending',    classes: 'bg-slate-100 text-slate-600 ring-slate-200',  dot: 'bg-slate-400' },
  PROCESSING:       { label: 'Processing', classes: 'bg-blue-50 text-blue-700 ring-blue-200',      dot: 'bg-blue-500 animate-pulse' },
  COMPLETED:        { label: 'Completed',  classes: 'bg-green-50 text-green-700 ring-green-200',   dot: 'bg-green-500' },
  FAILED:           { label: 'Failed',     classes: 'bg-red-50 text-red-700 ring-red-200',         dot: 'bg-red-500' },
  FAILED_NO_SCHEMA: { label: 'No schema',  classes: 'bg-amber-50 text-amber-700 ring-amber-200',  dot: 'bg-amber-500' },
};

export function StatusBadge({ status }: { status: FileStatus }) {
  const c = config[status] ?? config.PENDING;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ring-1 ${c.classes}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
      {c.label}
    </span>
  );
}
