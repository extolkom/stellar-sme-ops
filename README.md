# Stellar SME Ops

SME financial operations and intelligence platform combining **milestone-based Soroban escrow** with **exact integer financial analytics** on **Stellar Testnet**.

> **Safety Notice:** Targets **Stellar Testnet exclusively**. Never use real funds, Mainnet keys, or put private keys in frontend code or `VITE_*` variables.

## Features

- **Milestone-Based Escrow (Soroban):** Create multi-milestone agreements, fund custody in Testnet XLM/USDC, submit deliverables with SHA-256 evidence hashes (files stay off-chain), approve/reject submissions, release payments (`release_milestone` / `approve_and_release`), safe refunds (buyer after due date or voluntary vendor refund), and optional arbiter dispute resolution.
- **Financial Intelligence (Recharts + exact `bigint` math):** Total Committed, Currently Locked, Funds Released, Pending Obligations (7d/30d), Committed vs. Released monthly chart, Milestone Pipeline breakdown, and Vendor Spend breakdown.
- **Freighter Wallet Integration:** Connect on Testnet, strict network passphrase verification, XDR signing, live transaction status feedback, and Stellar Expert Testnet links.
- **Honest Data Modes:** Clearly separates **Live Testnet** on-chain records from **Sample Preview** data — never disguising sample data as blockchain state.
- **Supabase Ready:** Versioned SQL schema ([`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql)) with Row Level Security and exact integer SQL analytics views.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 4, Recharts 3
- **Stellar / Wallet:** `@stellar/stellar-sdk` 17.5, `@stellar/freighter-api` 6.0
- **Smart Contract:** Rust + Soroban (`soroban-sdk` 30.1.0)
- **Backend Schema:** Supabase (PostgreSQL + RLS + Storage metadata)
- **Deployment:** Vercel (`vercel.json` included)

## Local Setup

1. Copy `.env.example` to `.env.local` and configure your Testnet values:
   ```env
   VITE_STELLAR_NETWORK=TESTNET
   VITE_STELLAR_NETWORK_PASSPHRASE=Test SDF Network ; September 2015
   VITE_SOROBAN_RPC_URL=https://soroban-testnet.stellar.org
   VITE_HORIZON_URL=https://horizon-testnet.stellar.org
   VITE_ESCROW_CONTRACT_ID=<your-deployed-testnet-contract-id>
   VITE_DEFAULT_TOKEN_CONTRACT_ID=<testnet-xlm-or-usdc-sac-id>
   ```
2. Install dependencies & run:
   ```powershell
   pnpm install
   pnpm dev
   ```
3. Run tests & production build:
   ```powershell
   pnpm typecheck
   pnpm test
   pnpm build
   ```

## Soroban Contract Deployment (Testnet)

Prerequisite: Rust (`wasm32v1-none`), `stellar` CLI 30.1.0, and **MSVC C++ Build Tools** on Windows.

```powershell
cd contracts
cargo test
cd ..
.\scripts\deploy-testnet.ps1
```

Copy the printed `VITE_ESCROW_CONTRACT_ID` into `.env.local` (and Vercel project environment variables).

## Judge Demo Script

See [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md) for the step-by-step live Testnet demonstration sequence.
