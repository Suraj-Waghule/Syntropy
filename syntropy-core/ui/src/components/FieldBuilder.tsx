import { Plus, X } from 'lucide-react';

export interface Field {
  name: string;
  description: string;
}

interface Props {
  fields: Field[];
  onChange: (fields: Field[]) => void;
}

export function FieldBuilder({ fields, onChange }: Props) {
  const add = () => onChange([...fields, { name: '', description: '' }]);
  const update = (i: number, key: keyof Field, value: string) =>
    onChange(fields.map((f, idx) => (idx === i ? { ...f, [key]: value } : f)));
  const remove = (i: number) => onChange(fields.filter((_, idx) => idx !== i));

  return (
    <div className="space-y-2">
      {fields.map((f, i) => (
        <div key={i} className="flex gap-2 items-center">
          <input
            className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
            placeholder="field_name"
            value={f.name}
            onChange={(e) => update(i, 'name', e.target.value)}
          />
          <input
            className="flex-[2] min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
            placeholder="Description for AI extraction"
            value={f.description}
            onChange={(e) => update(i, 'description', e.target.value)}
          />
          <button
            type="button"
            onClick={() => remove(i)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={add}
        className="w-full flex items-center justify-center gap-1.5 py-2 border border-dashed border-slate-300 rounded-lg text-sm text-slate-500 hover:border-indigo-400 hover:text-indigo-600 hover:bg-indigo-50/50 transition-colors"
      >
        <Plus className="w-4 h-4" /> Add field
      </button>
    </div>
  );
}
