export type EscrowStatus =
  | 'draft'
  | 'created'
  | 'funded'
  | 'disputed'
  | 'completed'
  | 'closed';

export type MilestoneStatus =
  | 'pending'
  | 'submitted'
  | 'approved'
  | 'released'
  | 'disputed'
  | 'refunded';

export type MemberRole = 'owner' | 'finance_admin' | 'approver' | 'viewer';

export type DataSource = 'testnet' | 'sample';

export interface ActivityEvent {
  id: string;
  escrowId: string;
  escrowTitle: string;
  type:
    | 'escrow_created'
    | 'escrow_funded'
    | 'milestone_submitted'
    | 'milestone_approved'
    | 'milestone_rejected'
    | 'milestone_released'
    | 'milestone_refunded'
    | 'dispute_raised';
  actorAddress: string;
  amountStroops?: bigint;
  tokenSymbol?: string;
  txHash?: string;
  occurredAt: string;
  dataSource: DataSource;
}

export interface MilestoneRecord {
  id: string;
  escrowId: string;
  onChainIndex: number;
  title: string;
  description: string | null;
  amountStroops: bigint;
  dueDate: string;
  status: MilestoneStatus;
  evidenceSha256: string | null;
  evidenceStoragePath: string | null;
  submissionNote?: string | null;
  rejectionReason?: string | null;
  rejectionCount: number;
  settledAt?: string | null;
  lastTxHash?: string | null;
}

export interface EscrowRecord {
  id: string;
  organizationId: string;
  contractId: string;
  onChainEscrowId: bigint | null;
  title: string;
  description?: string | null;
  vendorName?: string;
  buyerAddress: string;
  vendorAddress: string;
  arbiterAddress: string | null;
  tokenAddress: string;
  tokenSymbol: string;
  totalAmountStroops: bigint;
  releasedAmountStroops: bigint;
  refundedAmountStroops: bigint;
  status: EscrowStatus;
  dataSource: DataSource;
  txHashCreate?: string | null;
  txHashFund?: string | null;
  milestones: MilestoneRecord[];
}
