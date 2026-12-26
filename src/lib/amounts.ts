/**
 * Exact integer arithmetic helpers for Stellar token amounts (7 decimals / stroops).
 * Never use floating-point math for token balances, escrow totals, or milestone payouts.
 */

export const STELLAR_DECIMALS = 7;
const SCALE = 10n ** BigInt(STELLAR_DECIMALS);

/**
 * Parses a decimal string (e.g. "125.50") into integer stroops (bigint).
 * Rejects negative values, malformed strings, and precision beyond 7 decimal places.
 */
export function parseAmountToStroops(input: string): bigint {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,7})?$/.test(trimmed)) {
    throw new Error(`Invalid token amount: "${input}" (max 7 decimal places, non-negative)`);
  }

  const [wholePart, fracPart = ''] = trimmed.split('.');
  const paddedFrac = fracPart.padEnd(STELLAR_DECIMALS, '0');
  return BigInt(wholePart) * SCALE + BigInt(paddedFrac);
}

/**
 * Formats integer stroops (bigint) into a decimal string without floating-point conversion.
 */
export function formatStroopsToAmount(stroops: bigint): string {
  const negative = stroops < 0n;
  const abs = negative ? -stroops : stroops;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(STELLAR_DECIMALS, '0').replace(/0+$/, '');
  const formatted = frac.length > 0 ? `${whole}.${frac}` : whole.toString();
  return negative ? `-${formatted}` : formatted;
}

/**
 * Sums an array of integer stroop amounts safely.
 */
export function sumStroops(amounts: readonly bigint[]): bigint {
  return amounts.reduce((acc, val) => {
    if (val < 0n) {
      throw new Error('Milestone amounts must be non-negative');
    }
    return acc + val;
  }, 0n);
}
