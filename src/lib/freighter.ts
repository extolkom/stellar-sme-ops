import freighterApi from '@stellar/freighter-api';
import { STELLAR_CONFIG, TESTNET_PASSPHRASE, assertTestnetPassphrase } from './stellar';

export interface WalletSession {
  address: string;
  network: string;
  networkPassphrase: string;
  isTestnet: boolean;
}

export type WalletErrorCode = 'cancelled' | 'unavailable' | 'network_mismatch' | 'unknown';

export class WalletConnectionError extends Error {
  readonly code: WalletErrorCode;

  constructor(code: WalletErrorCode, message: string) {
    super(message);
    this.name = 'WalletConnectionError';
    this.code = code;
  }
}

function isUserRejection(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('reject') ||
    lower.includes('declin') ||
    lower.includes('cancel') ||
    lower.includes('denied') ||
    lower.includes('closed')
  );
}

/**
 * Checks whether the Freighter browser extension is reachable.
 */
export async function checkFreighterInstalled(): Promise<boolean> {
  try {
    const result = await freighterApi.isConnected();
    return Boolean(result?.isConnected);
  } catch {
    return false;
  }
}

/**
 * Requests user permission and returns the connected Freighter account & network info.
 * Distinguishes user cancellation, missing extension, network mismatch, and real errors.
 */
export async function connectFreighter(): Promise<WalletSession> {
  let connected;
  try {
    connected = await freighterApi.isConnected();
  } catch {
    throw new WalletConnectionError(
      'unavailable',
      'Freighter wallet extension is not available in this browser.'
    );
  }

  if (!connected?.isConnected) {
    throw new WalletConnectionError(
      'unavailable',
      'Freighter wallet extension not detected. Install Freighter and switch to Stellar Testnet.'
    );
  }

  const access = await freighterApi.requestAccess();
  if (access.error) {
    const msg = access.error.message || 'Wallet connection cancelled.';
    if (isUserRejection(msg)) {
      throw new WalletConnectionError('cancelled', 'Wallet connection cancelled.');
    }
    throw new WalletConnectionError('unknown', msg);
  }
  if (!access.address) {
    throw new WalletConnectionError('cancelled', 'Wallet connection cancelled.');
  }

  const netDetails = await freighterApi.getNetworkDetails();
  if (netDetails.error) {
    throw new WalletConnectionError(
      'unknown',
      netDetails.error.message || 'Could not read network details from Freighter.'
    );
  }

  const passphrase = netDetails.networkPassphrase || '';
  return {
    address: access.address,
    network: netDetails.network || 'UNKNOWN',
    networkPassphrase: passphrase,
    isTestnet: passphrase === TESTNET_PASSPHRASE,
  };
}

/**
 * Signs a prepared XDR transaction with Freighter on Stellar Testnet only.
 */
export async function signTestnetTransaction(
  xdr: string,
  expectedAddress: string
): Promise<string> {
  const netDetails = await freighterApi.getNetworkDetails();
  if (netDetails.error) {
    throw new WalletConnectionError(
      'unknown',
      netDetails.error.message || 'Could not verify Freighter network.'
    );
  }

  try {
    assertTestnetPassphrase(netDetails.networkPassphrase);
  } catch {
    throw new WalletConnectionError(
      'network_mismatch',
      'Please switch your Freighter wallet to Stellar Testnet before signing.'
    );
  }

  const signed = await freighterApi.signTransaction(xdr, {
    networkPassphrase: STELLAR_CONFIG.networkPassphrase,
    address: expectedAddress,
  });

  if (signed.error) {
    const msg = signed.error.message || 'Transaction signing cancelled.';
    if (isUserRejection(msg)) {
      throw new WalletConnectionError('cancelled', 'Transaction signing cancelled.');
    }
    throw new WalletConnectionError('unknown', msg);
  }
  if (!signed.signedTxXdr) {
    throw new WalletConnectionError('cancelled', 'Transaction signing cancelled.');
  }

  return signed.signedTxXdr;
}
