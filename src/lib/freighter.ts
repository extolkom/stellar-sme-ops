import freighterApi from '@stellar/freighter-api';
import { STELLAR_CONFIG, TESTNET_PASSPHRASE, assertTestnetPassphrase } from './stellar';

export interface WalletSession {
  address: string;
  network: string;
  networkPassphrase: string;
  isTestnet: boolean;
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
 * Fails cleanly if the user rejects or Freighter is missing.
 */
export async function connectFreighter(): Promise<WalletSession> {
  const connected = await freighterApi.isConnected();
  if (!connected?.isConnected) {
    throw new Error(
      'Freighter wallet extension not detected. Install Freighter and switch to Testnet.'
    );
  }

  const access = await freighterApi.requestAccess();
  if (access.error) {
    throw new Error(access.error.message || 'Freighter access request was rejected.');
  }
  if (!access.address) {
    throw new Error('Freighter did not return a public address.');
  }

  const netDetails = await freighterApi.getNetworkDetails();
  if (netDetails.error) {
    throw new Error(netDetails.error.message || 'Could not read Freighter network details.');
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
    throw new Error(netDetails.error.message || 'Could not verify Freighter network.');
  }
  assertTestnetPassphrase(netDetails.networkPassphrase);

  const signed = await freighterApi.signTransaction(xdr, {
    networkPassphrase: STELLAR_CONFIG.networkPassphrase,
    address: expectedAddress,
  });

  if (signed.error) {
    throw new Error(signed.error.message || 'Transaction signing was cancelled or failed.');
  }
  if (!signed.signedTxXdr) {
    throw new Error('Freighter returned an empty signed transaction XDR.');
  }

  return signed.signedTxXdr;
}
