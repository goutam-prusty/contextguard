import type { WarningThresholds } from '../settings/settingsAndRegistry';

export type UtilizationStatus = 'available' | 'unavailable' | 'invalid_input';

export type ThresholdLevel = 'normal' | 'warning' | 'critical' | 'unknown';

export interface UtilizationEvaluation {
  readonly status: UtilizationStatus;
  readonly ratio: number | null;
  readonly percentage: number | null;
  readonly level: ThresholdLevel;
  readonly reason: string | undefined;
}

/** Evaluates a utilization ratio against configured warning and critical thresholds. */
export function evaluateThresholdLevel(
  ratio: number,
  thresholds: WarningThresholds,
): ThresholdLevel {
  if (!Number.isFinite(ratio) || ratio < 0) {
    return 'unknown';
  }
  if (ratio >= thresholds.criticalRatio) {
    return 'critical';
  }
  if (ratio >= thresholds.warningRatio) {
    return 'warning';
  }
  return 'normal';
}

/**
 * Computes estimated utilization when a trustworthy context-window capacity is supplied.
 * Never fabricates a percentage when capacity is missing, zero, negative, or invalid.
 */
export function evaluateUtilization(
  estimatedTokens: number,
  contextWindowTokens: number | undefined,
  thresholds: WarningThresholds,
): UtilizationEvaluation {
  if (!Number.isFinite(estimatedTokens) || estimatedTokens < 0) {
    return {
      status: 'invalid_input',
      ratio: null,
      percentage: null,
      level: 'unknown',
      reason: 'Estimated token count must be a non-negative finite number.',
    };
  }

  if (
    contextWindowTokens === undefined ||
    !Number.isFinite(contextWindowTokens) ||
    contextWindowTokens <= 0
  ) {
    return {
      status: 'unavailable',
      ratio: null,
      percentage: null,
      level: 'unknown',
      reason: 'Context-window capacity is unknown or invalid.',
    };
  }

  const ratio = estimatedTokens / contextWindowTokens;
  const percentage = Math.round(ratio * 10000) / 100;

  return {
    status: 'available',
    ratio,
    percentage,
    level: evaluateThresholdLevel(ratio, thresholds),
    reason: undefined,
  };
}
