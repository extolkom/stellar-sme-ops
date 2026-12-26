/**
 * Exact integer-based financial intelligence calculations.
 * All intermediate totals use bigint stroops — JS floats are only used at the final chart rendering edge.
 */

import type { EscrowRecord } from '../types/domain';
import { STELLAR_DECIMALS } from './amounts';

export interface FinancialSummary {
  totalCommittedStroops: bigint;
  totalLockedStroops: bigint;
  totalReleasedStroops: bigint;
  totalRefundedStroops: bigint;
  pendingObligationsStroops: bigint;
  activeEscrowCount: number;
  completedEscrowCount: number;
  disputedMilestoneCount: number;
  upcomingDue7dStroops: bigint;
  upcomingDue30dStroops: bigint;
}

export interface VendorSpendItem {
  vendorName: string;
  vendorAddress: string;
  committedStroops: bigint;
  releasedStroops: bigint;
  lockedStroops: bigint;
}

export interface MonthlyActivityItem {
  month: string;
  committedStroops: bigint;
  releasedStroops: bigint;
  refundedStroops: bigint;
}

export interface StatusBreakdownItem {
  status: string;
  count: number;
  amountStroops: bigint;
}

const SCALE = 10 ** STELLAR_DECIMALS;

/**
 * Converts integer stroops strictly for Recharts numeric axis rendering.
 * Never use the returned number for settlement, balances, or arithmetic.
 */
export function stroopsToChartNumber(stroops: bigint): number {
  return Number(stroops) / SCALE;
}

export function computeFinancialSummary(
  escrows: readonly EscrowRecord[],
  nowMs: number = Date.now()
): FinancialSummary {
  let totalCommittedStroops = 0n;
  let totalLockedStroops = 0n;
  let totalReleasedStroops = 0n;
  let totalRefundedStroops = 0n;
  let pendingObligationsStroops = 0n;
  let activeEscrowCount = 0;
  let completedEscrowCount = 0;
  let disputedMilestoneCount = 0;
  let upcomingDue7dStroops = 0n;
  let upcomingDue30dStroops = 0n;

  const day7Ms = nowMs + 7 * 86_400_000;
  const day30Ms = nowMs + 30 * 86_400_000;

  for (const escrow of escrows) {
    totalCommittedStroops += escrow.totalAmountStroops;
    totalReleasedStroops += escrow.releasedAmountStroops;
    totalRefundedStroops += escrow.refundedAmountStroops;

    if (escrow.status === 'funded' || escrow.status === 'disputed') {
      activeEscrowCount++;
      const locked =
        escrow.totalAmountStroops - escrow.releasedAmountStroops - escrow.refundedAmountStroops;
      if (locked > 0n) {
        totalLockedStroops += locked;
      }
    }
    if (escrow.status === 'completed') {
      completedEscrowCount++;
    }

    for (const m of escrow.milestones) {
      if (m.status === 'disputed') {
        disputedMilestoneCount++;
      }
      if (m.status === 'pending' || m.status === 'submitted' || m.status === 'approved') {
        pendingObligationsStroops += m.amountStroops;
        const dueMs = Date.parse(m.dueDate);
        if (!Number.isNaN(dueMs) && dueMs >= nowMs) {
          if (dueMs <= day7Ms) {
            upcomingDue7dStroops += m.amountStroops;
          }
          if (dueMs <= day30Ms) {
            upcomingDue30dStroops += m.amountStroops;
          }
        }
      }
    }
  }

  return {
    totalCommittedStroops,
    totalLockedStroops,
    totalReleasedStroops,
    totalRefundedStroops,
    pendingObligationsStroops,
    activeEscrowCount,
    completedEscrowCount,
    disputedMilestoneCount,
    upcomingDue7dStroops,
    upcomingDue30dStroops,
  };
}

export function computeVendorSpend(
  escrows: readonly EscrowRecord[],
  vendorLabels: Record<string, string> = {}
): VendorSpendItem[] {
  const byVendor = new Map<string, VendorSpendItem>();

  for (const escrow of escrows) {
    const existing = byVendor.get(escrow.vendorAddress);
    const locked =
      escrow.status === 'funded' || escrow.status === 'disputed'
        ? escrow.totalAmountStroops - escrow.releasedAmountStroops - escrow.refundedAmountStroops
        : 0n;

    if (existing) {
      existing.committedStroops += escrow.totalAmountStroops;
      existing.releasedStroops += escrow.releasedAmountStroops;
      existing.lockedStroops += locked > 0n ? locked : 0n;
    } else {
      byVendor.set(escrow.vendorAddress, {
        vendorAddress: escrow.vendorAddress,
        vendorName:
          escrow.vendorName ||
          vendorLabels[escrow.vendorAddress] ||
          `${escrow.vendorAddress.slice(0, 6)}…${escrow.vendorAddress.slice(-4)}`,
        committedStroops: escrow.totalAmountStroops,
        releasedStroops: escrow.releasedAmountStroops,
        lockedStroops: locked > 0n ? locked : 0n,
      });
    }
  }

  return Array.from(byVendor.values()).sort((a, b) =>
    a.committedStroops > b.committedStroops ? -1 : a.committedStroops < b.committedStroops ? 1 : 0
  );
}

export function computeMonthlyActivity(escrows: readonly EscrowRecord[]): MonthlyActivityItem[] {
  const byMonth = new Map<string, MonthlyActivityItem>();

  for (const escrow of escrows) {
    for (const m of escrow.milestones) {
      const monthKey = m.dueDate.slice(0, 7); // YYYY-MM
      const entry = byMonth.get(monthKey) ?? {
        month: monthKey,
        committedStroops: 0n,
        releasedStroops: 0n,
        refundedStroops: 0n,
      };
      entry.committedStroops += m.amountStroops;
      if (m.status === 'released') {
        entry.releasedStroops += m.amountStroops;
      } else if (m.status === 'refunded') {
        entry.refundedStroops += m.amountStroops;
      }
      byMonth.set(monthKey, entry);
    }
  }

  return Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month));
}

export function computeMilestoneStatusBreakdown(
  escrows: readonly EscrowRecord[]
): StatusBreakdownItem[] {
  const map = new Map<string, StatusBreakdownItem>();

  for (const escrow of escrows) {
    for (const m of escrow.milestones) {
      const existing = map.get(m.status) ?? { status: m.status, count: 0, amountStroops: 0n };
      existing.count += 1;
      existing.amountStroops += m.amountStroops;
      map.set(m.status, existing);
    }
  }

  return Array.from(map.values());
}
