import { describe, expect, it } from 'vitest';
import { createUnknownModelMetadata } from '../../../src/core/domain/types';
import {
  buildTokenUsageMetrics,
  HeuristicTokenEstimator,
} from '../../../src/core/tokens/tokenEstimator';

describe('Token estimation and token usage semantics', () => {
  it('estimates empty, normal ASCII, and Unicode text as heuristic estimates', () => {
    const estimator = new HeuristicTokenEstimator({
      charsPerToken: 4,
      supportedModelIds: ['synthetic-model'],
    });
    const model = {
      modelId: 'synthetic-model',
      contextWindowTokens: 8192,
      isUnknown: false,
    };

    const empty = estimator.estimateText('', model);
    expect(empty.estimatedTokens).toBe(0);
    expect(empty.isHeuristic).toBe(true);
    expect(empty.isAuthoritative).toBe(false);

    const ascii = estimator.estimateText('Hello world!', model);
    expect(ascii.estimatedTokens).toBe(3);
    expect(ascii.tokenizerStatus).toBe('heuristic_fallback');

    const unicode = estimator.estimateText('🚀✨🧠🎉', model);
    expect(unicode.estimatedTokens).toBe(1);
    expect(unicode.isHeuristic).toBe(true);
  });

  it('marks unknown models and unsupported tokenizers explicitly', () => {
    const estimator = new HeuristicTokenEstimator({
      supportedModelIds: ['known-a'],
    });

    const unknownResult = estimator.estimateText(
      'test',
      createUnknownModelMetadata(),
    );
    expect(unknownResult.tokenizerStatus).toBe('unsupported_model');
    expect(unknownResult.isHeuristic).toBe(true);

    const unsupportedResult = estimator.estimateText('test', {
      modelId: 'other-model',
      contextWindowTokens: undefined,
      isUnknown: false,
    });
    expect(unsupportedResult.tokenizerStatus).toBe('unsupported_model');
  });

  it('preserves reported_total independently and never auto-calculates it from input + output', () => {
    const withoutReportedTotal = buildTokenUsageMetrics({
      reported_input: 120,
      reported_output: 80,
      estimated_visible: 195,
    });

    expect(withoutReportedTotal.reported_input).toBe(120);
    expect(withoutReportedTotal.reported_output).toBe(80);
    expect(withoutReportedTotal.reported_total).toBeUndefined();
    expect(withoutReportedTotal.derived_reported_sum).toBe(200);
    expect(withoutReportedTotal.estimated_visible).toBe(195);
    expect(
      withoutReportedTotal.authoritative_context_occupancy,
    ).toBeUndefined();

    const withDistinctReportedTotal = buildTokenUsageMetrics({
      reported_input: 120,
      reported_output: 80,
      reported_total: 250,
    });

    expect(withDistinctReportedTotal.reported_total).toBe(250);
    expect(withDistinctReportedTotal.derived_reported_sum).toBe(200);
  });
});
