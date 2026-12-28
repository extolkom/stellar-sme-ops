# DoraHacks Submission — Stellar Hacks: Full Orbit

**Hackathon:** https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail  
**Project Name:** **Stellar SME Ops**  
**Tagline (Short Description):** Milestone-based Soroban escrow and exact-integer financial analytics for SMEs on Stellar.

---

## Problem Statement

Small and medium-sized enterprises (SMEs) paying contractors and suppliers face a persistent trust and visibility gap:
- Paying upfront exposes buyers to non-delivery or incomplete work.
- Paying strictly net-30/60 strains vendor cash flow and triggers disputes.
- Financial reporting is disconnected from actual payment settlement, leaving SMEs guessing about committed vs. locked vs. released funds.

## Solution & Innovation

**Stellar SME Ops** unifies **trustless milestone-based Soroban escrow** with **verifiable financial intelligence**:
1. **Milestone Escrow Contract (`milestone_escrow`):** Buyers fund multi-milestone agreements in Testnet XLM/USDC once; funds lock on-chain until deliverables are submitted with client-computed **SHA-256 evidence hashes** (files remain off-chain), approved, and released.
2. **Explicit Fairness & Security Rules:** Buyers cannot silently reclaim funds via refund after a vendor has already submitted a milestone — they must approve, reject for revision, or raise a dispute resolved by an independent arbiter (who cannot be the buyer or vendor).
3. **Exact Integer Financial Intelligence:** Every KPI (`Total Committed`, `Currently Locked`, `Funds Released`, `Pending Obligations`, `Due in 7d/30d`), monthly cash-flow chart, pipeline breakdown, and vendor spend report is computed with **exact `bigint` stroop arithmetic** — never floating-point math.
4. **Honest Data Modes:** Clearly distinguishes live Stellar Testnet on-chain state from clearly labelled Sample Preview data.

## Target Market & Practical Utility

- **SMEs & agencies** hiring global contractors, designers, engineers, or audit firms.
- **Service vendors & freelancers** seeking guaranteed, verifiable payment locks before starting work.
- **Finance leads** who need live visibility into upcoming obligations and settled vendor spend without reconciling spreadsheets against wallets.

## Technology Stack

- **Smart Contract:** Rust + Soroban (`soroban-sdk` 30.1.0), compiled to `wasm32v1-none`
- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 4, Recharts 3
- **Blockchain / Wallet:** `@stellar/stellar-sdk` 17.5, `@stellar/freighter-api` 6.0 (Testnet only)
- **Backend Schema:** Supabase PostgreSQL schema with Row Level Security & exact integer analytics views (`supabase/migrations/0001_initial_schema.sql`)
- **CI / Verification:** GitHub Actions (`ubuntu-latest`, `stellar-cli v30.1.0`, `10/10` unit tests passing, reproducible WASM artifact)
- **Deployment Target:** Vercel (`vercel.json` included)

## Verified Links & On-Chain Proof (Stellar Testnet)

- **Public GitHub Repository:** https://github.com/extolkom/stellar-sme-ops
- **GitHub Actions CI Run (10/10 tests + WASM build):** https://github.com/extolkom/stellar-sme-ops/actions/runs/52175259966
- **Deployed Contract ID (Testnet):** `CCZREYORUCXRGJEYPAQ3QIPKYPFLXL53GEYH7T2BOGG6KGM6UR4FZHFS`
- **Native XLM SAC (Testnet):** `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`
- **Verified WASM SHA-256:** `987467cd2f3e4c932a41550c958538aeacb1fcf27101797a3284b83aed580bd4`
- **WASM Upload Tx:** https://stellar.expert/explorer/testnet/tx/0b45762638627da7a77276cb6c8273ef9d2e3ae3fbecbf9c02bbc8c696e4268f
- **Contract Deploy Tx:** https://stellar.expert/explorer/testnet/tx/1059822ec70852a401cd07d5afb5bc755494fb93b4fd43dbcf2e5d5f38c90cee
- **Contract Explorer:** https://stellar.expert/explorer/testnet/contract/CCZREYORUCXRGJEYPAQ3QIPKYPFLXL53GEYH7T2BOGG6KGM6UR4FZHFS
- **Live Application URL:** *(Add your Vercel URL here after deploying from GitHub)*

## Demo Walkthrough

See [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md) for the complete 2–3 minute Buyer → Vendor → Release → Analytics demonstration sequence.
