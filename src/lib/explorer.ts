/**
 * Stellar Expert Testnet explorer URL builders.
 * Always targets Testnet exclusively.
 */

const EXPLORER_BASE = 'https://stellar.expert/explorer/testnet';

export function getTxExplorerUrl(txHash: string): string {
  return `${EXPLORER_BASE}/tx/${encodeURIComponent(txHash)}`;
}

export function getAccountExplorerUrl(address: string): string {
  return `${EXPLORER_BASE}/account/${encodeURIComponent(address)}`;
}

export function getContractExplorerUrl(contractId: string): string {
  return `${EXPLORER_BASE}/contract/${encodeURIComponent(contractId)}`;
}

export function shortenAddress(address: string, head = 6, tail = 5): string {
  if (!address || address.length <= head + tail + 3) {
    return address;
  }
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}
