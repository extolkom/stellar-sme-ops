import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileUp,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
  XCircle,
  Banknote,
  RotateCcw,
} from 'lucide-react';
import type { EscrowRecord, MilestoneRecord } from '../../types/domain';
import { formatStroopsToAmount } from '../../lib/amounts';
import {
  getAccountExplorerUrl,
  getContractExplorerUrl,
  getTxExplorerUrl,
  shortenAddress,
} from '../../lib/explorer';
import { sha256HexFromFile, sha256HexFromText } from '../../lib/crypto';
import { StatusBadge } from '../../components/StatusBadge';

export interface MilestoneActionHandlers {
  onFund: (escrow: EscrowRecord) => Promise<void>;
  onSubmitMilestone: (
    escrow: EscrowRecord,
    milestone: MilestoneRecord,
    evidenceSha256: string,
    evidenceRef: string,
    note: string
  ) => Promise<void>;
  onApprove: (escrow: EscrowRecord, milestone: MilestoneRecord) => Promise<void>;
  onReject: (escrow: EscrowRecord, milestone: MilestoneRecord, reason: string) => Promise<void>;
  onRelease: (escrow: EscrowRecord, milestone: MilestoneRecord) => Promise<void>;
  onApproveAndRelease: (escrow: EscrowRecord, milestone: MilestoneRecord) => Promise<void>;
  onRefund: (escrow: EscrowRecord, milestone: MilestoneRecord) => Promise<void>;
  onRaiseDispute: (escrow: EscrowRecord, milestone: MilestoneRecord) => Promise<void>;
  onResolveDispute: (
    escrow: EscrowRecord,
    milestone: MilestoneRecord,
    releaseToVendor: boolean
  ) => Promise<void>;
  onSyncFromChain: (escrow: EscrowRecord) => Promise<void>;
}

interface EscrowDetailProps {
  escrow: EscrowRecord;
  walletAddress: string | null;
  busyAction: string | null;
  handlers: MilestoneActionHandlers;
  onBack: () => void;
}

export function EscrowDetail({
  escrow,
  walletAddress,
  busyAction,
  handlers,
  onBack,
}: EscrowDetailProps) {
  const [submitModalMilestone, setSubmitModalMilestone] = useState<MilestoneRecord | null>(null);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidenceRef, setEvidenceRef] = useState('');
  const [submissionNote, setSubmissionNote] = useState('');
  const [rejectMilestoneTarget, setRejectMilestoneTarget] = useState<MilestoneRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [hashing, setHashing] = useState(false);

  const lockedStroops =
    escrow.status === 'funded' || escrow.status === 'disputed'
      ? escrow.totalAmountStroops - escrow.releasedAmountStroops - escrow.refundedAmountStroops
      : 0n;

  const releasedPct =
    escrow.totalAmountStroops > 0n
      ? Number((escrow.releasedAmountStroops * 100n) / escrow.totalAmountStroops)
      : 0;
  const refundedPct =
    escrow.totalAmountStroops > 0n
      ? Number((escrow.refundedAmountStroops * 100n) / escrow.totalAmountStroops)
      : 0;

  const isBuyer = !walletAddress || escrow.dataSource === 'sample' || walletAddress === escrow.buyerAddress;
  const isVendor = !walletAddress || escrow.dataSource === 'sample' || walletAddress === escrow.vendorAddress;
  const isArbiter = Boolean(
    escrow.arbiterAddress &&
      (escrow.dataSource === 'sample' || walletAddress === escrow.arbiterAddress)
  );

  async function confirmSubmit() {
    if (!submitModalMilestone) return;
    setHashing(true);
    try {
      const hash = evidenceFile
        ? await sha256HexFromFile(evidenceFile)
        : await sha256HexFromText(evidenceRef.trim() || submissionNote.trim() || `ms-${Date.now()}`);
      const ref = evidenceFile?.name || evidenceRef.trim() || 'submission-note';
      await handlers.onSubmitMilestone(
        escrow,
        submitModalMilestone,
        hash,
        ref,
        submissionNote.trim()
      );
      setSubmitModalMilestone(null);
      setEvidenceFile(null);
      setEvidenceRef('');
      setSubmissionNote('');
    } finally {
      setHashing(false);
    }
  }

  async function confirmReject() {
    if (!rejectMilestoneTarget) return;
    await handlers.onReject(escrow, rejectMilestoneTarget, rejectReason.trim());
    setRejectMilestoneTarget(null);
    setRejectReason('');
  }

  return (
    <div className="animate-fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Escrows
        </button>

        <div className="flex items-center gap-2">
          {escrow.dataSource === 'testnet' && escrow.onChainEscrowId !== null && (
            <button
              type="button"
              onClick={() => handlers.onSyncFromChain(escrow)}
              disabled={busyAction !== null}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'sync' ? 'animate-spin' : ''}`} />
              Sync from Testnet
            </button>
          )}

          {escrow.status === 'created' && isBuyer && (
            <button
              type="button"
              onClick={() => handlers.onFund(escrow)}
              disabled={busyAction !== null}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500 disabled:opacity-60"
            >
              <Banknote className="h-4 w-4" />
              {busyAction === 'fund' ? 'Funding…' : `Fund ${formatStroopsToAmount(escrow.totalAmountStroops)} ${escrow.tokenSymbol}`}
            </button>
          )}
        </div>
      </div>

      {/* Header card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={escrow.status} />
              <StatusBadge status={escrow.dataSource} />
              {escrow.onChainEscrowId !== null && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                  On-chain #{escrow.onChainEscrowId.toString()}
                </span>
              )}
            </div>
            <h2 className="mt-2.5 text-xl font-semibold tracking-tight text-slate-900">
              {escrow.title}
            </h2>
            {escrow.description && (
              <p className="mt-1 text-sm text-slate-500">{escrow.description}</p>
            )}
          </div>

          <div className="text-right">
            <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              Total Commitment
            </div>
            <div className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
              {formatStroopsToAmount(escrow.totalAmountStroops)}{' '}
              <span className="text-sm font-medium text-slate-500">{escrow.tokenSymbol}</span>
            </div>
          </div>
        </div>

        {/* Balance conservation bar */}
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-medium">Balance Conservation</span>
            <div className="flex flex-wrap gap-4 tabular-nums">
              <span className="text-emerald-700">
                Released: <strong>{formatStroopsToAmount(escrow.releasedAmountStroops)}</strong>
              </span>
              <span className="text-indigo-700">
                Locked: <strong>{formatStroopsToAmount(lockedStroops > 0n ? lockedStroops : 0n)}</strong>
              </span>
              {escrow.refundedAmountStroops > 0n && (
                <span className="text-orange-700">
                  Refunded: <strong>{formatStroopsToAmount(escrow.refundedAmountStroops)}</strong>
                </span>
              )}
            </div>
          </div>
          <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${releasedPct}%` }}
            />
            <div
              className="h-full bg-orange-400 transition-all duration-500"
              style={{ width: `${refundedPct}%` }}
            />
          </div>
        </div>

        {/* Parties & contract links */}
        <div className="mt-6 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">Buyer</div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-xs text-slate-800">
              {shortenAddress(escrow.buyerAddress)}
              {escrow.dataSource === 'testnet' && (
                <a
                  href={getAccountExplorerUrl(escrow.buyerAddress)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">
              Vendor {escrow.vendorName ? `· ${escrow.vendorName}` : ''}
            </div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-xs text-slate-800">
              {shortenAddress(escrow.vendorAddress)}
              {escrow.dataSource === 'testnet' && (
                <a
                  href={getAccountExplorerUrl(escrow.vendorAddress)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">Contract / Ref</div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-xs text-slate-800">
              {shortenAddress(escrow.contractId)}
              {escrow.dataSource === 'testnet' && (
                <a
                  href={getContractExplorerUrl(escrow.contractId)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Milestones Timeline */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">
          Milestone Schedule ({escrow.milestones.length})
        </h3>

        <div className="space-y-3">
          {escrow.milestones.map((m) => {
            const busyKey = `ms-${m.onChainIndex}`;
            const isBusy = busyAction === busyKey;
            const funded = escrow.status === 'funded' || escrow.status === 'disputed';
            const canSubmit = funded && m.status === 'pending' && isVendor;
            const canReview = funded && m.status === 'submitted' && isBuyer;
            const canRelease = funded && m.status === 'approved' && isBuyer;
            const dueDate = new Date(m.dueDate);
            const pastDue = Date.now() >= dueDate.getTime();
            const buyerCanRefund = isBuyer && m.status === 'pending' && pastDue;
            const vendorCanRefund =
              isVendor && (m.status === 'pending' || m.status === 'submitted');
            const canRefund = funded && (buyerCanRefund || vendorCanRefund);

            return (
              <div
                key={m.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:border-slate-300"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        m.status === 'released'
                          ? 'bg-emerald-100 text-emerald-700'
                          : m.status === 'approved'
                          ? 'bg-sky-100 text-sky-700'
                          : m.status === 'submitted'
                          ? 'bg-amber-100 text-amber-700'
                          : m.status === 'disputed'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {m.onChainIndex + 1}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-semibold text-slate-900">{m.title}</h4>
                        <StatusBadge status={m.status} />
                        {m.rejectionCount > 0 && (
                          <span className="text-[11px] text-rose-600">
                            Revised ({m.rejectionCount})
                          </span>
                        )}
                      </div>
                      {m.description && (
                        <p className="mt-1 text-xs text-slate-500">{m.description}</p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                        <span>Due: {dueDate.toLocaleDateString()}</span>
                        {m.evidenceSha256 && (
                          <span className="font-mono text-slate-600">
                            SHA-256: {m.evidenceSha256.slice(0, 12)}…
                          </span>
                        )}
                        {m.evidenceStoragePath && (
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <FileUp className="h-3 w-3" />
                            {m.evidenceStoragePath}
                          </span>
                        )}
                        {m.lastTxHash && (
                          <a
                            href={getTxExplorerUrl(m.lastTxHash)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-emerald-700 hover:underline"
                          >
                            tx {m.lastTxHash.slice(0, 8)}…
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      {m.submissionNote && (
                        <p className="mt-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                          <span className="font-medium text-slate-700">Vendor note:</span>{' '}
                          {m.submissionNote}
                        </p>
                      )}
                      {m.rejectionReason && (
                        <p className="mt-2 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
                          <span className="font-medium">Revision requested:</span>{' '}
                          {m.rejectionReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="text-base font-semibold text-slate-900 tabular-nums">
                      {formatStroopsToAmount(m.amountStroops)}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        {escrow.tokenSymbol}
                      </span>
                    </div>

                    <div className="flex flex-wrap justify-end gap-2">
                      {canSubmit && (
                        <button
                          type="button"
                          onClick={() => setSubmitModalMilestone(m)}
                          disabled={busyAction !== null}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Submit Deliverable
                        </button>
                      )}

                      {canReview && (
                        <>
                          <button
                            type="button"
                            onClick={() => setRejectMilestoneTarget(m)}
                            disabled={busyAction !== null}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => handlers.onApprove(escrow, m)}
                            disabled={busyAction !== null}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-60"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {isBusy ? 'Working…' : 'Approve'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handlers.onApproveAndRelease(escrow, m)}
                            disabled={busyAction !== null}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            Approve &amp; Release
                          </button>
                        </>
                      )}

                      {canRelease && (
                        <button
                          type="button"
                          onClick={() => handlers.onRelease(escrow, m)}
                          disabled={busyAction !== null}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                        >
                          <Banknote className="h-3.5 w-3.5" />
                          {isBusy ? 'Releasing…' : 'Release Payment'}
                        </button>
                      )}

                      {canRefund && (
                        <button
                          type="button"
                          onClick={() => handlers.onRefund(escrow, m)}
                          disabled={busyAction !== null}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Refund
                        </button>
                      )}

                      {funded &&
                        escrow.arbiterAddress &&
                        (isBuyer || isVendor) &&
                        (m.status === 'pending' ||
                          m.status === 'submitted' ||
                          m.status === 'approved') && (
                          <button
                            type="button"
                            onClick={() => handlers.onRaiseDispute(escrow, m)}
                            disabled={busyAction !== null}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Dispute
                          </button>
                        )}

                      {m.status === 'disputed' && (
                        isArbiter ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handlers.onResolveDispute(escrow, m, false)}
                              disabled={busyAction !== null}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100 disabled:opacity-60"
                            >
                              Refund Buyer
                            </button>
                            <button
                              type="button"
                              onClick={() => handlers.onResolveDispute(escrow, m, true)}
                              disabled={busyAction !== null}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                            >
                              Release to Vendor
                            </button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-600">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Awaiting arbiter
                          </span>
                        )
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Submit Deliverable Modal */}
      {submitModalMilestone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm">
          <div className="animate-fade-up w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-900">Submit Milestone Evidence</h3>
            <p className="mt-1 text-xs text-slate-500">
              Your file stays off-chain. Only its SHA-256 hash and short reference are anchored on
              Soroban.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Deliverable File (optional — hashed locally)
                </label>
                <input
                  type="file"
                  onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-slate-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Reference / Invoice ID
                </label>
                <input
                  type="text"
                  value={evidenceRef}
                  onChange={(e) => setEvidenceRef(e.target.value)}
                  placeholder="e.g., INV-2026-042 or PR #18"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Note</label>
                <textarea
                  rows={2}
                  value={submissionNote}
                  onChange={(e) => setSubmissionNote(e.target.value)}
                  placeholder="Summarize completed deliverables…"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSubmitModalMilestone(null)}
                className="cursor-pointer rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmSubmit}
                disabled={hashing || busyAction !== null}
                className="cursor-pointer rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {hashing ? 'Hashing…' : 'Hash & Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectMilestoneTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm">
          <div className="animate-fade-up w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-900">Request Milestone Revision</h3>
            <p className="mt-1 text-xs text-slate-500">
              Returns the milestone to Pending so the vendor can resubmit updated evidence.
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Explain what needs adjustment…"
              className="mt-4 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectMilestoneTarget(null)}
                className="cursor-pointer rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmReject}
                disabled={busyAction !== null}
                className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
