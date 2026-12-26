import {
  Address,
  Contract,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { STELLAR_CONFIG } from './stellar';
import { signTestnetTransaction } from './freighter';
import { hexToBytes32 } from './crypto';
import type { EscrowRecord, EscrowStatus, MilestoneRecord, MilestoneStatus } from '../types/domain';

export interface TxResult<T = unknown> {
  txHash: string;
  ledger: number;
  returnValue: T;
}

export function getSorobanServer(): rpc.Server {
  return new rpc.Server(STELLAR_CONFIG.sorobanRpcUrl, { allowHttp: false });
}

export function isValidPublicKey(addr: string): boolean {
  return StrKey.isValidEd25519PublicKey(addr.trim());
}

export function isValidContractId(addr: string): boolean {
  return StrKey.isValidContract(addr.trim());
}

function requireEscrowContractId(): string {
  const id = STELLAR_CONFIG.escrowContractId;
  if (!id || !isValidContractId(id)) {
    throw new Error(
      'No deployed Testnet escrow contract ID configured (VITE_ESCROW_CONTRACT_ID). Deploy the Soroban contract first or switch to Sample Preview mode.'
    );
  }
  return id;
}

async function submitContractCall<T = unknown>(
  sourceAddress: string,
  method: string,
  args: xdr.ScVal[]
): Promise<TxResult<T>> {
  const contractId = requireEscrowContractId();
  const server = getSorobanServer();
  const contract = new Contract(contractId);

  const account = await server.getAccount(sourceAddress);
  const builtTx = new TransactionBuilder(account, {
    fee: '10000',
    networkPassphrase: STELLAR_CONFIG.networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();

  const prepared = await server.prepareTransaction(builtTx);
  const signedXdr = await signTestnetTransaction(prepared.toXDR(), sourceAddress);
  const signedTx = TransactionBuilder.fromXDR(signedXdr, STELLAR_CONFIG.networkPassphrase);

  const sendResponse = await server.sendTransaction(signedTx);
  if (sendResponse.status === 'ERROR') {
    throw new Error(`Soroban RPC rejected transaction (${method}).`);
  }

  let getResponse = await server.getTransaction(sendResponse.hash);
  let attempts = 0;
  while (getResponse.status === rpc.Api.GetTransactionStatus.NOT_FOUND && attempts < 20) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    getResponse = await server.getTransaction(sendResponse.hash);
    attempts++;
  }

  if (getResponse.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(
      `Transaction ${sendResponse.hash} finished with status: ${getResponse.status}`
    );
  }

  let decoded: unknown = undefined;
  if (getResponse.returnValue) {
    decoded = scValToNative(getResponse.returnValue);
  }

  return {
    txHash: sendResponse.hash,
    ledger: getResponse.ledger,
    returnValue: decoded as T,
  };
}

export async function createEscrowOnChain(params: {
  buyer: string;
  vendor: string;
  arbiter?: string | null;
  tokenAddress: string;
  milestoneAmountsStroops: bigint[];
  milestoneDueTimestamps: bigint[];
}): Promise<TxResult<bigint>> {
  const arbiterVal = params.arbiter
    ? new Address(params.arbiter).toScVal()
    : xdr.ScVal.scvVoid();

  const amountsVec = xdr.ScVal.scvVec(
    params.milestoneAmountsStroops.map((amt) => nativeToScVal(amt, { type: 'i128' }))
  );
  const dueVec = xdr.ScVal.scvVec(
    params.milestoneDueTimestamps.map((ts) => nativeToScVal(ts, { type: 'u64' }))
  );

  return submitContractCall<bigint>(params.buyer, 'create_escrow', [
    new Address(params.buyer).toScVal(),
    new Address(params.vendor).toScVal(),
    arbiterVal,
    new Address(params.tokenAddress).toScVal(),
    amountsVec,
    dueVec,
  ]);
}

export async function fundEscrowOnChain(buyer: string, escrowId: bigint): Promise<TxResult> {
  return submitContractCall(buyer, 'fund_escrow', [nativeToScVal(escrowId, { type: 'u64' })]);
}

export async function submitMilestoneOnChain(params: {
  vendor: string;
  escrowId: bigint;
  milestoneIndex: number;
  evidenceSha256Hex: string;
  evidenceUri?: string | null;
}): Promise<TxResult> {
  const hashBytes = hexToBytes32(params.evidenceSha256Hex);
  const uriVal = params.evidenceUri
    ? xdr.ScVal.scvString(params.evidenceUri.slice(0, 128))
    : xdr.ScVal.scvVoid();

  return submitContractCall(params.vendor, 'submit_milestone', [
    nativeToScVal(params.escrowId, { type: 'u64' }),
    nativeToScVal(params.milestoneIndex, { type: 'u32' }),
    xdr.ScVal.scvBytes(hashBytes),
    uriVal,
  ]);
}

export async function approveMilestoneOnChain(
  buyer: string,
  escrowId: bigint,
  milestoneIndex: number
): Promise<TxResult> {
  return submitContractCall(buyer, 'approve_milestone', [
    nativeToScVal(escrowId, { type: 'u64' }),
    nativeToScVal(milestoneIndex, { type: 'u32' }),
  ]);
}

export async function rejectMilestoneOnChain(
  buyer: string,
  escrowId: bigint,
  milestoneIndex: number
): Promise<TxResult> {
  return submitContractCall(buyer, 'reject_milestone', [
    nativeToScVal(escrowId, { type: 'u64' }),
    nativeToScVal(milestoneIndex, { type: 'u32' }),
  ]);
}

export async function releaseMilestoneOnChain(
  buyer: string,
  escrowId: bigint,
  milestoneIndex: number
): Promise<TxResult> {
  return submitContractCall(buyer, 'release_milestone', [
    nativeToScVal(escrowId, { type: 'u64' }),
    nativeToScVal(milestoneIndex, { type: 'u32' }),
  ]);
}

export async function approveAndReleaseOnChain(
  buyer: string,
  escrowId: bigint,
  milestoneIndex: number
): Promise<TxResult> {
  return submitContractCall(buyer, 'approve_and_release', [
    nativeToScVal(escrowId, { type: 'u64' }),
    nativeToScVal(milestoneIndex, { type: 'u32' }),
  ]);
}

export async function refundMilestoneOnChain(
  caller: string,
  escrowId: bigint,
  milestoneIndex: number
): Promise<TxResult> {
  return submitContractCall(caller, 'refund_milestone', [
    new Address(caller).toScVal(),
    nativeToScVal(escrowId, { type: 'u64' }),
    nativeToScVal(milestoneIndex, { type: 'u32' }),
  ]);
}

function mapEscrowStatus(raw: unknown): EscrowStatus {
  if (typeof raw === 'number' || typeof raw === 'bigint') {
    const code = Number(raw);
    if (code === 1) return 'funded';
    if (code === 2) return 'disputed';
    if (code === 3) return 'completed';
    if (code === 4) return 'closed';
    return 'created';
  }
  const s = String(raw ?? 'Created').toLowerCase();
  if (s === '1' || s.includes('funded')) return 'funded';
  if (s === '2' || s.includes('disputed')) return 'disputed';
  if (s === '3' || s.includes('completed')) return 'completed';
  if (s === '4' || s.includes('closed')) return 'closed';
  return 'created';
}

function mapMilestoneStatus(raw: unknown): MilestoneStatus {
  if (typeof raw === 'number' || typeof raw === 'bigint') {
    const code = Number(raw);
    if (code === 1) return 'submitted';
    if (code === 2) return 'approved';
    if (code === 3) return 'released';
    if (code === 4) return 'disputed';
    if (code === 5) return 'refunded';
    return 'pending';
  }
  const s = String(raw ?? 'Pending').toLowerCase();
  if (s === '1' || s.includes('submitted')) return 'submitted';
  if (s === '2' || s.includes('approved')) return 'approved';
  if (s === '3' || s.includes('released')) return 'released';
  if (s === '4' || s.includes('disputed')) return 'disputed';
  if (s === '5' || s.includes('refunded')) return 'refunded';
  return 'pending';
}

/**
 * Reads authoritative escrow state directly from Stellar Testnet via Soroban RPC simulation.
 */
export async function fetchEscrowFromChain(
  sourceAddress: string,
  onChainEscrowId: bigint
): Promise<Partial<EscrowRecord>> {
  const contractId = requireEscrowContractId();
  const server = getSorobanServer();
  const contract = new Contract(contractId);
  const account = await server.getAccount(sourceAddress);

  const tx = new TransactionBuilder(account, {
    fee: '1000',
    networkPassphrase: STELLAR_CONFIG.networkPassphrase,
  })
    .addOperation(contract.call('get_escrow', nativeToScVal(onChainEscrowId, { type: 'u64' })))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result?.retval) {
    throw new Error(`Failed to read escrow #${onChainEscrowId} from Soroban RPC.`);
  }

  const raw = scValToNative(sim.result.retval) as {
    id: bigint;
    buyer: string;
    vendor: string;
    arbiter?: string | null;
    token: string;
    total_amount: bigint;
    released_amount: bigint;
    refunded_amount: bigint;
    status: unknown;
    milestones: Array<{
      amount: bigint;
      due_ts: bigint;
      status: unknown;
      evidence_hash?: Uint8Array | null;
      evidence_uri?: string | null;
      rejection_count?: number;
    }>;
  };

  const milestones: MilestoneRecord[] = raw.milestones.map((m, idx) => ({
    id: `chain-${onChainEscrowId}-${idx}`,
    escrowId: `chain-${onChainEscrowId}`,
    onChainIndex: idx,
    title: `Milestone ${idx + 1}`,
    description: null,
    amountStroops: BigInt(m.amount),
    dueDate: new Date(Number(m.due_ts) * 1000).toISOString(),
    status: mapMilestoneStatus(m.status),
    evidenceSha256: m.evidence_hash
      ? Array.from(m.evidence_hash, (b) => b.toString(16).padStart(2, '0')).join('')
      : null,
    evidenceStoragePath: m.evidence_uri ?? null,
    rejectionCount: Number(m.rejection_count ?? 0),
  }));

  return {
    contractId,
    onChainEscrowId: BigInt(raw.id),
    buyerAddress: raw.buyer,
    vendorAddress: raw.vendor,
    arbiterAddress: raw.arbiter ?? null,
    tokenAddress: raw.token,
    totalAmountStroops: BigInt(raw.total_amount),
    releasedAmountStroops: BigInt(raw.released_amount),
    refundedAmountStroops: BigInt(raw.refunded_amount),
    status: mapEscrowStatus(raw.status),
    milestones,
  };
}
