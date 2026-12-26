# Stellar SME Ops — Judge Demonstration Script (2–3 min)

**Goal:** Show an end-to-end, verifiable milestone-based escrow workflow feeding real-time financial intelligence on **Stellar Testnet**.

## Before Recording / Presenting
- Freighter extension installed and switched to **Stellar Testnet**.
- Two Testnet accounts funded via Friendbot:
  - **Buyer** (SME treasury wallet)
  - **Vendor** (contractor wallet)
- Contract deployed via `scripts/deploy-testnet.ps1` and `VITE_ESCROW_CONTRACT_ID` set in `.env.local` (and Vercel env).
- *(Optional fallback: switch the top toggle to **Sample Preview** to walk judges through charts immediately while noting clearly it is sample preview data.)*

## Live Demo Sequence

1. **Connect Freighter Wallet (10s)**
   - Click **Connect Freighter** → confirm green Testnet status indicator and Stellar Expert account link.
2. **Create Milestone Escrow (25s)**
   - Click **New Escrow** → enter title, vendor `G...` address, Testnet token SAC contract ID, and 2 milestones (e.g., `250 XLM` + `250 XLM`).
   - Show exact integer total commitment (`500 XLM`, no floating-point drift).
   - Sign in Freighter → open the created agreement showing its real on-chain ID and tx link.
3. **Fund Escrow on Testnet (20s)**
   - Click **Fund 500 XLM** → sign in Freighter.
   - Highlight balance conservation bar (`Locked: 500 XLM`, `Released: 0 XLM`).
4. **Vendor Submits Deliverable with Evidence Hash (25s)**
   - Switch Freighter to the **Vendor** account.
   - Click **Submit Deliverable**, attach any PDF/image → explain that the file stays off-chain and only its client-computed **SHA-256 hash** anchors on Soroban.
   - Sign in Freighter → show the hash rendered on the milestone card.
5. **Buyer Approves & Releases Payment (25s)**
   - Switch Freighter back to **Buyer**.
   - Click **Approve & Release** → sign in Freighter.
   - Open the **Stellar Expert Testnet** transaction link to verify the settlement on-chain.
6. **Financial Intelligence Reflects Live State (20s)**
   - Return to **Overview** and **Analytics**.
   - Point out updated KPIs (`Committed`, `Locked`, `Released`, `Pending Obligations`), monthly cash-flow chart, milestone pipeline donut, and vendor spend breakdown — all derived from exact integer `bigint` calculations.
