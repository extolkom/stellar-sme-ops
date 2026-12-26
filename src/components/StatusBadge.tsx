import type { EscrowStatus, MilestoneStatus, DataSource } from '../types/domain';

type BadgeVariant = EscrowStatus | MilestoneStatus | DataSource;

const STYLES: Record<BadgeVariant, string> = {
  // Escrow statuses
  draft: 'bg-slate-100 text-slate-600 border-slate-200',
  created: 'bg-sky-50 text-sky-700 border-sky-200',
  funded: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  disputed: 'bg-rose-50 text-rose-700 border-rose-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  closed: 'bg-slate-100 text-slate-700 border-slate-200',
  // Milestone statuses
  pending: 'bg-slate-100 text-slate-600 border-slate-200',
  submitted: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-sky-50 text-sky-700 border-sky-200',
  released: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  refunded: 'bg-orange-50 text-orange-700 border-orange-200',
  // Data sources
  testnet: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  sample: 'bg-amber-50 text-amber-700 border-amber-200',
};

const LABELS: Record<BadgeVariant, string> = {
  draft: 'Draft',
  created: 'Awaiting Funding',
  funded: 'Funded',
  disputed: 'Disputed',
  completed: 'Completed',
  closed: 'Closed',
  pending: 'Pending',
  submitted: 'In Review',
  approved: 'Approved',
  released: 'Released',
  refunded: 'Refunded',
  testnet: 'Testnet On-Chain',
  sample: 'Sample Preview',
};

export function StatusBadge({ status }: { status: BadgeVariant }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap ${STYLES[status]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {LABELS[status]}
    </span>
  );
}
