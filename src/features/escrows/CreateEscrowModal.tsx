import { useState, type FormEvent } from 'react';
import { Plus, Trash2, X, AlertCircle } from 'lucide-react';
import { formatStroopsToAmount, parseAmountToStroops, sumStroops } from '../../lib/amounts';
import { isValidContractId, isValidPublicKey } from '../../lib/escrowContract';
import { STELLAR_CONFIG } from '../../lib/stellar';

export interface NewEscrowInput {
  title: string;
  description: string;
  vendorName: string;
  vendorAddress: string;
  arbiterAddress: string;
  tokenAddress: string;
  tokenSymbol: string;
  milestones: Array<{
    title: string;
    amountStroops: bigint;
    dueDateIso: string;
  }>;
}

interface CreateEscrowModalProps {
  walletAddress: string | null;
  liveMode: boolean;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (input: NewEscrowInput) => Promise<void>;
}

interface DraftMilestone {
  id: string;
  title: string;
  amount: string;
  dueDate: string;
}

function defaultDueDate(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function CreateEscrowModal({
  walletAddress,
  liveMode,
  submitting,
  onClose,
  onSubmit,
}: CreateEscrowModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [vendorAddress, setVendorAddress] = useState('');
  const [arbiterAddress, setArbiterAddress] = useState('');
  const [tokenAddress, setTokenAddress] = useState(STELLAR_CONFIG.defaultTokenContractId);
  const [tokenSymbol, setTokenSymbol] = useState('XLM');
  const [milestones, setMilestones] = useState<DraftMilestone[]>([
    { id: '1', title: 'Initial Deliverable', amount: '250', dueDate: defaultDueDate(14) },
    { id: '2', title: 'Final Handover', amount: '250', dueDate: defaultDueDate(30) },
  ]);
  const [error, setError] = useState<string | null>(null);

  let computedTotal = 0n;
  let totalValid = true;
  try {
    computedTotal = sumStroops(milestones.map((m) => parseAmountToStroops(m.amount || '0')));
  } catch {
    totalValid = false;
  }

  function addMilestone() {
    setMilestones((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        title: `Milestone ${prev.length + 1}`,
        amount: '100',
        dueDate: defaultDueDate(30 + prev.length * 14),
      },
    ]);
  }

  function removeMilestone(id: string) {
    if (milestones.length <= 1) return;
    setMilestones((prev) => prev.filter((m) => m.id !== id));
  }

  function updateMilestone(id: string, patch: Partial<DraftMilestone>) {
    setMilestones((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Agreement title is required.');
      return;
    }

    const cleanVendor = vendorAddress.trim();
    if (liveMode) {
      if (!walletAddress) {
        setError('Connect your Freighter wallet on Testnet before creating a live escrow.');
        return;
      }
      if (!isValidPublicKey(cleanVendor)) {
        setError('Enter a valid Stellar vendor public key (starts with G).');
        return;
      }
      if (cleanVendor === walletAddress) {
        setError('Buyer and vendor addresses must be different.');
        return;
      }
      if (arbiterAddress.trim() && !isValidPublicKey(arbiterAddress.trim())) {
        setError('Arbiter must be a valid Stellar public key (starts with G).');
        return;
      }
      if (!isValidContractId(tokenAddress.trim())) {
        setError('Enter a valid Testnet SAC/SEP-41 token contract ID (starts with C).');
        return;
      }
    }

    let parsedMilestones: NewEscrowInput['milestones'];
    try {
      parsedMilestones = milestones.map((m) => {
        const amt = parseAmountToStroops(m.amount);
        if (amt <= 0n) {
          throw new Error(`Milestone "${m.title || 'Untitled'}" must have an amount greater than 0.`);
        }
        if (!m.dueDate) {
          throw new Error('Every milestone must have a due date.');
        }
        return {
          title: m.title.trim() || 'Untitled Milestone',
          amountStroops: amt,
          dueDateIso: new Date(`${m.dueDate}T00:00:00Z`).toISOString(),
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid milestone input.');
      return;
    }

    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        vendorName: vendorName.trim() || 'Vendor',
        vendorAddress:
          cleanVendor || 'GSAMPLEVEND9N2P4Q6R8T0W1Y3Z5C7V9B2M4K6L',
        arbiterAddress: arbiterAddress.trim(),
        tokenAddress: tokenAddress.trim() || 'SAMPLE_TOKEN_XLM',
        tokenSymbol: tokenSymbol.trim() || 'XLM',
        milestones: parsedMilestones,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create escrow.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm">
      <div className="animate-fade-up max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-6 py-4 backdrop-blur">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Create Milestone Escrow</h2>
            <p className="text-xs text-slate-500">
              {liveMode
                ? 'Submits a real create_escrow transaction on Stellar Testnet via Freighter.'
                : 'Preview mode — creates a local Sample Preview record (no blockchain transaction).'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Agreement Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Q1 Cloud Infrastructure Migration"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Scope Summary</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief deliverable expectations and approval criteria…"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Vendor Name</label>
              <input
                type="text"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="e.g., Northstar Systems"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Token Symbol
              </label>
              <select
                value={tokenSymbol}
                onChange={(e) => setTokenSymbol(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
              >
                <option value="XLM">XLM (Testnet)</option>
                <option value="USDC">USDC (Testnet)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Vendor Stellar Address {liveMode ? '*' : '(optional in preview)'}
              </label>
              <input
                type="text"
                value={vendorAddress}
                onChange={(e) => setVendorAddress(e.target.value)}
                placeholder="G…"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs focus:border-slate-400 focus:outline-none"
              />
            </div>

            {liveMode && (
              <>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Token Contract ID (SAC / SEP-41 on Testnet) *
                  </label>
                  <input
                    type="text"
                    value={tokenAddress}
                    onChange={(e) => setTokenAddress(e.target.value)}
                    placeholder="C…"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs focus:border-slate-400 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Arbiter Address (optional, for disputes)
                  </label>
                  <input
                    type="text"
                    value={arbiterAddress}
                    onChange={(e) => setArbiterAddress(e.target.value)}
                    placeholder="G… (leave empty for no arbiter)"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs focus:border-slate-400 focus:outline-none"
                  />
                </div>
              </>
            )}
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
                Milestones ({milestones.length})
              </h3>
              <button
                type="button"
                onClick={addMilestone}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Milestone
              </button>
            </div>

            <div className="space-y-2.5">
              {milestones.map((m, idx) => (
                <div
                  key={m.id}
                  className="grid items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <input
                      type="text"
                      value={m.title}
                      onChange={(e) => updateMilestone(m.id, { title: e.target.value })}
                      placeholder={`Milestone ${idx + 1} title`}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="text"
                      value={m.amount}
                      onChange={(e) => updateMilestone(m.id, { amount: e.target.value })}
                      placeholder="Amount"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <input
                      type="date"
                      value={m.dueDate}
                      onChange={(e) => updateMilestone(m.id, { dueDate: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      onClick={() => removeMilestone(m.id)}
                      disabled={milestones.length <= 1}
                      className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            <div>
              <span className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
                Total Commitment
              </span>
              <div className="text-lg font-semibold text-slate-900 tabular-nums">
                {totalValid ? `${formatStroopsToAmount(computedTotal)} ${tokenSymbol}` : 'Invalid'}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !totalValid}
                className="cursor-pointer rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60"
              >
                {submitting
                  ? 'Signing…'
                  : liveMode
                  ? 'Create on Testnet'
                  : 'Add Sample Agreement'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
