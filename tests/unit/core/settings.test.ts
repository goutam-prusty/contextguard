import { describe, expect, it } from 'vitest';
import {
  InMemoryModelRegistry,
  validateCoreSettings,
  validateWarningThresholds,
} from '../../../src/core/settings/settingsAndRegistry';

describe('Settings and ModelRegistry', () => {
  it('validates valid core settings and thresholds', () => {
    const result = validateCoreSettings({
      monitoringEnabled: false,
      activePlatform: 'chatgpt',
      thresholds: { warningRatio: 0.7, criticalRatio: 0.9 },
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects invalid thresholds', () => {
    expect(
      validateWarningThresholds({ warningRatio: 0.9, criticalRatio: 0.8 })
        .valid,
    ).toBe(false);
    expect(
      validateWarningThresholds({ warningRatio: 0, criticalRatio: 0.9 }).valid,
    ).toBe(false);
    expect(
      validateWarningThresholds({ warningRatio: 0.5, criticalRatio: 1.2 })
        .valid,
    ).toBe(false);
  });

  it('returns explicit unknown model metadata with undefined capacity for unregistered models', () => {
    const registry = new InMemoryModelRegistry();
    const unknown = registry.getModelMetadata('chatgpt', 'unregistered-model');

    expect(unknown.modelId).toBe('unregistered-model');
    expect(unknown.isUnknown).toBe(true);
    expect(unknown.contextWindowTokens).toBeUndefined();

    const emptyId = registry.getModelMetadata('chatgpt', '');
    expect(emptyId.modelId).toBe('unknown');
    expect(emptyId.isUnknown).toBe(true);
  });
});
