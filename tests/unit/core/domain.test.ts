import { describe, expect, it } from 'vitest';
import {
  createUnknownModelMetadata,
  isValidNormalizedConversation,
  type LogicalMessage,
  type MessageVersion,
  type NormalizedConversation,
} from '../../../src/core/domain/types';
import { InMemoryCoreStorage } from '../../../src/core/storage/storage';

function makeVersion(overrides: Partial<MessageVersion> = {}): MessageVersion {
  return {
    versionId: 'v-1',
    sourceVersionKey: 'src-v-1',
    origin: 'original',
    selection: 'active',
    lifecycle: 'complete',
    content: { text: 'Hello', hasUncountedAttachments: false },
    parentVersionId: undefined,
    childVersionIds: [],
    createdAt: 1000,
    updatedAt: 1000,
    observedAt: 1000,
    ...overrides,
  };
}

function makeConversation(
  overrides: Partial<NormalizedConversation> = {},
): NormalizedConversation {
  const version = makeVersion();
  const message: LogicalMessage = {
    logicalMessageId: 'm-1',
    sourceMessageKey: 'src-m-1',
    identityStatus: 'resolved',
    role: 'user',
    parentLogicalMessageId: undefined,
    versions: [version],
    activeVersionId: 'v-1',
  };

  return {
    conversationId: 'conv-1',
    platform: 'chatgpt',
    sourceConversationKey: 'src-conv-1',
    identityStatus: 'resolved',
    metadata: {
      title: undefined,
      model: createUnknownModelMetadata(),
      interactionMode: 'unknown',
    },
    messages: [message],
    provenance: {
      sourceId: 'synthetic-test-source',
      sourceKind: 'live_incremental',
      adapterVersion: '0.1.0',
    },
    completeness: {
      level: 'active_branch_only',
      confidence: 'medium',
      uncountedFactors: ['system_overhead_unknown'],
    },
    updatedAt: 1000,
    ...overrides,
  };
}

describe('Domain types, validation, and InMemoryCoreStorage', () => {
  it('validates a well-formed normalized conversation and preserves unknown metadata without mutating input', () => {
    const conversation = makeConversation();
    const snapshotBefore = JSON.stringify(conversation);

    expect(isValidNormalizedConversation(conversation)).toBe(true);
    expect(JSON.stringify(conversation)).toBe(snapshotBefore);
    expect(conversation.metadata.model.isUnknown).toBe(true);
    expect(conversation.metadata.model.contextWindowTokens).toBeUndefined();
    expect(conversation.metadata.title).toBeUndefined();
  });

  it('accepts valid incomplete lineage (e.g. partial snapshot referencing omitted earlier turn)', () => {
    const partialMsg: LogicalMessage = {
      logicalMessageId: 'm-5',
      sourceMessageKey: 'src-m-5',
      identityStatus: 'resolved',
      role: 'assistant',
      parentLogicalMessageId: 'm-4-omitted',
      versions: [
        makeVersion({
          versionId: 'v-5',
          parentVersionId: 'v-4-omitted',
        }),
      ],
      activeVersionId: 'v-5',
    };

    expect(
      isValidNormalizedConversation(
        makeConversation({
          messages: [partialMsg],
          completeness: {
            level: 'visible_dom_partial',
            confidence: 'low',
            uncountedFactors: ['virtualized_turns_omitted'],
          },
        }),
      ),
    ).toBe(true);
  });

  it('rejects conversations with missing IDs, empty versions, or invalid activeVersionId', () => {
    expect(
      isValidNormalizedConversation(makeConversation({ conversationId: '' })),
    ).toBe(false);

    const invalidMessage: LogicalMessage = {
      logicalMessageId: 'm-bad',
      sourceMessageKey: undefined,
      identityStatus: 'unresolved_identity',
      role: 'assistant',
      parentLogicalMessageId: undefined,
      versions: [makeVersion({ versionId: 'v-1' })],
      activeVersionId: 'v-missing',
    };

    expect(
      isValidNormalizedConversation(
        makeConversation({ messages: [invalidMessage] }),
      ),
    ).toBe(false);
  });

  it('rejects invalid platform, identityStatus, role, lifecycle, origin, and selection values', () => {
    expect(
      isValidNormalizedConversation(
        makeConversation({
          platform: '' as NormalizedConversation['platform'],
        }),
      ),
    ).toBe(false);

    expect(
      isValidNormalizedConversation(
        makeConversation({
          identityStatus: 'invalid' as NormalizedConversation['identityStatus'],
        }),
      ),
    ).toBe(false);

    const baseMsg: LogicalMessage = {
      logicalMessageId: 'm-1',
      sourceMessageKey: 'src-m-1',
      identityStatus: 'resolved',
      role: 'user',
      parentLogicalMessageId: undefined,
      versions: [makeVersion()],
      activeVersionId: 'v-1',
    };

    const badRoleMsg: LogicalMessage = {
      ...baseMsg,
      role: 'moderator' as LogicalMessage['role'],
    };
    expect(
      isValidNormalizedConversation(
        makeConversation({ messages: [badRoleMsg] }),
      ),
    ).toBe(false);

    const badVersionFields: LogicalMessage = {
      ...baseMsg,
      versions: [
        makeVersion({
          lifecycle: 'paused' as MessageVersion['lifecycle'],
        }),
      ],
    };
    expect(
      isValidNormalizedConversation(
        makeConversation({ messages: [badVersionFields] }),
      ),
    ).toBe(false);

    const badOrigin: LogicalMessage = {
      ...baseMsg,
      versions: [
        makeVersion({
          origin: 'forked' as MessageVersion['origin'],
        }),
      ],
    };
    expect(
      isValidNormalizedConversation(
        makeConversation({ messages: [badOrigin] }),
      ),
    ).toBe(false);

    const badSelection: LogicalMessage = {
      ...baseMsg,
      versions: [
        makeVersion({
          selection: 'selected' as MessageVersion['selection'],
        }),
      ],
    };
    expect(
      isValidNormalizedConversation(
        makeConversation({ messages: [badSelection] }),
      ),
    ).toBe(false);
  });

  it('rejects malformed nested provenance, completeness, non-finite timestamps, and invalid capacities', () => {
    expect(
      isValidNormalizedConversation(
        makeConversation({
          provenance: {
            sourceId: '',
            sourceKind: 'live_incremental',
            adapterVersion: '0.1.0',
          },
        }),
      ),
    ).toBe(false);

    expect(
      isValidNormalizedConversation(
        makeConversation({
          completeness: {
            level: 'partial' as NormalizedConversation['completeness']['level'],
            confidence: 'high',
            uncountedFactors: [],
          },
        }),
      ),
    ).toBe(false);

    expect(
      isValidNormalizedConversation(
        makeConversation({ updatedAt: Number.NaN }),
      ),
    ).toBe(false);

    expect(
      isValidNormalizedConversation(
        makeConversation({
          metadata: {
            title: 'Test',
            interactionMode: 'standard',
            model: {
              modelId: 'm',
              contextWindowTokens: -100,
              isUnknown: false,
            },
          },
        }),
      ),
    ).toBe(false);
  });

  it('rejects duplicate message/version IDs, cross-message activeVersionId, self-parenting, and contradictory selection', () => {
    const m1: LogicalMessage = {
      logicalMessageId: 'm-1',
      sourceMessageKey: 'src-1',
      identityStatus: 'resolved',
      role: 'user',
      parentLogicalMessageId: undefined,
      versions: [makeVersion({ versionId: 'v-1' })],
      activeVersionId: 'v-1',
    };
    const m1Dup: LogicalMessage = {
      ...m1,
      versions: [makeVersion({ versionId: 'v-2' })],
      activeVersionId: 'v-2',
    };
    expect(
      isValidNormalizedConversation(
        makeConversation({ messages: [m1, m1Dup] }),
      ),
    ).toBe(false);

    // Cross-message activeVersionId
    const m2WrongActive: LogicalMessage = {
      logicalMessageId: 'm-2',
      sourceMessageKey: 'src-2',
      identityStatus: 'resolved',
      role: 'assistant',
      parentLogicalMessageId: 'm-1',
      versions: [makeVersion({ versionId: 'v-2' })],
      activeVersionId: 'v-1',
    };
    expect(
      isValidNormalizedConversation(
        makeConversation({ messages: [m1, m2WrongActive] }),
      ),
    ).toBe(false);

    // Self-parenting version
    const selfParentMsg: LogicalMessage = {
      ...m1,
      versions: [makeVersion({ versionId: 'v-1', parentVersionId: 'v-1' })],
    };
    expect(
      isValidNormalizedConversation(
        makeConversation({ messages: [selfParentMsg] }),
      ),
    ).toBe(false);

    // Contradictory active selection (2 active versions in one message)
    const twoActiveMsg: LogicalMessage = {
      ...m1,
      versions: [
        makeVersion({ versionId: 'v-1', selection: 'active' }),
        makeVersion({ versionId: 'v-2', selection: 'active' }),
      ],
      activeVersionId: 'v-1',
    };
    expect(
      isValidNormalizedConversation(
        makeConversation({ messages: [twoActiveMsg] }),
      ),
    ).toBe(false);

    // Contradictory activeVersionId pointing to an inactive version
    const inactiveActiveRef: LogicalMessage = {
      ...m1,
      versions: [makeVersion({ versionId: 'v-1', selection: 'inactive' })],
      activeVersionId: 'v-1',
    };
    expect(
      isValidNormalizedConversation(
        makeConversation({ messages: [inactiveActiveRef] }),
      ),
    ).toBe(false);
  });

  it('separates version selection from generation lifecycle', () => {
    const streamingInactive = makeVersion({
      versionId: 'v-2',
      origin: 'regenerated',
      selection: 'inactive',
      lifecycle: 'interrupted',
    });
    expect(streamingInactive.selection).toBe('inactive');
    expect(streamingInactive.lifecycle).toBe('interrupted');
    expect(streamingInactive.origin).toBe('regenerated');
  });

  it('stores and retrieves normalized conversations via InMemoryCoreStorage', async () => {
    const storage = new InMemoryCoreStorage();
    const conversation = makeConversation();

    await storage.saveConversation(conversation);
    expect(await storage.listConversationIds()).toEqual(['conv-1']);
    expect(await storage.getConversation('conv-1')).toEqual(conversation);

    await storage.deleteConversation('conv-1');
    expect(await storage.getConversation('conv-1')).toBeUndefined();
  });
});
