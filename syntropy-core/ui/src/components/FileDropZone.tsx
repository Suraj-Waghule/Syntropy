import { useCallback, useState } from 'react';
import { UploadCloud } from 'lucide-react';

interface Props {
  onFile: (file: File) => void;
  disabled?: boolean;
}

const ACCEPTED = '.pdf,.txt,.md,.docx';
const MAX_MB = 50;

export function FileDropZone({ onFile, disabled }: Props) {
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');

  const handle = useCallback(
    (file: File) => {
      setError('');
      if (file.size > MAX_MB * 1024 * 1024) {
        setError(`File exceeds ${MAX_MB} MB limit.`);
        return;
      }
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!['pdf', 'txt', 'md', 'docx'].includes(ext)) {
        setError('Unsupported file type. Allowed: PDF, DOCX, TXT, MD.');
        return;
      }
      onFile(file);
    },
    [onFile],
  );

  return (
    <div>
      <label
        className={[
          'relative flex flex-col items-center justify-center gap-3',
          'border-2 border-dashed rounded-xl px-6 py-10 cursor-pointer transition-colors',
          over && !disabled
            ? 'border-indigo-400 bg-indigo-50'
            : 'border-slate-200 bg-slate-50 hover:border-indigo-300 hover:bg-indigo-50/50',
          disabled ? 'opacity-50 cursor-not-allowed' : '',
        ].join(' ')}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files[0];
          if (f) handle(f);
        }}
      >
        <input
          type="file"
          accept={ACCEPTED}
          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          disabled={disabled}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handle(f); }}
        />
        <UploadCloud className={`w-9 h-9 ${over ? 'text-indigo-500' : 'text-slate-400'}`} />
        <div className="text-center">
          <p className="text-sm font-semibold text-slate-700">
            Drag &amp; drop or <span className="text-indigo-600">browse</span>
          </p>
          <p className="text-xs text-slate-400 mt-1">PDF, DOCX, TXT, MD · max {MAX_MB} MB</p>
        </div>
      </label>
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
    </div>
  );
}
