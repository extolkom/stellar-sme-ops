import { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  LayoutDashboard,
  Lock,
  Plus,
  ShieldCheck,
  Wallet,
  X,
  AlertTriangle,
} from 'lucide-react';
import { STELLAR_CONFIG } from './lib/stellar';
import { formatStroopsToAmount } from './lib/amounts';
import { computeFinancialSummary } from './lib/analytics';
import {
  connectFreighter,
  WalletConnectionError,
  type WalletSession,
} from './lib/freighter';
import {
  approveAndReleaseOnChain,
  approveMilestoneOnChain,
  createEscrowOnChain,
  fetchAllEscrowsFromChain,
  fetchEscrowFromChain,
  fundEscrowOnChain,
  isValidContractId,
  raiseDisputeOnChain,
  refundMilestoneOnChain,
  rejectMilestoneOnChain,
  releaseMilestoneOnChain,
  resolveDisputeOnChain,
  submitMilestoneOnChain,
} from './lib/escrowContract';
import { getContractExplorerUrl, getTxExplorerUrl, shortenAddress } from './lib/explorer';
import { SAMPLE_ACTIVITY, SAMPLE_ESCROWS } from './data/sampleData';
import type { ActivityEvent, EscrowRecord, MilestoneRecord } from './types/domain';
import { KpiCard } from './components/KpiCard';
import { StatusBadge } from './components/StatusBadge';
import { WalletButton } from './components/WalletButton';
import { AnalyticsPanel } from './features/analytics/AnalyticsPanel';
import { EscrowList } from './features/escrows/EscrowList';
import { CreateEscrowModal, type NewEscrowInput } from './features/escrows/CreateEscrowModal';
import { EscrowDetail, type MilestoneActionHandlers } from './features/escrows/EscrowDetail';

type NavTab = 'overview' | 'escrows' | 'analytics';

interface ToastState {
  tone: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
  txHash?: string;
}

const ACTIVITY_LABELS: Record<ActivityEvent['type'], string> = {
  escrow_created: 'Created escrow',
  escrow_funded: 'Funded escrow',
  milestone_submitted: 'Submitted deliverable',
  milestone_approved: 'Approved milestone',
  milestone_rejected: 'Requested revision',
  milestone_released: 'Released payment',
  milestone_refunded: 'Refunded milestone',
  dispute_raised: 'Raised dispute',
};

export function App() {
  const contractConfigured = isValidContractId(STELLAR_CONFIG.escrowContractId);

  const [tab, setTab] = useState<NavTab>('overview');
  const [dataMode, setDataMode] = useState<'sample' | 'live'>(
    contractConfigured ? 'live' : 'sample'
  );
  const [wallet, setWallet] = useState<WalletSession | null>(null);
  const [connecting, setConnecting] = useState(false);

  const [sampleEscrows, setSampleEscrows] = useState<EscrowRecord[]>(SAMPLE_ESCROWS);
  const [sampleActivity, setSampleActivity] = useState<ActivityEvent[]>(SAMPLE_ACTIVITY);
  const [liveEscrows, setLiveEscrows] = useState<EscrowRecord[]>([]);
  const [liveActivity, setLiveActivity] = useState<ActivityEvent[]>([]);

  const [selectedEscrowId, setSelectedEscrowId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const activeEscrows = dataMode === 'live' ? liveEscrows : sampleEscrows;
  const activeActivity = dataMode === 'live' ? liveActivity : sampleActivity;
  const selectedEscrow = useMemo(
    () => activeEscrows.find((e) => e.id === selectedEscrowId) ?? null,
    [activeEscrows, selectedEscrowId]
  );

  const summary = useMemo(() => computeFinancialSummary(activeEscrows), [activeEscrows]);

  function notify(next: ToastState) {
    setToast(next);
  }

  async function loadLiveEscrows(sourceAddress: string) {
    if (!contractConfigured) return;
    try {
      const onChain = await fetchAllEscrowsFromChain(sourceAddress);
      setLiveEscrows((prev) => {
        const metaById = new Map(prev.map((e) => [e.id, e]));
        return onChain.map((e) => {
          const existing = metaById.get(e.id);
          if (!existing) return e;
          return {
            ...e,
            title: existing.title,
            description: existing.description,
            vendorName: existing.vendorName,
            milestones: e.milestones.map((m, idx) => ({
              ...m,
              title: existing.milestones[idx]?.title ?? m.title,
              submissionNote: existing.milestones[idx]?.submissionNote ?? m.submissionNote,
              rejectionReason: existing.milestones[idx]?.rejectionReason ?? m.rejectionReason,
            })),
          };
        });
      });
    } catch {
      // Keep UI responsive if RPC read fails transiently
    }
  }

  async function handleConnectWallet() {
    setConnecting(true);
    try {
      const session = await connectFreighter();
      setWallet(session);
      notify({
        tone: session.isTestnet ? 'success' : 'error',
        title: session.isTestnet ? 'Freighter connected on Testnet' : 'Switch Freighter to Testnet',
        detail: shortenAddress(session.address, 8, 6),
      });
      if (session.isTestnet) {
        await loadLiveEscrows(session.address);
      }
    } catch (err) {
      if (err instanceof WalletConnectionError) {
        if (err.code === 'cancelled') {
          notify({
            tone: 'info',
            title: 'Wallet connection cancelled.',
            detail: 'You can continue exploring or connect Freighter anytime.',
          });
          return;
        }
        if (err.code === 'unavailable') {
          notify({
            tone: 'info',
            title: 'Freighter extension not found',
            detail: err.message,
          });
          return;
        }
        if (err.code === 'network_mismatch') {
          notify({
            tone: 'info',
            title: 'Switch Freighter to Testnet',
            detail: err.message,
          });
          return;
        }
      }
      notify({
        tone: 'error',
        title: 'Unable to connect wallet',
        detail: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setConnecting(false);
    }
  }

  function handleDisconnectWallet() {
    setWallet(null);
    notify({ tone: 'info', title: 'Wallet disconnected' });
  }

  function recordActivity(event: Omit<ActivityEvent, 'id' | 'occurredAt'>) {
    const entry: ActivityEvent = {
      ...event,
      id: `act-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      occurredAt: new Date().toISOString(),
    };
    if (event.dataSource === 'testnet') {
      setLiveActivity((prev) => [entry, ...prev]);
    } else {
      setSampleActivity((prev) => [entry, ...prev]);
    }
  }

  function updateEscrowList(
    dataSource: 'testnet' | 'sample',
    updater: (prev: EscrowRecord[]) => EscrowRecord[]
  ) {
    if (dataSource === 'testnet') {
      setLiveEscrows(updater);
    } else {
      setSampleEscrows(updater);
    }
  }

  async function handleCreateEscrow(input: NewEscrowInput) {
    setBusyAction('create');
    try {
      const totalStroops = input.milestones.reduce((acc, m) => acc + m.amountStroops, 0n);

      if (dataMode === 'live') {
        if (!wallet || !wallet.isTestnet) {
          throw new Error('Connect Freighter on Stellar Testnet first.');
        }
        const tx = await createEscrowOnChain({
          buyer: wallet.address,
          vendor: input.vendorAddress,
          arbiter: input.arbiterAddress || null,
          tokenAddress: input.tokenAddress,
          milestoneAmountsStroops: input.milestones.map((m) => m.amountStroops),
          milestoneDueTimestamps: input.milestones.map((m) =>
            BigInt(Math.floor(Date.parse(m.dueDateIso) / 1000))
          ),
        });
        const newId = `chain-${tx.returnValue.toString()}`;
        const record: EscrowRecord = {
          id: newId,
          organizationId: 'live-testnet',
          contractId: STELLAR_CONFIG.escrowContractId,
          onChainEscrowId: BigInt(tx.returnValue),
          title: input.title,
          description: input.description || null,
          vendorName: input.vendorName,
          buyerAddress: wallet.address,
          vendorAddress: input.vendorAddress,
          arbiterAddress: input.arbiterAddress || null,
          tokenAddress: input.tokenAddress,
          tokenSymbol: input.tokenSymbol,
          totalAmountStroops: totalStroops,
          releasedAmountStroops: 0n,
          refundedAmountStroops: 0n,
          status: 'created',
          dataSource: 'testnet',
          txHashCreate: tx.txHash,
          milestones: input.milestones.map((m, idx) => ({
            id: `${newId}-${idx}`,
            escrowId: newId,
            onChainIndex: idx,
            title: m.title,
            description: null,
            amountStroops: m.amountStroops,
            dueDate: m.dueDateIso,
            status: 'pending',
            evidenceSha256: null,
            evidenceStoragePath: null,
            rejectionCount: 0,
          })),
        };
        setLiveEscrows((prev) => [record, ...prev]);
        recordActivity({
          escrowId: newId,
          escrowTitle: record.title,
          type: 'escrow_created',
          actorAddress: wallet.address,
          amountStroops: totalStroops,
          tokenSymbol: input.tokenSymbol,
          txHash: tx.txHash,
          dataSource: 'testnet',
        });
        setSelectedEscrowId(newId);
        setTab('escrows');
        notify({
          tone: 'success',
          title: `Escrow #${tx.returnValue.toString()} created on Testnet`,
          txHash: tx.txHash,
        });
        return;
      }

      // Explicitly labelled Sample Preview mode (no blockchain claim)
      const newId = `sample-${Date.now()}`;
      const record: EscrowRecord = {
        id: newId,
        organizationId: 'sample-org',
        contractId: 'SAMPLE_PREVIEW_NOT_DEPLOYED',
        onChainEscrowId: null,
        title: input.title,
        description: input.description || null,
        vendorName: input.vendorName,
        buyerAddress: wallet?.address || 'GSAMPLEBUYER7X2K9PQ4M8R1T5W3Y6Z0N2C4V8B6D',
        vendorAddress: input.vendorAddress,
        arbiterAddress: input.arbiterAddress || null,
        tokenAddress: input.tokenAddress,
        tokenSymbol: input.tokenSymbol,
        totalAmountStroops: totalStroops,
        releasedAmountStroops: 0n,
        refundedAmountStroops: 0n,
        status: 'created',
        dataSource: 'sample',
        milestones: input.milestones.map((m, idx) => ({
          id: `${newId}-${idx}`,
          escrowId: newId,
          onChainIndex: idx,
          title: m.title,
          description: null,
          amountStroops: m.amountStroops,
          dueDate: m.dueDateIso,
          status: 'pending',
          evidenceSha256: null,
          evidenceStoragePath: null,
          rejectionCount: 0,
        })),
      };
      setSampleEscrows((prev) => [record, ...prev]);
      recordActivity({
        escrowId: newId,
        escrowTitle: record.title,
        type: 'escrow_created',
        actorAddress: record.buyerAddress,
        amountStroops: totalStroops,
        tokenSymbol: input.tokenSymbol,
        dataSource: 'sample',
      });
      setSelectedEscrowId(newId);
      setTab('escrows');
      notify({
        tone: 'info',
        title: 'Sample Preview agreement added',
        detail: 'Not submitted on-chain. Switch to Live Testnet once contract ID is deployed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  const handlers: MilestoneActionHandlers = {
    async onFund(escrow) {
      setBusyAction('fund');
      try {
        let txHash: string | undefined;
        if (escrow.dataSource === 'testnet') {
          if (!wallet || escrow.onChainEscrowId === null) {
            throw new Error('Connect Freighter wallet on Testnet to fund this escrow.');
          }
          const res = await fundEscrowOnChain(wallet.address, escrow.onChainEscrowId);
          txHash = res.txHash;
        }
        updateEscrowList(escrow.dataSource, (prev) =>
          prev.map((e) =>
            e.id === escrow.id ? { ...e, status: 'funded', txHashFund: txHash ?? e.txHashFund } : e
          )
        );
        recordActivity({
          escrowId: escrow.id,
          escrowTitle: escrow.title,
          type: 'escrow_funded',
          actorAddress: wallet?.address ?? escrow.buyerAddress,
          amountStroops: escrow.totalAmountStroops,
          tokenSymbol: escrow.tokenSymbol,
          txHash,
          dataSource: escrow.dataSource,
        });
        notify({
          tone: 'success',
          title: escrow.dataSource === 'testnet' ? 'Escrow funded on Testnet' : 'Sample escrow funded',
          txHash,
        });
      } catch (err) {
        notify({
          tone: 'error',
          title: 'Funding failed',
          detail: err instanceof Error ? err.message : 'Transaction failed.',
        });
      } finally {
        setBusyAction(null);
      }
    },

    async onSubmitMilestone(escrow, milestone, evidenceSha256, evidenceRef, note) {
      setBusyAction(`ms-${milestone.onChainIndex}`);
      try {
        let txHash: string | undefined;
        if (escrow.dataSource === 'testnet') {
          if (!wallet || escrow.onChainEscrowId === null) {
            throw new Error('Connect Freighter as vendor to submit on Testnet.');
          }
          const res = await submitMilestoneOnChain({
            vendor: wallet.address,
            escrowId: escrow.onChainEscrowId,
            milestoneIndex: milestone.onChainIndex,
            evidenceSha256Hex: evidenceSha256,
            evidenceUri: evidenceRef,
          });
          txHash = res.txHash;
        }
        updateEscrowList(escrow.dataSource, (prev) =>
          prev.map((e) =>
            e.id !== escrow.id
              ? e
              : {
                  ...e,
                  milestones: e.milestones.map((m) =>
                    m.id === milestone.id
                      ? {
                          ...m,
                          status: 'submitted',
                          evidenceSha256,
                          evidenceStoragePath: evidenceRef,
                          submissionNote: note || m.submissionNote,
                          lastTxHash: txHash ?? m.lastTxHash,
                        }
                      : m
                  ),
                }
          )
        );
        recordActivity({
          escrowId: escrow.id,
          escrowTitle: escrow.title,
          type: 'milestone_submitted',
          actorAddress: wallet?.address ?? escrow.vendorAddress,
          amountStroops: milestone.amountStroops,
          tokenSymbol: escrow.tokenSymbol,
          txHash,
          dataSource: escrow.dataSource,
        });
        notify({
          tone: 'success',
          title: 'Milestone deliverable submitted',
          detail: `SHA-256 ${evidenceSha256.slice(0, 12)}…`,
          txHash,
        });
      } catch (err) {
        notify({
          tone: 'error',
          title: 'Submission failed',
          detail: err instanceof Error ? err.message : 'Transaction failed.',
        });
      } finally {
        setBusyAction(null);
      }
    },

    async onApprove(escrow, milestone) {
      setBusyAction(`ms-${milestone.onChainIndex}`);
      try {
        let txHash: string | undefined;
        if (escrow.dataSource === 'testnet') {
          if (!wallet || escrow.onChainEscrowId === null) {
            throw new Error('Connect Freighter as buyer to approve on Testnet.');
          }
          const res = await approveMilestoneOnChain(
            wallet.address,
            escrow.onChainEscrowId,
            milestone.onChainIndex
          );
          txHash = res.txHash;
        }
        updateEscrowList(escrow.dataSource, (prev) =>
          prev.map((e) =>
            e.id !== escrow.id
              ? e
              : {
                  ...e,
                  milestones: e.milestones.map((m) =>
                    m.id === milestone.id
                      ? { ...m, status: 'approved', lastTxHash: txHash ?? m.lastTxHash }
                      : m
                  ),
                }
          )
        );
        recordActivity({
          escrowId: escrow.id,
          escrowTitle: escrow.title,
          type: 'milestone_approved',
          actorAddress: wallet?.address ?? escrow.buyerAddress,
          amountStroops: milestone.amountStroops,
          tokenSymbol: escrow.tokenSymbol,
          txHash,
          dataSource: escrow.dataSource,
        });
        notify({ tone: 'success', title: 'Milestone approved', txHash });
      } catch (err) {
        notify({
          tone: 'error',
          title: 'Approval failed',
          detail: err instanceof Error ? err.message : 'Transaction failed.',
        });
      } finally {
        setBusyAction(null);
      }
    },

    async onReject(escrow, milestone, reason) {
      setBusyAction(`ms-${milestone.onChainIndex}`);
      try {
        let txHash: string | undefined;
        if (escrow.dataSource === 'testnet') {
          if (!wallet || escrow.onChainEscrowId === null) {
            throw new Error('Connect Freighter as buyer to reject on Testnet.');
          }
          const res = await rejectMilestoneOnChain(
            wallet.address,
            escrow.onChainEscrowId,
            milestone.onChainIndex
          );
          txHash = res.txHash;
        }
        updateEscrowList(escrow.dataSource, (prev) =>
          prev.map((e) =>
            e.id !== escrow.id
              ? e
              : {
                  ...e,
                  milestones: e.milestones.map((m) =>
                    m.id === milestone.id
                      ? {
                          ...m,
                          status: 'pending',
                          rejectionCount: m.rejectionCount + 1,
                          rejectionReason: reason || 'Revision requested',
                          lastTxHash: txHash ?? m.lastTxHash,
                        }
                      : m
                  ),
                }
          )
        );
        recordActivity({
          escrowId: escrow.id,
          escrowTitle: escrow.title,
          type: 'milestone_rejected',
          actorAddress: wallet?.address ?? escrow.buyerAddress,
          amountStroops: milestone.amountStroops,
          tokenSymbol: escrow.tokenSymbol,
          txHash,
          dataSource: escrow.dataSource,
        });
        notify({ tone: 'info', title: 'Revision requested', txHash });
      } catch (err) {
        notify({
          tone: 'error',
          title: 'Rejection failed',
          detail: err instanceof Error ? err.message : 'Transaction failed.',
        });
      } finally {
        setBusyAction(null);
      }
    },

    async onRelease(escrow, milestone) {
      await settleMilestone(escrow, milestone, false);
    },

    async onApproveAndRelease(escrow, milestone) {
      await settleMilestone(escrow, milestone, true);
    },

    async onRefund(escrow, milestone) {
      setBusyAction(`ms-${milestone.onChainIndex}`);
      try {
        let txHash: string | undefined;
        if (escrow.dataSource === 'testnet') {
          if (!wallet || escrow.onChainEscrowId === null) {
            throw new Error('Connect Freighter wallet to refund on Testnet.');
          }
          const res = await refundMilestoneOnChain(
            wallet.address,
            escrow.onChainEscrowId,
            milestone.onChainIndex
          );
          txHash = res.txHash;
        }
        updateEscrowList(escrow.dataSource, (prev) =>
          prev.map((e) => {
            if (e.id !== escrow.id) return e;
            const nextMilestones: MilestoneRecord[] = e.milestones.map((m) =>
              m.id === milestone.id
                ? {
                    ...m,
                    status: 'refunded',
                    settledAt: new Date().toISOString(),
                    lastTxHash: txHash ?? m.lastTxHash,
                  }
                : m
            );
            const allSettled = nextMilestones.every(
              (m) => m.status === 'released' || m.status === 'refunded'
            );
            return {
              ...e,
              refundedAmountStroops: e.refundedAmountStroops + milestone.amountStroops,
              status: allSettled ? 'closed' : e.status,
              milestones: nextMilestones,
            };
          })
        );
        recordActivity({
          escrowId: escrow.id,
          escrowTitle: escrow.title,
          type: 'milestone_refunded',
          actorAddress: wallet?.address ?? escrow.buyerAddress,
          amountStroops: milestone.amountStroops,
          tokenSymbol: escrow.tokenSymbol,
          txHash,
          dataSource: escrow.dataSource,
        });
        notify({ tone: 'info', title: 'Milestone refunded', txHash });
      } catch (err) {
        notify({
          tone: 'error',
          title: 'Refund failed',
          detail: err instanceof Error ? err.message : 'Transaction failed.',
        });
      } finally {
        setBusyAction(null);
      }
    },

    async onRaiseDispute(escrow, milestone) {
      setBusyAction(`ms-${milestone.onChainIndex}`);
      try {
        let txHash: string | undefined;
        if (escrow.dataSource === 'testnet') {
          if (!wallet || escrow.onChainEscrowId === null) {
            throw new Error('Connect Freighter wallet to raise a dispute on Testnet.');
          }
          const res = await raiseDisputeOnChain(
            wallet.address,
            escrow.onChainEscrowId,
            milestone.onChainIndex
          );
          txHash = res.txHash;
        }
        updateEscrowList(escrow.dataSource, (prev) =>
          prev.map((e) =>
            e.id !== escrow.id
              ? e
              : {
                  ...e,
                  status: 'disputed',
                  milestones: e.milestones.map((m) =>
                    m.id === milestone.id
                      ? { ...m, status: 'disputed', lastTxHash: txHash ?? m.lastTxHash }
                      : m
                  ),
                }
          )
        );
        recordActivity({
          escrowId: escrow.id,
          escrowTitle: escrow.title,
          type: 'dispute_raised',
          actorAddress: wallet?.address ?? escrow.buyerAddress,
          amountStroops: milestone.amountStroops,
          tokenSymbol: escrow.tokenSymbol,
          txHash,
          dataSource: escrow.dataSource,
        });
        notify({ tone: 'info', title: 'Dispute raised — awaiting arbiter resolution', txHash });
      } catch (err) {
        notify({
          tone: 'error',
          title: 'Dispute failed',
          detail: err instanceof Error ? err.message : 'Transaction failed.',
        });
      } finally {
        setBusyAction(null);
      }
    },

    async onResolveDispute(escrow, milestone, releaseToVendor) {
      setBusyAction(`ms-${milestone.onChainIndex}`);
      try {
        let txHash: string | undefined;
        if (escrow.dataSource === 'testnet') {
          if (!wallet || escrow.onChainEscrowId === null) {
            throw new Error('Connect the arbiter Freighter wallet to resolve this dispute.');
          }
          const res = await resolveDisputeOnChain(
            wallet.address,
            escrow.onChainEscrowId,
            milestone.onChainIndex,
            releaseToVendor
          );
          txHash = res.txHash;
        }
        updateEscrowList(escrow.dataSource, (prev) =>
          prev.map((e) => {
            if (e.id !== escrow.id) return e;
            const nextMilestones: MilestoneRecord[] = e.milestones.map((m) =>
              m.id === milestone.id
                ? {
                    ...m,
                    status: releaseToVendor ? 'released' : 'refunded',
                    settledAt: new Date().toISOString(),
                    lastTxHash: txHash ?? m.lastTxHash,
                  }
                : m
            );
            const allSettled = nextMilestones.every(
              (m) => m.status === 'released' || m.status === 'refunded'
            );
            const allReleased = nextMilestones.every((m) => m.status === 'released');
            const anyDisputed = nextMilestones.some((m) => m.status === 'disputed');
            return {
              ...e,
              releasedAmountStroops: releaseToVendor
                ? e.releasedAmountStroops + milestone.amountStroops
                : e.releasedAmountStroops,
              refundedAmountStroops: !releaseToVendor
                ? e.refundedAmountStroops + milestone.amountStroops
                : e.refundedAmountStroops,
              status: allSettled
                ? allReleased
                  ? 'completed'
                  : 'closed'
                : anyDisputed
                ? 'disputed'
                : 'funded',
              milestones: nextMilestones,
            };
          })
        );
        recordActivity({
          escrowId: escrow.id,
          escrowTitle: escrow.title,
          type: releaseToVendor ? 'milestone_released' : 'milestone_refunded',
          actorAddress: wallet?.address ?? escrow.arbiterAddress ?? escrow.buyerAddress,
          amountStroops: milestone.amountStroops,
          tokenSymbol: escrow.tokenSymbol,
          txHash,
          dataSource: escrow.dataSource,
        });
        notify({
          tone: 'success',
          title: releaseToVendor
            ? 'Dispute resolved — released to vendor'
            : 'Dispute resolved — refunded to buyer',
          txHash,
        });
      } catch (err) {
        notify({
          tone: 'error',
          title: 'Dispute resolution failed',
          detail: err instanceof Error ? err.message : 'Transaction failed.',
        });
      } finally {
        setBusyAction(null);
      }
    },

    async onSyncFromChain(escrow) {
      if (!wallet || escrow.onChainEscrowId === null) {
        notify({ tone: 'error', title: 'Connect Freighter to sync from Testnet.' });
        return;
      }
      setBusyAction('sync');
      try {
        const chainData = await fetchEscrowFromChain(wallet.address, escrow.onChainEscrowId);
        setLiveEscrows((prev) =>
          prev.map((e) =>
            e.id !== escrow.id
              ? e
              : {
                  ...e,
                  status: chainData.status ?? e.status,
                  releasedAmountStroops: chainData.releasedAmountStroops ?? e.releasedAmountStroops,
                  refundedAmountStroops: chainData.refundedAmountStroops ?? e.refundedAmountStroops,
                  milestones: e.milestones.map((m, idx) => {
                    const chainM = chainData.milestones?.[idx];
                    return chainM
                      ? {
                          ...m,
                          status: chainM.status,
                          evidenceSha256: chainM.evidenceSha256 ?? m.evidenceSha256,
                          rejectionCount: chainM.rejectionCount,
                        }
                      : m;
                  }),
                }
          )
        );
        notify({ tone: 'success', title: 'Synced authoritative state from Stellar Testnet' });
      } catch (err) {
        notify({
          tone: 'error',
          title: 'Sync failed',
          detail: err instanceof Error ? err.message : 'Could not read contract state.',
        });
      } finally {
        setBusyAction(null);
      }
    },
  };

  async function settleMilestone(
    escrow: EscrowRecord,
    milestone: MilestoneRecord,
    combined: boolean
  ) {
    setBusyAction(`ms-${milestone.onChainIndex}`);
    try {
      let txHash: string | undefined;
      if (escrow.dataSource === 'testnet') {
        if (!wallet || escrow.onChainEscrowId === null) {
          throw new Error('Connect Freighter as buyer to release funds on Testnet.');
        }
        const res = combined
          ? await approveAndReleaseOnChain(
              wallet.address,
              escrow.onChainEscrowId,
              milestone.onChainIndex
            )
          : await releaseMilestoneOnChain(
              wallet.address,
              escrow.onChainEscrowId,
              milestone.onChainIndex
            );
        txHash = res.txHash;
      }
      updateEscrowList(escrow.dataSource, (prev) =>
        prev.map((e) => {
          if (e.id !== escrow.id) return e;
          const nextMilestones: MilestoneRecord[] = e.milestones.map((m) =>
            m.id === milestone.id
              ? {
                  ...m,
                  status: 'released',
                  settledAt: new Date().toISOString(),
                  lastTxHash: txHash ?? m.lastTxHash,
                }
              : m
          );
          const allReleased = nextMilestones.every((m) => m.status === 'released');
          const allSettled = nextMilestones.every(
            (m) => m.status === 'released' || m.status === 'refunded'
          );
          return {
            ...e,
            releasedAmountStroops: e.releasedAmountStroops + milestone.amountStroops,
            status: allReleased ? 'completed' : allSettled ? 'closed' : e.status,
            milestones: nextMilestones,
          };
        })
      );
      recordActivity({
        escrowId: escrow.id,
        escrowTitle: escrow.title,
        type: 'milestone_released',
        actorAddress: wallet?.address ?? escrow.buyerAddress,
        amountStroops: milestone.amountStroops,
        tokenSymbol: escrow.tokenSymbol,
        txHash,
        dataSource: escrow.dataSource,
      });
      notify({
        tone: 'success',
        title: `Released ${formatStroopsToAmount(milestone.amountStroops)} ${escrow.tokenSymbol}`,
        txHash,
      });
    } catch (err) {
      notify({
        tone: 'error',
        title: 'Release failed',
        detail: err instanceof Error ? err.message : 'Transaction failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => {
                setTab('overview');
                setSelectedEscrowId(null);
              }}
              className="flex cursor-pointer items-center gap-2.5"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 shadow-sm">
                <ShieldCheck className="h-4.5 w-4.5" />
              </div>
              <div className="text-left">
                <div className="text-sm font-bold tracking-tight text-slate-900 leading-none">
                  Stellar SME Ops
                </div>
                <div className="mt-0.5 text-[10px] font-medium tracking-wide text-slate-500 uppercase">
                  Escrow · Analytics
                </div>
              </div>
            </button>

            <nav className="hidden items-center gap-1 md:flex">
              {(
                [
                  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
                  { id: 'escrows', label: 'Escrows', icon: Layers },
                  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    if (id !== 'escrows') setSelectedEscrowId(null);
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Explicit Data Source Toggle */}
            <div className="hidden items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 sm:flex">
              <button
                type="button"
                onClick={() => {
                  setDataMode('sample');
                  setSelectedEscrowId(null);
                }}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                  dataMode === 'sample'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Sample Preview
              </button>
              <button
                type="button"
                onClick={() => {
                  setDataMode('live');
                  setSelectedEscrowId(null);
                }}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                  dataMode === 'live'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Live Testnet
              </button>
            </div>

            <WalletButton
              session={wallet}
              connecting={connecting}
              onConnect={handleConnectWallet}
              onDisconnect={handleDisconnectWallet}
            />
          </div>
        </div>
      </header>

      {/* Honest Mode Banner */}
      {dataMode === 'sample' && (
        <div className="border-b border-amber-200/80 bg-amber-50/90">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-5 py-2 text-xs text-amber-800">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              Viewing <strong>clearly labelled Sample Preview data</strong> — no live funds or
              fabricated blockchain hashes.
            </span>
            <button
              type="button"
              onClick={() => setDataMode('live')}
              className="cursor-pointer font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700"
            >
              Switch to Live Testnet →
            </button>
          </div>
        </div>
      )}

      {dataMode === 'live' && !contractConfigured && (
        <div className="border-b border-slate-200 bg-slate-50">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-5 py-2 text-xs text-slate-700">
            <span className="inline-flex items-center gap-2 font-medium">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Stellar Testnet escrow service is not yet linked on this deployment.
            </span>
            <button
              type="button"
              onClick={() => setDataMode('sample')}
              className="cursor-pointer font-semibold text-slate-900 underline underline-offset-2 hover:text-emerald-700"
            >
              Switch to Sample Preview →
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-5 py-7">
        {/* Selected Escrow Detail */}
        {selectedEscrow ? (
          <EscrowDetail
            escrow={selectedEscrow}
            walletAddress={wallet?.address ?? null}
            busyAction={busyAction}
            handlers={handlers}
            onBack={() => setSelectedEscrowId(null)}
          />
        ) : (
          <>
            {/* Overview Tab */}
            {tab === 'overview' && (
              <div className="space-y-6">
                {/* Crisp Hero Banner with Generated Visual */}
                <section className="animate-fade-up relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-8">
                  <img
                    src="/images/hero-finance.jpg"
                    alt=""
                    className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-1/2 object-cover opacity-85 md:block"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                  <div className="relative z-10 max-w-xl">
                    <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-soft-pulse" />
                      Stellar Testnet · Soroban Milestone Escrow
                    </div>
                    <h1 className="mt-4 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
                      Financial operations built on verifiable settlement.
                    </h1>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600">
                      Fund milestone agreements in XLM or USDC, verify deliverables with SHA-256
                      proof hashes, and turn real escrow payouts into live cash-flow clarity.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setCreateOpen(true)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-all hover:bg-slate-800 active:scale-[0.98]"
                      >
                        <Plus className="h-4 w-4" />
                        Create Escrow
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('escrows')}
                        className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        View Agreements ({activeEscrows.length})
                      </button>
                      {contractConfigured && (
                        <a
                          href={getContractExplorerUrl(STELLAR_CONFIG.escrowContractId)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                        >
                          Contract on Explorer
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </section>

                {/* KPI Grid */}
                <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <KpiCard
                    label="Total Committed"
                    value={`${formatStroopsToAmount(summary.totalCommittedStroops)} XLM`}
                    sublabel={`${activeEscrows.length} agreement${activeEscrows.length === 1 ? '' : 's'} tracked`}
                    icon={Wallet}
                    accent="slate"
                    delayMs={40}
                  />
                  <KpiCard
                    label="Currently Locked"
                    value={`${formatStroopsToAmount(summary.totalLockedStroops)} XLM`}
                    sublabel={`${summary.activeEscrowCount} active funded escrow${summary.activeEscrowCount === 1 ? '' : 's'}`}
                    icon={Lock}
                    accent="indigo"
                    delayMs={80}
                  />
                  <KpiCard
                    label="Funds Released"
                    value={`${formatStroopsToAmount(summary.totalReleasedStroops)} XLM`}
                    sublabel={`${summary.completedEscrowCount} completed agreement${summary.completedEscrowCount === 1 ? '' : 's'}`}
                    icon={CheckCircle2}
                    accent="emerald"
                    delayMs={120}
                  />
                  <KpiCard
                    label="Pending Obligations"
                    value={`${formatStroopsToAmount(summary.pendingObligationsStroops)} XLM`}
                    sublabel={`Due in 30d: ${formatStroopsToAmount(summary.upcomingDue30dStroops)} XLM`}
                    icon={Clock}
                    accent="amber"
                    delayMs={160}
                  />
                </section>

                {/* Charts */}
                <AnalyticsPanel escrows={activeEscrows} compact />

                {/* Recent Activity */}
                <section className="animate-fade-up rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Recent Activity</h3>
                      <p className="text-xs text-slate-500">
                        Latest escrow creations, approvals, and settlements
                      </p>
                    </div>
                    <StatusBadge status={dataMode === 'live' ? 'testnet' : 'sample'} />
                  </div>

                  {activeActivity.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-10 text-center">
                      <img
                        src="/images/escrow-vault.jpg"
                        alt=""
                        className="mb-3 h-20 w-20 object-contain opacity-90"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                      <p className="text-sm font-medium text-slate-700">No on-chain activity yet</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Connect Freighter and create your first Testnet escrow to start tracking.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {activeActivity.slice(0, 6).map((ev) => (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-slate-900">
                              {ACTIVITY_LABELS[ev.type]}
                            </span>
                            <span className="text-slate-500"> · {ev.escrowTitle}</span>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                              <span className="font-mono">{shortenAddress(ev.actorAddress)}</span>
                              <span>· {new Date(ev.occurredAt).toLocaleDateString()}</span>
                              {ev.txHash && (
                                <a
                                  href={getTxExplorerUrl(ev.txHash)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-emerald-700 hover:underline"
                                >
                                  {ev.txHash.slice(0, 8)}…
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </div>
                          {ev.amountStroops !== undefined && (
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {formatStroopsToAmount(ev.amountStroops)} {ev.tokenSymbol ?? 'XLM'}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* Escrows Tab */}
            {tab === 'escrows' && (
              <EscrowList
                escrows={activeEscrows}
                walletAddress={wallet?.address ?? null}
                onSelect={(e) => setSelectedEscrowId(e.id)}
                onCreateNew={() => setCreateOpen(true)}
              />
            )}

            {/* Analytics Tab */}
            {tab === 'analytics' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">Financial Intelligence</h2>
                    <p className="text-xs text-slate-500">
                      All KPIs computed with exact integer stroops — zero floating-point drift.
                    </p>
                  </div>
                  <StatusBadge status={dataMode === 'live' ? 'testnet' : 'sample'} />
                </div>
                <AnalyticsPanel escrows={activeEscrows} />
              </div>
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="sticky bottom-0 z-20 flex border-t border-slate-200 bg-white/95 px-2 py-1.5 backdrop-blur md:hidden">
        {(
          [
            { id: 'overview', label: 'Overview', icon: LayoutDashboard },
            { id: 'escrows', label: 'Escrows', icon: Layers },
            { id: 'analytics', label: 'Analytics', icon: BarChart3 },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              setSelectedEscrowId(null);
            }}
            className={`flex flex-1 cursor-pointer flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium ${
              tab === id ? 'text-slate-900' : 'text-slate-400'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </nav>

      {/* Create Modal */}
      {createOpen && (
        <CreateEscrowModal
          walletAddress={wallet?.address ?? null}
          liveMode={dataMode === 'live'}
          submitting={busyAction === 'create'}
          onClose={() => setCreateOpen(false)}
          onSubmit={handleCreateEscrow}
        />
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="animate-fade-up fixed right-5 bottom-20 z-50 max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-xl md:bottom-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div
                className={`text-xs font-semibold ${
                  toast.tone === 'success'
                    ? 'text-emerald-700'
                    : toast.tone === 'error'
                    ? 'text-rose-700'
                    : 'text-slate-800'
                }`}
              >
                {toast.title}
              </div>
              {toast.detail && <p className="mt-1 text-xs text-slate-500">{toast.detail}</p>}
              {toast.txHash && (
                <a
                  href={getTxExplorerUrl(toast.txHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] font-medium text-emerald-700 hover:underline"
                >
                  View on Stellar Expert
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
