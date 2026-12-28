import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { EscrowRecord } from '../../types/domain';
import {
  computeFinancialSummary,
  computeMilestoneStatusBreakdown,
  computeMonthlyActivity,
  computeVendorSpend,
  stroopsToChartNumber,
} from '../../lib/analytics';
import { formatStroopsToAmount } from '../../lib/amounts';

interface AnalyticsPanelProps {
  escrows: readonly EscrowRecord[];
  compact?: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  released: '#10b981',
  approved: '#0ea5e9',
  submitted: '#f59e0b',
  pending: '#94a3b8',
  disputed: '#f43f5e',
  refunded: '#fb923c',
};

function formatCompact(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}k`;
  return val.toFixed(0);
}

export function AnalyticsPanel({ escrows, compact = false }: AnalyticsPanelProps) {
  const summary = computeFinancialSummary(escrows);
  const totalMilestones = escrows.reduce((acc, e) => acc + e.milestones.length, 0);
  const settledMilestones = escrows.reduce(
    (acc, e) =>
      acc + e.milestones.filter((m) => m.status === 'released' || m.status === 'refunded').length,
    0
  );
  const completionRate =
    totalMilestones > 0 ? Math.round((settledMilestones / totalMilestones) * 100) : 0;

  const monthlyData = computeMonthlyActivity(escrows).map((item) => ({
    month: item.month,
    Committed: stroopsToChartNumber(item.committedStroops),
    Released: stroopsToChartNumber(item.releasedStroops),
    Refunded: stroopsToChartNumber(item.refundedStroops),
  }));

  const vendorData = computeVendorSpend(escrows);
  const vendorChartData = vendorData.slice(0, 6).map((v) => ({
    name: v.vendorName.length > 16 ? `${v.vendorName.slice(0, 15)}…` : v.vendorName,
    Released: stroopsToChartNumber(v.releasedStroops),
    Locked: stroopsToChartNumber(v.lockedStroops),
  }));

  const statusData = computeMilestoneStatusBreakdown(escrows).map((s) => ({
    name: s.status.charAt(0).toUpperCase() + s.status.slice(1),
    key: s.status,
    value: stroopsToChartNumber(s.amountStroops),
    count: s.count,
    formatted: formatStroopsToAmount(s.amountStroops),
  }));

  if (escrows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <p className="text-sm font-medium text-slate-700">No financial activity yet</p>
        <p className="mt-1 text-xs text-slate-500">
          Create and fund an escrow on Stellar Testnet to populate live cash-flow analytics.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!compact && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              Total Escrow Volume
            </div>
            <div className="mt-2 text-xl font-semibold text-slate-900 tabular-nums">
              {formatStroopsToAmount(summary.totalCommittedStroops)} XLM
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {escrows.length} agreement{escrows.length === 1 ? '' : 's'}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              Currently Locked
            </div>
            <div className="mt-2 text-xl font-semibold text-indigo-700 tabular-nums">
              {formatStroopsToAmount(summary.totalLockedStroops)} XLM
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              Pending: {formatStroopsToAmount(summary.pendingObligationsStroops)} XLM
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              Funds Released
            </div>
            <div className="mt-2 text-xl font-semibold text-emerald-700 tabular-nums">
              {formatStroopsToAmount(summary.totalReleasedStroops)} XLM
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {summary.completedEscrowCount} completed agreement
              {summary.completedEscrowCount === 1 ? '' : 's'}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              Completion Rate
            </div>
            <div className="mt-2 text-xl font-semibold text-slate-900 tabular-nums">
              {completionRate}%
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {settledMilestones} of {totalMilestones} milestones settled
            </div>
          </div>
        </div>
      )}

      <div className={`grid gap-5 ${compact ? 'lg:grid-cols-5' : 'lg:grid-cols-2'}`}>
      {/* Monthly Committed vs Released */}
      <div
        className={`animate-fade-up rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
          compact ? 'lg:col-span-3' : ''
        }`}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Committed vs. Released</h3>
            <p className="text-xs text-slate-500">Monthly milestone cash-flow schedule (XLM)</p>
          </div>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyData} barGap={6}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={formatCompact}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: 'none',
                  borderRadius: '10px',
                  color: '#f8fafc',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="Committed" fill="#cbd5e1" radius={[6, 6, 0, 0]} />
              <Bar dataKey="Released" fill="#10b981" radius={[6, 6, 0, 0]} />
              {!compact && <Bar dataKey="Refunded" fill="#fb923c" radius={[6, 6, 0, 0]} />}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Milestone Status Breakdown */}
      <div
        className={`animate-fade-up rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
          compact ? 'lg:col-span-2' : ''
        }`}
      >
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-900">Milestone Pipeline</h3>
          <p className="text-xs text-slate-500">Obligation value by lifecycle stage</p>
        </div>
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={statusData}
                dataKey="value"
                nameKey="name"
                innerRadius={52}
                outerRadius={78}
                paddingAngle={3}
              >
                {statusData.map((entry) => (
                  <Cell
                    key={entry.key}
                    fill={STATUS_COLORS[entry.key] ?? '#94a3b8'}
                    stroke="none"
                  />
                ))}
              </Pie>
              <Tooltip
                formatter={(val) => [`${Number(val).toLocaleString()} XLM`, 'Value']}
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: 'none',
                  borderRadius: '10px',
                  color: '#f8fafc',
                  fontSize: '12px',
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
          {statusData.map((s) => (
            <div key={s.key} className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: STATUS_COLORS[s.key] ?? '#94a3b8' }}
                />
                {s.name} ({s.count})
              </span>
              <span className="font-medium text-slate-900 tabular-nums">{s.formatted}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Vendor Spending Breakdown (full analytics view) */}
      {!compact && (
        <div className="animate-fade-up rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-2">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Vendor Spending Breakdown</h3>
            <p className="text-xs text-slate-500">Released vs. locked funds across counterparties</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={vendorChartData} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={formatCompact}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={120}
                  tick={{ fontSize: 11, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Released" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Locked" stackId="a" fill="#6366f1" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
