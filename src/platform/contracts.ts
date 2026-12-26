import type {
  ModelMetadata,
  NormalizedConversationEvent,
  PlatformId,
  SourceKind,
} from '../core/domain/types';

export type ExtractionHealthStatus =
  'healthy' | 'degraded' | 'broken' | 'disabled' | 'uninitialized';

export interface ExtractionSourceHealth {
  readonly status: ExtractionHealthStatus;
  readonly sanitizedErrorCode: string | undefined;
  readonly lastObservedAt: number | undefined;
}

export interface ExtractionCapabilities {
  readonly supportsFullTree: boolean;
  readonly supportsStreaming: boolean;
  readonly sourceKind: SourceKind;
}

/**
 * Contract for a replaceable conversation data-acquisition source.
 * Defining this interface does not approve any specific source for production.
 */
export interface ExtractionSource {
  readonly sourceId: string;
  readonly platform: PlatformId;
  readonly capabilities: ExtractionCapabilities;
  getHealth(): ExtractionSourceHealth;
}

/**
 * Contract for platform-level semantics and normalization.
 * Separate from ExtractionSource; does not assume any specific extraction mechanism.
 */
export interface PlatformAdapter {
  readonly platform: PlatformId;
  resolveModelMetadata(modelId?: string): ModelMetadata;
  normalize(rawPayload: unknown): NormalizedConversationEvent | null;
}
