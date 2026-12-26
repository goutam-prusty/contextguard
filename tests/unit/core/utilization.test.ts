import { describe, expect, it } from 'vitest';
import type { WarningThresholds } from '../../../src/core/settings/settingsAndRegistry';
import { evaluateUtilization } from '../../../src/core/utilization/utilization';

const thresholds: WarningThresholds = {
  warningRatio: 0.75,
  criticalRatio: 0.9,
};

describe('Context utilization and thresholds', () => {
  it('computes utilization and evaluates threshold boundaries accurately', () => {
    const normal = evaluateUtilization(749, 1000, thresholds);
    expect(normal.status).toBe('available');
    expect(normal.level).toBe('normal');
    expect(normal.percentage).toBe(74.9);

    const atWarning = evaluateUtilization(750, 1000, thresholds);
    expect(atWarning.status).toBe('available');
    expect(atWarning.level).toBe('warning');
    expect(atWarning.percentage).toBe(75);

    const atCritical = evaluateUtilization(900, 1000, thresholds);
    expect(atCritical.status).toBe('available');
    expect(atCritical.level).toBe('critical');
    expect(atCritical.percentage).toBe(90);
  });

  it('returns unavailable without fabricating a percentage for missing, zero, or negative capacity', () => {
    for (const badCapacity of [undefined, 0, -100, Number.NaN, Infinity]) {
      const result = evaluateUtilization(500, badCapacity, thresholds);
      expect(result.status).toBe('unavailable');
      expect(result.percentage).toBeNull();
      expect(result.ratio).toBeNull();
      expect(result.level).toBe('unknown');
    }
  });

  it('returns invalid_input for negative or non-finite token estimates', () => {
    for (const badTokens of [-1, Number.NaN, Infinity]) {
      const result = evaluateUtilization(badTokens, 1000, thresholds);
      expect(result.status).toBe('invalid_input');
      expect(result.percentage).toBeNull();
      expect(result.level).toBe('unknown');
    }
  });
});
