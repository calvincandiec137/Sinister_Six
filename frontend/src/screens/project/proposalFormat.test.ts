import { describe, expect, it } from 'vitest';
import { formatHours, formatINR } from './proposalFormat';

describe('proposal formatting', () => {
  it('formats Indian currency without losing paise', () => {
    expect(formatINR('123456.5')).toBe('₹1,23,456.50');
    expect(formatINR('999')).toBe('₹999.00');
  });

  it('formats hours and empty values', () => {
    expect(formatHours('12.5')).toBe('12.5 h');
    expect(formatHours(null)).toBe('—');
  });
});
