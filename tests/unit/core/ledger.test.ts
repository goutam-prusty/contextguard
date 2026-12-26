import { describe, expect, it } from 'vitest';
import {
  createUnknownModelMetadata,
  type CompletenessMetadata,
  type LogicalMessage,
  type MessageVersion,
  type NormalizedConversation,
  type SourceProvenance,
} from '../../../src/core/domain/types';
import { ConversationLedger } from '../../../src/core/ledger/conversationLedger';

const liveProvenance: SourceProvenance = {
  sourceId: 'synthetic-live',
  sourceKind: 'live_incremental',
  adapterVersion: '0.1.0',
};

const importProvenance: SourceProvenance = {
  sourceId: 'synthetic-import',
  sourceKind: 'imported_snapshot',
  adapterVersion: '0.1.0',
};

const otherLiveProvenance: SourceProvenance = {
  sourceId: 'synthetic-live-other',
  sourceKind: 'live_incremental',
  adapterVersion: '0.1.0',
};

const completeTree: CompletenessMetadata = {
  level: 'complete_tree',
  confidence: 'high',
  uncountedFactors: [],
};

const partialDom: CompletenessMetadata = {
  level: 'visible_dom_partial',
  confidence: 'low',
  uncountedFactors: ['virtualized_turns_omitted'],
};

function makeVersion(
  versionId: string,
  text: string,
  overrides: Partial<MessageVersion> = {},
): MessageVersion {
  return {
    versionId,
    sourceVersionKey: `key-${versionId}`,
    origin: 'original',
    selection: 'active',
    lifecycle: 'complete',
    content: { text, hasUncountedAttachments: false },
    parentVersionId: undefined,
    childVersionIds: [],
    createdAt: 1000,
    updatedAt: 1000,
    observedAt: 1000,
    ...overrides,
  };
}

function makeMessage(
  logicalMessageId: string,
  versions: readonly MessageVersion[],
  overrides: Partial<LogicalMessage> = {},
): LogicalMessage {
  return {
    logicalMessageId,
    sourceMessageKey: `src-${logicalMessageId}`,
    identityStatus: 'resolved',
    role: 'user',
    parentLogicalMessageId: undefined,
    versions,
    activeVersionId: versions[0]?.versionId,
    ...overrides,
  };
}

function makeConversation(
  messages: readonly LogicalMessage[],
  overrides: Partial<NormalizedConversation> = {},
): NormalizedConversation {
  return {
    conversationId: 'conv-1',
    platform: 'chatgpt',
    sourceConversationKey: 'src-conv-1',
    identityStatus: 'resolved',
    metadata: {
      title: 'Synthetic Chat',
      model: createUnknownModelMetadata(),
      interactionMode: 'standard',
    },
    messages,
    provenance: liveProvenance,
    completeness: completeTree,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('ConversationLedger — Basic & Incomplete Updates', () => {
  it('creates a new conversation and tracks a simple linear conversation', () => {
    const ledger = new ConversationLedger();
    const m1 = makeMessage('m-1', [makeVersion('v-1', 'Hi')]);
    const m2 = makeMessage(
      'm-2',
      [makeVersion('v-2', 'Hello!', { parentVersionId: 'v-1' })],
      { role: 'assistant', parentLogicalMessageId: 'm-1' },
    );

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([m1, m2]),
    });

    expect(ledger.getConversation('conv-1')?.messages).toHaveLength(2);
    expect(
      ledger.getActiveBranchVersions('conv-1').map((v) => v.versionId),
    ).toEqual(['v-1', 'v-2']);
  });

  it('preserves previously accepted messages and completeness when an incomplete update arrives', () => {
    const ledger = new ConversationLedger();
    const m1 = makeMessage('m-1', [makeVersion('v-1', 'Turn 1')]);
    const m2 = makeMessage(
      'm-2',
      [makeVersion('v-2', 'Turn 2', { parentVersionId: 'v-1' })],
      { role: 'assistant' },
    );

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([m1, m2], {
        provenance: importProvenance,
        completeness: completeTree,
      }),
    });

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([m2], {
        provenance: liveProvenance,
        completeness: partialDom,
        metadata: {
          title: undefined,
          model: createUnknownModelMetadata(),
          interactionMode: 'standard',
        },
      }),
    });

    const stored = ledger.getConversation('conv-1');
    expect(stored?.messages).toHaveLength(2);
    expect(stored?.completeness.level).toBe('complete_tree');
    expect(stored?.metadata.title).toBe('Synthetic Chat');
    expect(stored?.provenance.sourceKind).toBe('live_incremental');
  });
});

describe('ConversationLedger — Branch Lineage & Active-Branch Selection (Finding A)', () => {
  it('handles regenerated sibling versions and switching between them', () => {
    const ledger = new ConversationLedger();
    const m1 = makeMessage('m-1', [makeVersion('v-1', 'Prompt')]);
    const v2a = makeVersion('v-2a', 'Answer A', {
      origin: 'original',
      selection: 'active',
      parentVersionId: 'v-1',
    });
    const v2b = makeVersion('v-2b', 'Answer B', {
      origin: 'regenerated',
      selection: 'inactive',
      parentVersionId: 'v-1',
    });

    const m2 = makeMessage('m-2', [v2a, v2b], {
      role: 'assistant',
      parentLogicalMessageId: 'm-1',
      activeVersionId: 'v-2a',
    });

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([m1, m2]),
    });

    expect(
      ledger.getActiveBranchVersions('conv-1').map((v) => v.versionId),
    ).toEqual(['v-1', 'v-2a']);

    ledger.applyEvent({
      type: 'branch_switch',
      conversationId: 'conv-1',
      logicalMessageId: 'm-2',
      activeVersionId: 'v-2b',
      updatedAt: 2000,
    });

    const activePath = ledger.getActiveBranchVersions('conv-1');
    expect(activePath.map((v) => v.versionId)).toEqual(['v-1', 'v-2b']);
    expect(activePath.every((v) => v.selection === 'active')).toBe(true);
  });

  it('deactivates downstream descendants across multiple branch levels when switching branches', () => {
    const ledger = new ConversationLedger();
    const m1 = makeMessage('m-1', [makeVersion('v-1', 'Root')]);
    const v2a = makeVersion('v-2a', 'Branch A', {
      selection: 'active',
      parentVersionId: 'v-1',
    });
    const v2b = makeVersion('v-2b', 'Branch B', {
      origin: 'edited',
      selection: 'inactive',
      parentVersionId: 'v-1',
    });
    const m2 = makeMessage('m-2', [v2a, v2b], { activeVersionId: 'v-2a' });

    const v3a = makeVersion('v-3a', 'Follow-up on A', {
      selection: 'active',
      parentVersionId: 'v-2a',
    });
    const v3b = makeVersion('v-3b', 'Follow-up on B', {
      selection: 'inactive',
      parentVersionId: 'v-2b',
    });
    const m3 = makeMessage('m-3', [v3a, v3b], { activeVersionId: 'v-3a' });

    const v4a = makeVersion('v-4a', 'Deep reply on A', {
      selection: 'active',
      parentVersionId: 'v-3a',
    });
    const m4 = makeMessage('m-4', [v4a], { activeVersionId: 'v-4a' });

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([m1, m2, m3, m4]),
    });

    ledger.applyEvent({
      type: 'branch_switch',
      conversationId: 'conv-1',
      logicalMessageId: 'm-2',
      activeVersionId: 'v-2b',
      updatedAt: 3000,
    });

    const activeAfterSwitch = ledger.getActiveBranchVersions('conv-1');
    expect(activeAfterSwitch.map((v) => v.versionId)).toEqual(['v-1', 'v-2b']);

    const stored = ledger.getConversation('conv-1');
    expect(
      stored?.messages[2]?.versions.find((v) => v.versionId === 'v-3a')
        ?.selection,
    ).toBe('inactive');
    expect(
      stored?.messages[3]?.versions.find((v) => v.versionId === 'v-4a')
        ?.selection,
    ).toBe('inactive');
    expect(
      stored?.messages[2]?.versions.find((v) => v.versionId === 'v-3b')?.content
        .text,
    ).toBe('Follow-up on B');
  });

  it('handles incomplete or missing lineage conservatively without inventing parents', () => {
    const ledger = new ConversationLedger();
    const m1 = makeMessage('m-1', [makeVersion('v-1', 'Turn 1')]);
    const m2 = makeMessage('m-2', [makeVersion('v-2', 'Turn 2')], {
      role: 'assistant',
    });

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([m1, m2], { completeness: partialDom }),
    });

    expect(
      ledger.getActiveBranchVersions('conv-1').map((v) => v.versionId),
    ).toEqual(['v-1', 'v-2']);
  });
});

describe('ConversationLedger — Source-Aware Incremental Upsert & Reconciliation (Correction 1)', () => {
  it('updates idempotently when same source, resolved conversation, and stable keys match', () => {
    const ledger = new ConversationLedger();
    const m1 = makeMessage('m-1', [makeVersion('v-1', 'Hi')]);
    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([m1]),
    });

    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-1', [makeVersion('v-1', 'Hi updated')]),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 2000,
    });

    const stored = ledger.getConversation('conv-1');
    expect(stored?.messages).toHaveLength(1);
    expect(stored?.messages[0]?.versions[0]?.content.text).toBe('Hi updated');
  });

  it('does not reconcile across different sources when incoming sourceConversationKey is omitted, and leaves existing key unchanged', () => {
    const ledger = new ConversationLedger();
    const m1 = makeMessage('m-1', [makeVersion('v-1', 'Original')]);
    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([m1], {
        sourceConversationKey: 'verified-conv-key',
      }),
    });

    // Different source, missing sourceConversationKey -> must NOT inherit existing key or merge
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: undefined,
      message: makeMessage('m-1', [makeVersion('v-1', 'Hijacked?')]),
      provenance: otherLiveProvenance,
      completeness: partialDom,
      updatedAt: 2000,
    });

    expect(ledger.listConversations()).toHaveLength(2);
    const original = ledger.getConversation('conv-1');
    expect(original?.sourceConversationKey).toBe('verified-conv-key');
    expect(original?.messages[0]?.versions[0]?.content.text).toBe('Original');
  });

  it('never merges different sources with matching message key when conversation key differs or platform differs', () => {
    const ledger = new ConversationLedger();
    const m1 = makeMessage('m-1', [makeVersion('v-1', 'Hello')]);

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([m1], {
        conversationId: 'conv-1',
        sourceConversationKey: 'src-conv-1',
        platform: 'chatgpt',
      }),
    });

    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-2',
      message: makeMessage('m-1', [makeVersion('v-1', 'Other conv')]),
      provenance: otherLiveProvenance,
      completeness: completeTree,
      updatedAt: 2000,
    });

    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'claude',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-1', [makeVersion('v-1', 'Other platform')]),
      provenance: otherLiveProvenance,
      completeness: completeTree,
      updatedAt: 3000,
    });

    expect(ledger.listConversations()).toHaveLength(3);
    expect(
      ledger.getConversation('conv-1')?.messages[0]?.versions[0]?.content.text,
    ).toBe('Hello');
  });

  it('reconciles across imported and live sources only when verified stable keys match', () => {
    const ledger = new ConversationLedger();
    const importedMsg = makeMessage(
      'imp-m1',
      [makeVersion('imp-v1', 'Original', { sourceVersionKey: 'stable-v1' })],
      { sourceMessageKey: 'stable-m1' },
    );

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([importedMsg], {
        sourceConversationKey: 'verified-conv-key',
        provenance: importProvenance,
      }),
    });

    const liveMsg = makeMessage(
      'live-m1',
      [
        makeVersion('live-v1', 'Updated live', {
          sourceVersionKey: 'stable-v1',
        }),
      ],
      { sourceMessageKey: 'stable-m1' },
    );

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([liveMsg], {
        sourceConversationKey: 'verified-conv-key',
        provenance: liveProvenance,
      }),
    });

    expect(ledger.listConversations()).toHaveLength(1);
    expect(
      ledger.getConversation('conv-1')?.messages[0]?.versions[0]?.content.text,
    ).toBe('Updated live');
  });

  it('never merges same sourceVersionKey on unrelated messages or repeated text with missing keys', () => {
    const ledger = new ConversationLedger();
    const m1 = makeMessage(
      'm-1',
      [makeVersion('v-1', 'yes', { sourceVersionKey: 'shared-vkey' })],
      { sourceMessageKey: 'msg-key-1' },
    );
    const m2 = makeMessage(
      'm-2',
      [makeVersion('v-2', 'yes', { sourceVersionKey: 'shared-vkey' })],
      { sourceMessageKey: 'msg-key-2' },
    );

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([m1]),
    });
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: m2,
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 2000,
    });

    expect(ledger.getConversation('conv-1')?.messages).toHaveLength(2);

    const keylessMsg = makeMessage(
      'm-keyless',
      [makeVersion('v-k1', 'yes', { sourceVersionKey: undefined })],
      { sourceMessageKey: undefined },
    );
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: keylessMsg,
      provenance: otherLiveProvenance,
      completeness: partialDom,
      updatedAt: 3000,
    });

    expect(ledger.getConversation('conv-1')?.messages).toHaveLength(3);
    expect(ledger.listConversations()).toHaveLength(1);
  });
});

describe('ConversationLedger — Unresolved/Resolved Isolation for Incremental Events & Snapshots (Correction 2)', () => {
  it('isolates unresolved and resolved message_upserts symmetrically without coexisting in one record', () => {
    // Order 1: Resolved first, unresolved second
    const ledger1 = new ConversationLedger();
    const resolvedMsg = makeMessage('m-1', [makeVersion('v-1', 'Resolved')], {
      sourceMessageKey: 'shared-key',
    });
    const unresolvedMsg = makeMessage(
      'm-u',
      [makeVersion('v-u', 'Unresolved')],
      {
        sourceMessageKey: 'shared-key',
        identityStatus: 'unresolved_identity',
      },
    );

    ledger1.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: resolvedMsg,
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 1000,
    });
    ledger1.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: unresolvedMsg,
      provenance: otherLiveProvenance,
      completeness: partialDom,
      updatedAt: 2000,
    });

    expect(ledger1.listConversations()).toHaveLength(2);
    expect(
      ledger1
        .getConversation('conv-1')
        ?.messages.every((m) => m.identityStatus === 'resolved'),
    ).toBe(true);

    // Order 2: Unresolved first, resolved second
    const ledger2 = new ConversationLedger();
    ledger2.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: unresolvedMsg,
      provenance: otherLiveProvenance,
      completeness: partialDom,
      updatedAt: 1000,
    });
    ledger2.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: resolvedMsg,
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 2000,
    });

    expect(ledger2.listConversations()).toHaveLength(2);
    expect(ledger2.getConversation('conv-1')?.identityStatus).toBe('resolved');
    expect(
      ledger2
        .listConversations()
        .find((c) => c.identityStatus === 'unresolved_identity')?.provenance
        .sourceId,
    ).toBe('synthetic-live-other');
  });

  it('keeps repeated unresolved message_upserts idempotent within their deterministic isolated record', () => {
    const ledger = new ConversationLedger();
    const u1 = makeMessage('m-u', [makeVersion('v-u', 'Draft 1')], {
      sourceMessageKey: undefined,
      identityStatus: 'unresolved_identity',
    });
    const u2 = makeMessage('m-u', [makeVersion('v-u', 'Draft 2')], {
      sourceMessageKey: undefined,
      identityStatus: 'unresolved_identity',
    });

    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      message: u1,
      provenance: liveProvenance,
      completeness: partialDom,
      updatedAt: 1000,
    });
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      message: u2,
      provenance: liveProvenance,
      completeness: partialDom,
      updatedAt: 2000,
    });

    expect(ledger.listConversations()).toHaveLength(1);
    const isolated = ledger.listConversations()[0];
    expect(isolated?.messages).toHaveLength(1);
    expect(isolated?.messages[0]?.versions[0]?.content.text).toBe('Draft 2');
  });

  it('isolates unresolved and resolved snapshots symmetrically regardless of arrival order', () => {
    const ledger = new ConversationLedger();
    const resolvedMsg = makeMessage('m-1', [makeVersion('v-1', 'Hello')]);
    const unresolvedMsg = makeMessage('m-u', [makeVersion('v-u', 'Hello')], {
      identityStatus: 'unresolved_identity',
    });

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([unresolvedMsg], {
        identityStatus: 'unresolved_identity',
      }),
    });
    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([resolvedMsg], {
        identityStatus: 'resolved',
      }),
    });

    expect(ledger.listConversations()).toHaveLength(2);
    expect(ledger.getConversation('conv-1')?.identityStatus).toBe('resolved');
  });
});

describe('ConversationLedger — Streaming Ordering & Lifecycle Safety (Correction 3)', () => {
  it('allows streaming -> complete, streaming -> interrupted, and duplicate streaming/terminal updates', () => {
    const ledger = new ConversationLedger();
    const streamingV1 = makeVersion('v-1', 'Hel', { lifecycle: 'streaming' });
    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([makeMessage('m-1', [streamingV1])]),
    });

    // Duplicate streaming update
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-1', [
        makeVersion('v-1', 'Hello', { lifecycle: 'streaming' }),
      ]),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 1500,
    });
    expect(
      ledger.getConversation('conv-1')?.messages[0]?.versions[0]?.content.text,
    ).toBe('Hello');

    // streaming -> complete
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-1', [
        makeVersion('v-1', 'Hello world!', { lifecycle: 'complete' }),
      ]),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 2000,
    });
    expect(
      ledger.getConversation('conv-1')?.messages[0]?.versions[0]?.lifecycle,
    ).toBe('complete');

    // Duplicate terminal update (complete -> complete)
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-1', [
        makeVersion('v-1', 'Hello world!', { lifecycle: 'complete' }),
      ]),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 2100,
    });
    expect(
      ledger.getConversation('conv-1')?.messages[0]?.versions[0]?.lifecycle,
    ).toBe('complete');

    // Separate message: streaming -> interrupted
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-2', [
        makeVersion('v-2', 'Partial...', { lifecycle: 'streaming' }),
      ]),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 2200,
    });
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-2', [
        makeVersion('v-2', 'Partial stopped', { lifecycle: 'interrupted' }),
      ]),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 2300,
    });
    expect(
      ledger.getConversation('conv-1')?.messages[1]?.versions[0]?.lifecycle,
    ).toBe('interrupted');
  });

  it('rejects stale streaming or ambiguous/conflicting terminal updates and preserves existing content', () => {
    const ledger = new ConversationLedger();
    const completeV1 = makeVersion('v-1', 'Final answer', {
      lifecycle: 'complete',
    });
    const interruptedV2 = makeVersion('v-2', 'Stopped answer', {
      lifecycle: 'interrupted',
    });

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([
        makeMessage('m-1', [completeV1]),
        makeMessage('m-2', [interruptedV2]),
      ]),
    });

    // Stale streaming after complete
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-1', [
        makeVersion('v-1', 'Stale chunk', { lifecycle: 'streaming' }),
      ]),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 3000,
    });

    // Conflicting complete -> interrupted
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-1', [
        makeVersion('v-1', 'Conflicting', { lifecycle: 'interrupted' }),
      ]),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 3100,
    });

    // Ambiguous unknown after complete
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-1', [
        makeVersion('v-1', 'Ambiguous', { lifecycle: 'unknown' }),
      ]),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 3200,
    });

    // Stale streaming after interrupted
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage('m-2', [
        makeVersion('v-2', 'Stale chunk 2', { lifecycle: 'streaming' }),
      ]),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 3300,
    });

    const m1Ver = ledger.getConversation('conv-1')?.messages[0]?.versions[0];
    expect(m1Ver?.lifecycle).toBe('complete');
    expect(m1Ver?.content.text).toBe('Final answer');

    const m2Ver = ledger.getConversation('conv-1')?.messages[1]?.versions[0];
    expect(m2Ver?.lifecycle).toBe('interrupted');
    expect(m2Ver?.content.text).toBe('Stopped answer');
  });

  it('keeps branch selection independent of lifecycle rejection', () => {
    const ledger = new ConversationLedger();
    const v1 = makeVersion('v-1', 'Final A', {
      lifecycle: 'complete',
      selection: 'active',
    });
    const v2 = makeVersion('v-2', 'Final B', {
      origin: 'regenerated',
      lifecycle: 'complete',
      selection: 'inactive',
    });

    ledger.applyEvent({
      type: 'snapshot',
      conversation: makeConversation([
        makeMessage('m-1', [v1, v2], { activeVersionId: 'v-1' }),
      ]),
    });

    // Stale streaming update for v-1 while switching activeVersionId to v-2
    ledger.applyEvent({
      type: 'message_upsert',
      conversationId: 'conv-1',
      platform: 'chatgpt',
      sourceConversationKey: 'src-conv-1',
      message: makeMessage(
        'm-1',
        [
          makeVersion('v-1', 'Stale A', {
            lifecycle: 'streaming',
            selection: 'inactive',
          }),
        ],
        { activeVersionId: 'v-2' },
      ),
      provenance: liveProvenance,
      completeness: completeTree,
      updatedAt: 4000,
    });

    const versions = ledger.getConversation('conv-1')?.messages[0]?.versions;
    const storedV1 = versions?.find((v) => v.versionId === 'v-1');
    const storedV2 = versions?.find((v) => v.versionId === 'v-2');

    expect(storedV1?.lifecycle).toBe('complete');
    expect(storedV1?.content.text).toBe('Final A');
    expect(storedV1?.selection).toBe('inactive');
    expect(storedV2?.selection).toBe('active');
  });
});
