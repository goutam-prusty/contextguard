import {
  createUnknownModelMetadata,
  type ModelMetadata,
  type PlatformId,
} from '../domain/types';

export interface WarningThresholds {
  readonly warningRatio: number;
  readonly criticalRatio: number;
}

export interface CoreSettings {
  readonly monitoringEnabled: boolean;
  readonly activePlatform: PlatformId;
  readonly thresholds: WarningThresholds;
}

export interface ValidationResult<T> {
  readonly valid: boolean;
  readonly value: T | undefined;
  readonly errors: readonly string[];
}

export interface ModelRegistry {
  getModelMetadata(platform: PlatformId, modelId: string): ModelMetadata;
}

/** Validates configurable warning and critical utilization thresholds. */
export function validateWarningThresholds(
  thresholds: WarningThresholds,
): ValidationResult<WarningThresholds> {
  const errors: string[] = [];

  if (
    !Number.isFinite(thresholds.warningRatio) ||
    thresholds.warningRatio <= 0 ||
    thresholds.warningRatio >= 1
  ) {
    errors.push(
      'warningRatio must be a finite number strictly between 0 and 1.',
    );
  }

  if (
    !Number.isFinite(thresholds.criticalRatio) ||
    thresholds.criticalRatio <= 0 ||
    thresholds.criticalRatio > 1
  ) {
    errors.push('criticalRatio must be a finite number in (0, 1].');
  }

  if (
    Number.isFinite(thresholds.warningRatio) &&
    Number.isFinite(thresholds.criticalRatio) &&
    thresholds.warningRatio >= thresholds.criticalRatio
  ) {
    errors.push('warningRatio must be strictly less than criticalRatio.');
  }

  return errors.length === 0
    ? { valid: true, value: thresholds, errors: [] }
    : { valid: false, value: undefined, errors };
}

/** Validates core settings without assuming unconfirmed default thresholds. */
export function validateCoreSettings(
  settings: CoreSettings,
): ValidationResult<CoreSettings> {
  const errors: string[] = [];

  if (!settings.activePlatform) {
    errors.push('activePlatform must be a non-empty platform identifier.');
  }

  const thresholdResult = validateWarningThresholds(settings.thresholds);
  if (!thresholdResult.valid) {
    errors.push(...thresholdResult.errors);
  }

  return errors.length === 0
    ? { valid: true, value: settings, errors: [] }
    : { valid: false, value: undefined, errors };
}

/**
 * Minimal in-memory model registry.
 * Does not embed invented capacities; returns explicit unknown metadata for unregistered models.
 */
export class InMemoryModelRegistry implements ModelRegistry {
  private readonly entries = new Map<string, ModelMetadata>();

  register(platform: PlatformId, metadata: ModelMetadata): void {
    this.entries.set(`${platform}:${metadata.modelId}`, metadata);
  }

  getModelMetadata(platform: PlatformId, modelId: string): ModelMetadata {
    if (!modelId) {
      return createUnknownModelMetadata('unknown');
    }

    const found = this.entries.get(`${platform}:${modelId}`);
    if (found) {
      return found;
    }

    return createUnknownModelMetadata(modelId);
  }
}
