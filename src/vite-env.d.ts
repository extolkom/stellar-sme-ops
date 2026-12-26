/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_STELLAR_NETWORK?: string;
  readonly VITE_STELLAR_NETWORK_PASSPHRASE?: string;
  readonly VITE_SOROBAN_RPC_URL?: string;
  readonly VITE_HORIZON_URL?: string;
  readonly VITE_ESCROW_CONTRACT_ID?: string;
  readonly VITE_DEFAULT_TOKEN_CONTRACT_ID?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
