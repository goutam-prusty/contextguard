export type PlatformId = 'chatgpt' | 'claude' | 'gemini' | (string & {});

export type IdentityStatus = 'resolved' | 'unresolved_identity';

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool' | 'unknown';

export type GenerationLifecycle =
  'streaming' | 'complete' | 'interrupted' | 'unknown';

export type VersionOrigin = 'original' | 'edited' | 'regenerated' | 'unknown';

export type VersionSelection = 'active' | 'inactive';

export type InteractionMode = 'standard' | 'temporary' | 'unknown';

export type SourceKind = 'live_incremental' | 'imported_snapshot' | 'unknown';

export type CompletenessLevel =
  | 'complete_tree'
  | 'active_branch_only'
  | 'visible_dom_partial'
  | 'imported_snapshot'
  | 'unknown';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'unknown';

export interface ModelMetadata {
  readonly modelId: string;
  readonly contextWindowTokens: number | undefined;
  readonly isUnknown: boolean;
}

export interface ConversationMetadata {
  readonly title: string | undefined;
  readonly model: ModelMetadata;
  readonly interactionMode: InteractionMode;
}

export interface SourceProvenance {
  readonly sourceId: string;
  readonly sourceKind: SourceKind;
  readonly adapterVersion: string;
}

export interface CompletenessMetadata {
  readonly level: CompletenessLevel;
  readonly confidence: ConfidenceLevel;
  readonly uncountedFactors: readonly string[];
}

export interface MessageContent {
  readonly text: string;
  readonly hasUncountedAttachments: boolean;
}

export interface MessageVersion {
  readonly versionId: string;
  readonly sourceVersionKey: string | undefined;
  readonly origin: VersionOrigin;
  readonly selection: VersionSelection;
  readonly lifecycle: GenerationLifecycle;
  readonly content: MessageContent;
  readonly parentVersionId: string | undefined;
  readonly childVersionIds: readonly string[];
  readonly createdAt: number | undefined;
  readonly updatedAt: number | undefined;
  readonly observedAt: number;
}

export interface LogicalMessage {
  readonly logicalMessageId: string;
  readonly sourceMessageKey: string | undefined;
  readonly identityStatus: IdentityStatus;
  readonly role: MessageRole;
  readonly parentLogicalMessageId: string | undefined;
  readonly versions: readonly MessageVersion[];
  readonly activeVersionId: string | undefined;
}

export interface NormalizedConversation {
  readonly conversationId: string;
  readonly platform: PlatformId;
  readonly sourceConversationKey: string | undefined;
  readonly identityStatus: IdentityStatus;
  readonly metadata: ConversationMetadata;
  readonly messages: readonly LogicalMessage[];
  readonly provenance: SourceProvenance;
  readonly completeness: CompletenessMetadata;
  readonly updatedAt: number;
}

export type NormalizedConversationEvent =
  | {
      readonly type: 'snapshot';
      readonly conversation: NormalizedConversation;
    }
  | {
      readonly type: 'message_upsert';
      readonly conversationId: string;
      readonly platform: PlatformId;
      readonly sourceConversationKey?: string | undefined;
      readonly message: LogicalMessage;
      readonly provenance: SourceProvenance;
      readonly completeness: CompletenessMetadata;
      readonly updatedAt: number;
    }
  | {
      readonly type: 'branch_switch';
      readonly conversationId: string;
      readonly logicalMessageId: string;
      readonly activeVersionId: string;
      readonly updatedAt: number;
    };

const VALID_IDENTITY_STATUSES: ReadonlySet<string> = new Set([
  'resolved',
  'unresolved_identity',
]);
const VALID_ROLES: ReadonlySet<string> = new Set([
  'user',
  'assistant',
  'system',
  'tool',
  'unknown',
]);
const VALID_LIFECYCLES: ReadonlySet<string> = new Set([
  'streaming',
  'complete',
  'interrupted',
  'unknown',
]);
const VALID_ORIGINS: ReadonlySet<string> = new Set([
  'original',
  'edited',
  'regenerated',
  'unknown',
]);
const VALID_SELECTIONS: ReadonlySet<string> = new Set(['active', 'inactive']);
const VALID_INTERACTION_MODES: ReadonlySet<string> = new Set([
  'standard',
  'temporary',
  'unknown',
]);
const VALID_SOURCE_KINDS: ReadonlySet<string> = new Set([
  'live_incremental',
  'imported_snapshot',
  'unknown',
]);
const VALID_COMPLETENESS_LEVELS: ReadonlySet<string> = new Set([
  'complete_tree',
  'active_branch_only',
  'visible_dom_partial',
  'imported_snapshot',
  'unknown',
]);
const VALID_CONFIDENCE_LEVELS: ReadonlySet<string> = new Set([
  'high',
  'medium',
  'low',
  'unknown',
]);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isOptionalNonEmptyString(value: unknown): value is string | undefined {
  return value === undefined || isNonEmptyString(value);
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isOptionalNonNegativeFinite(
  value: unknown,
): value is number | undefined {
  return value === undefined || isNonNegativeFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Creates an explicit unknown-model metadata record without inventing capacity. */
export function createUnknownModelMetadata(modelId = 'unknown'): ModelMetadata {
  return {
    modelId,
    contextWindowTokens: undefined,
    isUnknown: true,
  };
}

function isValidMessageVersion(
  version: unknown,
  seenVersionIds: Set<string>,
): version is MessageVersion {
  if (!isRecord(version)) {
    return false;
  }

  if (
    !isNonEmptyString(version['versionId']) ||
    !isOptionalNonEmptyString(version['sourceVersionKey']) ||
    typeof version['origin'] !== 'string' ||
    !VALID_ORIGINS.has(version['origin']) ||
    typeof version['selection'] !== 'string' ||
    !VALID_SELECTIONS.has(version['selection']) ||
    typeof version['lifecycle'] !== 'string' ||
    !VALID_LIFECYCLES.has(version['lifecycle'])
  ) {
    return false;
  }

  if (seenVersionIds.has(version['versionId'])) {
    return false;
  }
  seenVersionIds.add(version['versionId']);

  const content = version['content'];
  if (
    !isRecord(content) ||
    typeof content['text'] !== 'string' ||
    typeof content['hasUncountedAttachments'] !== 'boolean'
  ) {
    return false;
  }

  if (
    !isOptionalNonEmptyString(version['parentVersionId']) ||
    version['parentVersionId'] === version['versionId']
  ) {
    return false;
  }

  const childIds = version['childVersionIds'];
  if (!Array.isArray(childIds)) {
    return false;
  }
  for (const childId of childIds) {
    if (!isNonEmptyString(childId) || childId === version['versionId']) {
      return false;
    }
  }

  if (
    !isOptionalNonNegativeFinite(version['createdAt']) ||
    !isOptionalNonNegativeFinite(version['updatedAt']) ||
    !isNonNegativeFinite(version['observedAt'])
  ) {
    return false;
  }

  return true;
}

function isValidLogicalMessage(
  message: unknown,
  seenMessageIds: Set<string>,
  seenVersionIds: Set<string>,
): message is LogicalMessage {
  if (!isRecord(message)) {
    return false;
  }

  if (
    !isNonEmptyString(message['logicalMessageId']) ||
    !isOptionalNonEmptyString(message['sourceMessageKey']) ||
    typeof message['identityStatus'] !== 'string' ||
    !VALID_IDENTITY_STATUSES.has(message['identityStatus']) ||
    typeof message['role'] !== 'string' ||
    !VALID_ROLES.has(message['role']) ||
    !isOptionalNonEmptyString(message['parentLogicalMessageId']) ||
    message['parentLogicalMessageId'] === message['logicalMessageId']
  ) {
    return false;
  }

  if (seenMessageIds.has(message['logicalMessageId'])) {
    return false;
  }
  seenMessageIds.add(message['logicalMessageId']);

  const versions = message['versions'];
  if (!Array.isArray(versions) || versions.length === 0) {
    return false;
  }

  const localVersionIds = new Set<string>();
  let activeCount = 0;
  let activeVersionInList: string | undefined;

  for (const version of versions) {
    if (!isValidMessageVersion(version, seenVersionIds)) {
      return false;
    }
    localVersionIds.add(version.versionId);
    if (version.selection === 'active') {
      activeCount += 1;
      activeVersionInList = version.versionId;
    }
  }

  if (activeCount > 1) {
    return false;
  }

  const activeVersionId = message['activeVersionId'];
  if (activeVersionId !== undefined) {
    if (
      !isNonEmptyString(activeVersionId) ||
      !localVersionIds.has(activeVersionId) ||
      activeVersionId !== activeVersionInList
    ) {
      return false;
    }
  } else if (activeCount > 0) {
    return false;
  }

  return true;
}

/**
 * Validates structural and semantic invariants of a normalized conversation record
 * without mutating the input or rejecting legitimate incomplete snapshots.
 */
export function isValidNormalizedConversation(
  conversation: NormalizedConversation,
): boolean {
  if (!isRecord(conversation)) {
    return false;
  }

  if (
    !isNonEmptyString(conversation['conversationId']) ||
    !isNonEmptyString(conversation['platform']) ||
    !isOptionalNonEmptyString(conversation['sourceConversationKey']) ||
    typeof conversation['identityStatus'] !== 'string' ||
    !VALID_IDENTITY_STATUSES.has(conversation['identityStatus']) ||
    !isNonNegativeFinite(conversation['updatedAt'])
  ) {
    return false;
  }

  const metadata = conversation['metadata'];
  if (
    !isRecord(metadata) ||
    (metadata['title'] !== undefined &&
      typeof metadata['title'] !== 'string') ||
    typeof metadata['interactionMode'] !== 'string' ||
    !VALID_INTERACTION_MODES.has(metadata['interactionMode'])
  ) {
    return false;
  }

  const model = metadata['model'];
  if (
    !isRecord(model) ||
    !isNonEmptyString(model['modelId']) ||
    typeof model['isUnknown'] !== 'boolean'
  ) {
    return false;
  }

  const capacity = model['contextWindowTokens'];
  if (
    capacity !== undefined &&
    (typeof capacity !== 'number' ||
      !Number.isFinite(capacity) ||
      capacity <= 0)
  ) {
    return false;
  }

  const provenance = conversation['provenance'];
  if (
    !isRecord(provenance) ||
    !isNonEmptyString(provenance['sourceId']) ||
    typeof provenance['sourceKind'] !== 'string' ||
    !VALID_SOURCE_KINDS.has(provenance['sourceKind']) ||
    !isNonEmptyString(provenance['adapterVersion'])
  ) {
    return false;
  }

  const completeness = conversation['completeness'];
  if (
    !isRecord(completeness) ||
    typeof completeness['level'] !== 'string' ||
    !VALID_COMPLETENESS_LEVELS.has(completeness['level']) ||
    typeof completeness['confidence'] !== 'string' ||
    !VALID_CONFIDENCE_LEVELS.has(completeness['confidence']) ||
    !Array.isArray(completeness['uncountedFactors']) ||
    completeness['uncountedFactors'].some((f) => typeof f !== 'string')
  ) {
    return false;
  }

  const messages = conversation['messages'];
  if (!Array.isArray(messages)) {
    return false;
  }

  const seenMessageIds = new Set<string>();
  const seenVersionIds = new Set<string>();

  for (const message of messages) {
    if (!isValidLogicalMessage(message, seenMessageIds, seenVersionIds)) {
      return false;
    }
  }

  return true;
}
