/**
 * Stellar Testnet configuration and safety guards.
 * Development targets Testnet exclusively.
 */

export const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';

const configuredNetwork = (import.meta.env.VITE_STELLAR_NETWORK ?? 'TESTNET').toUpperCase();
if (configuredNetwork !== 'TESTNET') {
  throw new Error(
    `Unsafe network configuration "${configuredNetwork}". This application only allows TESTNET.`
  );
}

export const STELLAR_CONFIG = {
  network: 'TESTNET' as const,
  networkPassphrase: import.meta.env.VITE_STELLAR_NETWORK_PASSPHRASE || TESTNET_PASSPHRASE,
  sorobanRpcUrl: import.meta.env.VITE_SOROBAN_RPC_URL || 'https://soroban-testnet.stellar.org',
  horizonUrl: import.meta.env.VITE_HORIZON_URL || 'https://horizon-testnet.stellar.org',
  escrowContractId: import.meta.env.VITE_ESCROW_CONTRACT_ID || '',
  defaultTokenContractId: import.meta.env.VITE_DEFAULT_TOKEN_CONTRACT_ID || '',
} as const;

export function assertTestnetPassphrase(passphrase: string): void {
  if (passphrase !== TESTNET_PASSPHRASE) {
    throw new Error('Only Stellar Testnet is permitted. Please switch your wallet to Testnet.');
  }
}
