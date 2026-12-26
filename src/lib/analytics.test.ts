import { describe, expect, it } from 'vitest';
import {
  computeFinancialSummary,
  computeMilestoneStatusBreakdown,
  computeMonthlyActivity,
  computeVendorSpend,
} from './analytics';
import { parseAmountToStroops } from './amounts';
import type { EscrowRecord } from '../types/domain';

const sampleEscrows: EscrowRecord[] = [
  {
    id: 'e1',
    organizationId: 'org1',
    contractId: 'C_TEST',
    onChainEscrowId: 1n,
    title: 'Website Rebuild',
    vendorName: 'Northstar Studio',
    buyerAddress: 'GBUYER',
    vendorAddress: 'GVENDOR1',
    arbiterAddress: null,
    tokenAddress: 'CTOKEN',
    tokenSymbol: 'XLM',
    totalAmountStroops: parseAmountToStroops('1000'),
    releasedAmountStroops: parseAmountToStroops('400'),
    refundedAmountStroops: 0n,
    status: 'funded',
    dataSource: 'sample',
    milestones: [
      {
        id: 'm1',
        escrowId: 'e1',
        onChainIndex: 0,
        title: 'Wireframes',
        description: null,
        amountStroops: parseAmountToStroops('400'),
        dueDate: '2026-12-10T00:00:00Z',
        status: 'released',
        evidenceSha256: null,
        evidenceStoragePath: null,
        rejectionCount: 0,
      },
      {
        id: 'm2',
        escrowId: 'e1',
        onChainIndex: 1,
        title: 'Production Build',
        description: null,
        amountStroops: parseAmountToStroops('600'),
        dueDate: '2026-12-30T00:00:00Z',
        status: 'submitted',
        evidenceSha256: null,
        evidenceStoragePath: null,
        rejectionCount: 0,
      },
    ],
  },
  {
    id: 'e2',
    organizationId: 'org1',
    contractId: 'C_TEST',
    onChainEscrowId: 2n,
    title: 'Security Audit',
    vendorName: 'Shield Labs',
    buyerAddress: 'GBUYER',
    vendorAddress: 'GVENDOR2',
    arbiterAddress: null,
    tokenAddress: 'CTOKEN',
    tokenSymbol: 'XLM',
    totalAmountStroops: parseAmountToStroops('500'),
    releasedAmountStroops: parseAmountToStroops('500'),
    refundedAmountStroops: 0n,
    status: 'completed',
    dataSource: 'sample',
    milestones: [
      {
        id: 'm3',
        escrowId: 'e2',
        onChainIndex: 0,
        title: 'Audit Report',
        description: null,
        amountStroops: parseAmountToStroops('500'),
        dueDate: '2026-11-20T00:00:00Z',
        status: 'released',
        evidenceSha256: null,
        evidenceStoragePath: null,
        rejectionCount: 0,
      },
    ],
  },
];

describe('exact integer financial analytics', () => {
  it('computes committed, locked, released, and upcoming obligations exactly', () => {
    const nowMs = Date.parse('2026-12-26T00:00:00Z');
    const summary = computeFinancialSummary(sampleEscrows, nowMs);

    expect(summary.totalCommittedStroops).toBe(parseAmountToStroops('1500'));
    expect(summary.totalReleasedStroops).toBe(parseAmountToStroops('900'));
    expect(summary.totalLockedStroops).toBe(parseAmountToStroops('600'));
    expect(summary.pendingObligationsStroops).toBe(parseAmountToStroops('600'));
    expect(summary.upcomingDue7dStroops).toBe(parseAmountToStroops('600'));
    expect(summary.activeEscrowCount).toBe(1);
    expect(summary.completedEscrowCount).toBe(1);
  });

  it('aggregates vendor spend sorted by committed volume', () => {
    const vendors = computeVendorSpend(sampleEscrows);
    expect(vendors).toHaveLength(2);
    expect(vendors[0].vendorName).toBe('Northstar Studio');
    expect(vendors[0].lockedStroops).toBe(parseAmountToStroops('600'));
    expect(vendors[1].releasedStroops).toBe(parseAmountToStroops('500'));
  });

  it('aggregates monthly activity and status breakdown', () => {
    const monthly = computeMonthlyActivity(sampleEscrows);
    expect(monthly.map((m) => m.month)).toEqual(['2026-11', '2026-12']);
    expect(monthly[1].committedStroops).toBe(parseAmountToStroops('1000'));
    expect(monthly[1].releasedStroops).toBe(parseAmountToStroops('400'));

    const statuses = computeMilestoneStatusBreakdown(sampleEscrows);
    const released = statuses.find((s) => s.status === 'released');
    expect(released?.count).toBe(2);
    expect(released?.amountStroops).toBe(parseAmountToStroops('900'));
  });
});
