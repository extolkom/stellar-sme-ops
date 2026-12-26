import type { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  label: string;
  value: string;
  sublabel: string;
  icon: LucideIcon;
  accent?: 'slate' | 'indigo' | 'emerald' | 'amber';
  delayMs?: number;
}

const ACCENTS = {
  slate: 'bg-slate-100 text-slate-700',
  indigo: 'bg-indigo-50 text-indigo-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
};

export function KpiCard({
  label,
  value,
  sublabel,
  icon: Icon,
  accent = 'slate',
  delayMs = 0,
}: KpiCardProps) {
  return (
    <div
      style={{ animationDelay: `${delayMs}ms` }}
      className="animate-fade-up group rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_10px_28px_-12px_rgba(15,23,42,0.12)]"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</span>
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${ACCENTS[accent]}`}
        >
          <Icon className="h-4.5 w-4.5" />
        </div>
      </div>
      <div className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
        {value}
      </div>
      <p className="mt-1 text-xs text-slate-500">{sublabel}</p>
    </div>
  );
}
