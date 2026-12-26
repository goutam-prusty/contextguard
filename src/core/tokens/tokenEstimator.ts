import type { ModelMetadata } from '../domain/types';

export type TokenizerStatus = 'heuristic_fallback' | 'unsupported_model';

export interface TokenEstimationResult {
  readonly estimatedTokens: number;
  readonly basis: 'heuristic_char_estimate';
  readonly isHeuristic: true;
  readonly isAuthoritative: false;
  readonly modelId: string;
  readonly tokenizerStatus: TokenizerStatus;
  readonly disclaimer: string;
}

/**
 * Keeps reported, estimated, derived, and authoritative context metrics strictly separate.
 * `reported_total` is NEVER auto-calculated from `reported_input + reported_output`.
 */
export interface TokenUsageMetrics {
  readonly reported_input: number | undefined;
  readonly reported_output: number | undefined;
  readonly reported_total: number | undefined;
  readonly derived_reported_sum: number | undefined;
  readonly estimated_visible: number | undefined;
  readonly estimated_full_history: number | undefined;
  readonly authoritative_context_occupancy: number | undefined;
}

export interface TokenUsageMetricsInput {
  readonly reported_input?: number | undefined;
  readonly reported_output?: number | undefined;
  readonly reported_total?: number | undefined;
  readonly estimated_visible?: number | undefined;
  readonly estimated_full_history?: number | undefined;
  readonly authoritative_context_occupancy?: number | undefined;
}

export interface TokenEstimator {
  estimateText(text: string, model: ModelMetadata): TokenEstimationResult;
}

function isValidTokenCount(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

/**
 * Builds a TokenUsageMetrics record while preserving `reported_total` independently.
 * If both `reported_input` and `reported_output` are valid, their sum is stored
 * separately in `derived_reported_sum` without overwriting `reported_total`.
 */
export function buildTokenUsageMetrics(
  input: TokenUsageMetricsInput,
): TokenUsageMetrics {
  const reportedInput = isValidTokenCount(input.reported_input)
    ? input.reported_input
    : undefined;
  const reportedOutput = isValidTokenCount(input.reported_output)
    ? input.reported_output
    : undefined;
  const reportedTotal = isValidTokenCount(input.reported_total)
    ? input.reported_total
    : undefined;

  const derivedReportedSum =
    reportedInput !== undefined && reportedOutput !== undefined
      ? reportedInput + reportedOutput
      : undefined;

  return {
    reported_input: reportedInput,
    reported_output: reportedOutput,
    reported_total: reportedTotal,
    derived_reported_sum: derivedReportedSum,
    estimated_visible: isValidTokenCount(input.estimated_visible)
      ? input.estimated_visible
      : undefined,
    estimated_full_history: isValidTokenCount(input.estimated_full_history)
      ? input.estimated_full_history
      : undefined,
    authoritative_context_occupancy: isValidTokenCount(
      input.authoritative_context_occupancy,
    )
      ? input.authoritative_context_occupancy
      : undefined,
  };
}

/**
 * Minimal character-based heuristic token estimator.
 * Does not claim tokenizer-level accuracy or authoritative context occupancy.
 */
export class HeuristicTokenEstimator implements TokenEstimator {
  private readonly charsPerToken: number;
  private readonly supportedModelIds: ReadonlySet<string> | undefined;

  constructor(options?: {
    readonly charsPerToken?: number;
    readonly supportedModelIds?: readonly string[];
  }) {
    const charsPerToken = options?.charsPerToken ?? 4;
    if (!Number.isFinite(charsPerToken) || charsPerToken <= 0) {
      throw new Error('charsPerToken must be a positive finite number');
    }
    this.charsPerToken = charsPerToken;
    this.supportedModelIds = options?.supportedModelIds
      ? new Set(options.supportedModelIds)
      : undefined;
  }

  estimateText(text: string, model: ModelMetadata): TokenEstimationResult {
    const codePointCount = Array.from(text).length;
    const estimatedTokens =
      codePointCount === 0 ? 0 : Math.ceil(codePointCount / this.charsPerToken);

    const isUnsupported =
      model.isUnknown ||
      (this.supportedModelIds !== undefined &&
        !this.supportedModelIds.has(model.modelId));

    return {
      estimatedTokens,
      basis: 'heuristic_char_estimate',
      isHeuristic: true,
      isAuthoritative: false,
      modelId: model.modelId,
      tokenizerStatus: isUnsupported
        ? 'unsupported_model'
        : 'heuristic_fallback',
      disclaimer:
        'Heuristic transcript estimate only; not an authoritative tokenizer or context-window occupancy count.',
    };
  }
}
