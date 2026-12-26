import { useMemo, useState } from 'react';
import { ArrowRight, Plus, Search } from 'lucide-react';
import type { EscrowRecord, EscrowStatus } from '../../types/domain';
import { formatStroopsToAmount } from '../../lib/amounts';
import { shortenAddress } from '../../lib/explorer';
import { StatusBadge } from '../../components/StatusBadge';

interface EscrowListProps {
  escrows: readonly EscrowRecord[];
  walletAddress: string | null;
  onSelect: (escrow: EscrowRecord) => void;
  onCreateNew: () => void;
}

const FILTER_OPTIONS: Array<{ value: 'all' | EscrowStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'created', label: 'Awaiting Funding' },
  { value: 'funded', label: 'Funded' },
  { value: 'disputed', label: 'Disputed' },
  { value: 'completed', label: 'Completed' },
];

export function EscrowList({ escrows, walletAddress, onSelect, onCreateNew }: EscrowListProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EscrowStatus>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return escrows.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        (e.vendorName ?? '').toLowerCase().includes(q) ||
        e.vendorAddress.toLowerCase().includes(q)
      );
    });
  }, [escrows, query, statusFilter]);

  return (
    <div className="animate-fade-up space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search agreement or vendor…"
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  statusFilter === opt.value
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-emerald-500 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            New Escrow
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <p className="text-sm font-medium text-slate-700">No escrow agreements match your view</p>
          <p className="mt-1 text-xs text-slate-500">
            Adjust filters or create a new milestone agreement on Stellar Testnet.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  <th className="px-5 py-3">Agreement</th>
                  <th className="px-4 py-3">Counterparty</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((escrow) => {
                  const pct =
                    escrow.totalAmountStroops > 0n
                      ? Number((escrow.releasedAmountStroops * 100n) / escrow.totalAmountStroops)
                      : 0;
                  const roleTag =
                    walletAddress && escrow.buyerAddress === walletAddress
                      ? 'Buyer'
                      : walletAddress && escrow.vendorAddress === walletAddress
                      ? 'Vendor'
                      : null;

                  return (
                    <tr
                      key={escrow.id}
                      onClick={() => onSelect(escrow)}
                      className="cursor-pointer transition-colors hover:bg-slate-50/90"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{escrow.title}</span>
                          {roleTag && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {roleTag}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <StatusBadge status={escrow.dataSource} />
                          <span className="text-xs text-slate-400">
                            {escrow.milestones.length} milestone
                            {escrow.milestones.length === 1 ? '' : 's'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="text-xs font-medium text-slate-800">
                          {escrow.vendorName || shortenAddress(escrow.vendorAddress)}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {shortenAddress(escrow.vendorAddress)}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="w-32">
                          <div className="flex justify-between text-[11px] text-slate-500">
                            <span>Released</span>
                            <span className="tabular-nums">{pct}%</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right font-semibold text-slate-900 tabular-nums">
                        {formatStroopsToAmount(escrow.totalAmountStroops)}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          {escrow.tokenSymbol}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <StatusBadge status={escrow.status} />
                      </td>
                      <td className="px-4 py-4 text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-emerald-600">
                          Open
                          <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
