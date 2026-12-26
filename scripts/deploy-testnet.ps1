# Builds and deploys the Milestone Escrow Soroban contract to Stellar TESTNET ONLY.
# Prerequisite: MSVC C++ Build Tools installed so `stellar contract build` can compile proc-macros.
# Never uses Mainnet or stores secret keys inside the repository.

param(
  [string]$Identity = "sme-deployer"
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$contractsDir = Join-Path $repoRoot "contracts"
$wasmPath = Join-Path $contractsDir "target\wasm32v1-none\release\milestone_escrow.wasm"

Write-Host "1. Ensuring Testnet deployer identity '$Identity' exists..." -ForegroundColor Cyan
$existingKeys = stellar keys ls 2>&1 | Out-String
if ($existingKeys -notmatch [regex]::Escape($Identity)) {
  stellar keys generate --global $Identity --network testnet --fund
} else {
  Write-Host "Identity '$Identity' already exists."
}

Write-Host "2. Building Soroban contract (wasm32v1-none release)..." -ForegroundColor Cyan
Push-Location $contractsDir
try {
  stellar contract build
} finally {
  Pop-Location
}

if (-not (Test-Path $wasmPath)) {
  throw "Expected WASM artifact not found at $wasmPath"
}

Write-Host "3. Deploying contract to Stellar TESTNET..." -ForegroundColor Cyan
$contractId = (stellar contract deploy --wasm $wasmPath --source-account $Identity --network testnet).Trim()
Write-Host ""
Write-Host "Deployed Contract ID (Testnet): $contractId" -ForegroundColor Green
Write-Host "Add to .env.local:" -ForegroundColor Yellow
Write-Host "  VITE_ESCROW_CONTRACT_ID=$contractId"
Write-Host "Explorer:" -ForegroundColor Yellow
Write-Host "  https://stellar.expert/explorer/testnet/contract/$contractId"
