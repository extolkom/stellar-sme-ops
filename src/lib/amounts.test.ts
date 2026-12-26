import { describe, expect, it } from 'vitest';
import { formatStroopsToAmount, parseAmountToStroops, sumStroops } from './amounts';

describe('integer token amount helpers', () => {
  it('parses valid decimal strings into exact stroops', () => {
    expect(parseAmountToStroops('0')).toBe(0n);
    expect(parseAmountToStroops('1')).toBe(10_000_000n);
    expect(parseAmountToStroops('125.5')).toBe(1_255_000_000n);
    expect(parseAmountToStroops('0.0000001')).toBe(1n);
    expect(parseAmountToStroops('999999999.1234567')).toBe(9_999_999_991_234_567n);
  });

  it('rejects invalid, negative, or over-precision amounts', () => {
    expect(() => parseAmountToStroops('-1')).toThrow();
    expect(() => parseAmountToStroops('1.12345678')).toThrow();
    expect(() => parseAmountToStroops('abc')).toThrow();
    expect(() => parseAmountToStroops('')).toThrow();
  });

  it('formats stroops back to decimal strings without float loss', () => {
    expect(formatStroopsToAmount(0n)).toBe('0');
    expect(formatStroopsToAmount(10_000_000n)).toBe('1');
    expect(formatStroopsToAmount(1_255_000_000n)).toBe('125.5');
    expect(formatStroopsToAmount(1n)).toBe('0.0000001');
  });

  it('sums milestone amounts strictly with bigint', () => {
    expect(sumStroops([parseAmountToStroops('0.1'), parseAmountToStroops('0.2')])).toBe(
      parseAmountToStroops('0.3')
    );
    expect(() => sumStroops([100n, -1n])).toThrow();
  });
});
