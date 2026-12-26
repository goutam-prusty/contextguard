import {
  createUnknownModelMetadata,
  isValidNormalizedConversation,
  type CompletenessLevel,
  type GenerationLifecycle,
  type IdentityStatus,
  type LogicalMessage,
  type MessageVersion,
  type NormalizedConversation,
  type NormalizedConversationEvent,
  type PlatformId,
  type SourceProvenance,
} from '../domain/types';

interface ReconciliationContext {
  readonly platform: PlatformId;
  readonly conversationIdentityStatus: IdentityStatus;
  readonly sourceConversationKey: string | undefined;
  readonly provenance: SourceProvenance;
}

function isPartialCompleteness(level: CompletenessLevel): boolean {
  return level === 'visible_dom_partial' || level === 'unknown';
}

function isTerminalLifecycle(lifecycle: GenerationLifecycle): boolean {
  return lifecycle === 'complete' || lifecycle === 'interrupted';
}

/**
 * Determines whether an incoming version update is safe to apply over an existing version.
 * Without an explicit monotonic sequence number in the event model, terminal states
 * (`complete`, `interrupted`) cannot be downgraded to `streaming` or `unknown`, and
 * conflicting terminal states (`complete` vs `interrupted`) are rejected conservatively.
 */
function canTransitionVersionLifecycle(
  existing: GenerationLifecycle,
  incoming: GenerationLifecycle,
): boolean {
  if (existing === incoming) {
    return true;
  }
  if (existing === 'unknown') {
    return true;
  }
  if (existing === 'streaming') {
    return incoming === 'complete' || incoming === 'interrupted';
  }
  // Existing is terminal (`complete` or `interrupted`): reject stale streaming or conflicting terminal updates.
  if (isTerminalLifecycle(existing)) {
    return false;
  }
  return false;
}

function canCrossSourceReconcile(
  existing: ReconciliationContext,
  incoming: ReconciliationContext,
): boolean {
  if (
    existing.conversationIdentityStatus !== 'resolved' ||
    incoming.conversationIdentityStatus !== 'resolved'
  ) {
    return false;
  }
  if (existing.platform !== incoming.platform) {
    return false;
  }
  if (existing.provenance.sourceId === incoming.provenance.sourceId) {
    return (
      existing.sourceConversationKey === undefined ||
      incoming.sourceConversationKey === undefined ||
      existing.sourceConversationKey === incoming.sourceConversationKey
    );
  }

  // Cross-source reconciliation requires verified matching sourceConversationKey on both sides.
  return (
    existing.sourceConversationKey !== undefined &&
    incoming.sourceConversationKey !== undefined &&
    existing.sourceConversationKey === incoming.sourceConversationKey
  );
}

function findMatchingMessageIndex(
  existingMessages: readonly LogicalMessage[],
  incoming: LogicalMessage,
  existingCtx: ReconciliationContext,
  incomingCtx: ReconciliationContext,
): number {
  if (incoming.identityStatus === 'unresolved_identity') {
    // Within an already-isolated unresolved record from the same source, allow idempotent match
    // by sourceMessageKey or logicalMessageId so repeated unresolved upserts do not duplicate.
    if (
      existingCtx.conversationIdentityStatus === 'unresolved_identity' &&
      existingCtx.provenance.sourceId === incomingCtx.provenance.sourceId &&
      existingCtx.platform === incomingCtx.platform
    ) {
      return existingMessages.findIndex(
        (msg) =>
          msg.identityStatus === 'unresolved_identity' &&
          ((incoming.sourceMessageKey !== undefined &&
            msg.sourceMessageKey === incoming.sourceMessageKey) ||
            (incoming.sourceMessageKey === undefined &&
              msg.sourceMessageKey === undefined &&
              msg.logicalMessageId === incoming.logicalMessageId)),
      );
    }
    return -1;
  }

  if (!canCrossSourceReconcile(existingCtx, incomingCtx)) {
    return -1;
  }

  const isSameSource =
    existingCtx.provenance.sourceId === incomingCtx.provenance.sourceId;

  return existingMessages.findIndex((msg) => {
    if (msg.identityStatus === 'unresolved_identity') {
      return false;
    }

    if (
      incoming.sourceMessageKey !== undefined &&
      msg.sourceMessageKey !== undefined
    ) {
      return msg.sourceMessageKey === incoming.sourceMessageKey;
    }

    if (!isSameSource) {
      return false;
    }

    if (
      incoming.sourceMessageKey === undefined &&
      msg.sourceMessageKey === undefined
    ) {
      return msg.logicalMessageId === incoming.logicalMessageId;
    }

    return false;
  });
}

function mergeVersions(
  existingVersions: readonly MessageVersion[],
  incomingVersions: readonly MessageVersion[],
  incomingActiveVersionId: string | undefined,
  existingActiveVersionId: string | undefined,
  isSameSource: boolean,
): {
  readonly versions: readonly MessageVersion[];
  readonly activeVersionId: string | undefined;
} {
  const merged = [...existingVersions];

  for (const incoming of incomingVersions) {
    const matchIdx = merged.findIndex((v) => {
      if (
        incoming.sourceVersionKey !== undefined &&
        v.sourceVersionKey !== undefined
      ) {
        return v.sourceVersionKey === incoming.sourceVersionKey;
      }
      if (!isSameSource) {
        return false;
      }
      if (
        incoming.sourceVersionKey === undefined &&
        v.sourceVersionKey === undefined
      ) {
        return v.versionId === incoming.versionId;
      }
      return false;
    });

    if (matchIdx >= 0) {
      const existingVersion = merged[matchIdx];
      if (
        existingVersion &&
        !canTransitionVersionLifecycle(
          existingVersion.lifecycle,
          incoming.lifecycle,
        )
      ) {
        // Stale or conflicting lifecycle update: preserve existing version and content,
        // while keeping independent branch selection intact.
        continue;
      }
      merged[matchIdx] = incoming;
    } else {
      merged.push(incoming);
    }
  }

  const targetActiveId = incomingActiveVersionId ?? existingActiveVersionId;
  if (targetActiveId === undefined) {
    return { versions: merged, activeVersionId: undefined };
  }

  const normalizedSelection = merged.map((v) => ({
    ...v,
    selection:
      v.versionId === targetActiveId
        ? ('active' as const)
        : ('inactive' as const),
  }));

  return { versions: normalizedSelection, activeVersionId: targetActiveId };
}

function mergeMessage(
  existing: LogicalMessage,
  incoming: LogicalMessage,
  isSameSource: boolean,
): LogicalMessage {
  const { versions, activeVersionId } = mergeVersions(
    existing.versions,
    incoming.versions,
    incoming.activeVersionId,
    existing.activeVersionId,
    isSameSource,
  );

  return {
    ...existing,
    ...incoming,
    versions,
    activeVersionId,
  };
}

function collectDescendantVersionIds(
  messages: readonly LogicalMessage[],
  seedVersionIds: readonly string[],
): ReadonlySet<string> {
  const childrenByParent = new Map<string, string[]>();
  const allVersionsById = new Map<string, MessageVersion>();

  for (const msg of messages) {
    for (const version of msg.versions) {
      allVersionsById.set(version.versionId, version);
      if (version.parentVersionId !== undefined) {
        const list = childrenByParent.get(version.parentVersionId) ?? [];
        list.push(version.versionId);
        childrenByParent.set(version.parentVersionId, list);
      }
    }
  }

  const visited = new Set<string>();
  const queue = [...seedVersionIds];

  while (queue.length > 0) {
    const currentId = queue.shift();
    if (currentId === undefined || visited.has(currentId)) {
      continue;
    }
    visited.add(currentId);

    const directChildren = childrenByParent.get(currentId) ?? [];
    for (const childId of directChildren) {
      if (!visited.has(childId)) {
        queue.push(childId);
      }
    }

    const versionObj = allVersionsById.get(currentId);
    if (versionObj) {
      for (const childId of versionObj.childVersionIds) {
        if (!visited.has(childId)) {
          queue.push(childId);
        }
      }
    }
  }

  return visited;
}

function buildDeterministicIsolatedKey(
  conversationId: string,
  kind: 'unresolved' | 'isolated',
  platform: PlatformId,
  sourceId: string,
  sourceConversationKey: string | undefined,
): string {
  return `${conversationId}#${kind}:${platform}:${sourceId}:${sourceConversationKey ?? 'no-conv-key'}`;
}

/**
 * Platform-neutral, in-memory conversation ledger.
 * Purely deterministic; contains no browser storage or extraction-source logic.
 */
export class ConversationLedger {
  private readonly conversations = new Map<string, NormalizedConversation>();

  getConversation(conversationId: string): NormalizedConversation | undefined {
    return this.conversations.get(conversationId);
  }

  listConversations(): readonly NormalizedConversation[] {
    return Array.from(this.conversations.values());
  }

  /**
   * Returns a coherent root-to-leaf active branch of versions.
   * Inactive sibling versions and descendants of inactive branches are never included.
   * When version-level lineage is absent across all messages, falls back conservatively
   * to active versions in message order without inventing parent relationships.
   */
  getActiveBranchVersions(conversationId: string): readonly MessageVersion[] {
    const conversation = this.conversations.get(conversationId);
    if (!conversation || conversation.messages.length === 0) {
      return [];
    }

    const activePerMessage: MessageVersion[] = [];
    for (const message of conversation.messages) {
      const selected =
        message.activeVersionId !== undefined
          ? message.versions.find(
              (v) =>
                v.versionId === message.activeVersionId &&
                v.selection === 'active',
            )
          : message.versions.find((v) => v.selection === 'active');

      if (selected) {
        activePerMessage.push(selected);
      }
    }

    if (activePerMessage.length === 0) {
      return [];
    }

    const hasAnyLineage = conversation.messages.some((m) =>
      m.versions.some((v) => v.parentVersionId !== undefined),
    );

    if (!hasAnyLineage) {
      return activePerMessage;
    }

    const rootCandidate = activePerMessage.find(
      (v) => v.parentVersionId === undefined,
    );
    if (!rootCandidate) {
      return [];
    }

    const path: MessageVersion[] = [rootCandidate];
    let currentId = rootCandidate.versionId;

    for (let step = 0; step < activePerMessage.length; step += 1) {
      const next = activePerMessage.find(
        (v) => v.parentVersionId === currentId && v.versionId !== currentId,
      );
      if (!next) {
        break;
      }
      path.push(next);
      currentId = next.versionId;
    }

    return path;
  }

  applyEvent(event: NormalizedConversationEvent): NormalizedConversation {
    switch (event.type) {
      case 'snapshot':
        return this.applySnapshot(event.conversation);
      case 'message_upsert':
        return this.applyMessageUpsert(event);
      case 'branch_switch':
        return this.applyBranchSwitch(event);
    }
  }

  private applySnapshot(
    incoming: NormalizedConversation,
  ): NormalizedConversation {
    if (!isValidNormalizedConversation(incoming)) {
      throw new Error('Invalid normalized conversation snapshot');
    }

    if (incoming.identityStatus === 'unresolved_identity') {
      const isolatedKey = buildDeterministicIsolatedKey(
        incoming.conversationId,
        'unresolved',
        incoming.platform,
        incoming.provenance.sourceId,
        incoming.sourceConversationKey,
      );
      const existingIsolated = this.conversations.get(isolatedKey);
      if (!existingIsolated) {
        const isolated: NormalizedConversation = {
          ...incoming,
          conversationId: isolatedKey,
        };
        this.conversations.set(isolatedKey, isolated);
        return isolated;
      }

      return this.mergeIntoExistingConversation(
        existingIsolated,
        { ...incoming, conversationId: isolatedKey },
        isolatedKey,
      );
    }

    const existing = this.conversations.get(incoming.conversationId);
    if (!existing) {
      this.conversations.set(incoming.conversationId, incoming);
      return incoming;
    }

    const existingCtx: ReconciliationContext = {
      platform: existing.platform,
      conversationIdentityStatus: existing.identityStatus,
      sourceConversationKey: existing.sourceConversationKey,
      provenance: existing.provenance,
    };
    const incomingCtx: ReconciliationContext = {
      platform: incoming.platform,
      conversationIdentityStatus: incoming.identityStatus,
      sourceConversationKey: incoming.sourceConversationKey,
      provenance: incoming.provenance,
    };

    if (!canCrossSourceReconcile(existingCtx, incomingCtx)) {
      const isolatedKey = buildDeterministicIsolatedKey(
        incoming.conversationId,
        'isolated',
        incoming.platform,
        incoming.provenance.sourceId,
        incoming.sourceConversationKey,
      );
      const isolated: NormalizedConversation = {
        ...incoming,
        conversationId: isolatedKey,
      };
      this.conversations.set(isolatedKey, isolated);
      return isolated;
    }

    return this.mergeIntoExistingConversation(
      existing,
      incoming,
      incoming.conversationId,
    );
  }

  private mergeIntoExistingConversation(
    existing: NormalizedConversation,
    incoming: NormalizedConversation,
    targetStorageKey: string,
  ): NormalizedConversation {
    const existingCtx: ReconciliationContext = {
      platform: existing.platform,
      conversationIdentityStatus: existing.identityStatus,
      sourceConversationKey: existing.sourceConversationKey,
      provenance: existing.provenance,
    };
    const incomingCtx: ReconciliationContext = {
      platform: incoming.platform,
      conversationIdentityStatus: incoming.identityStatus,
      sourceConversationKey: incoming.sourceConversationKey,
      provenance: incoming.provenance,
    };

    const isSameSource =
      existing.provenance.sourceId === incoming.provenance.sourceId;

    const mergedMessages = [...existing.messages];
    for (const msg of incoming.messages) {
      const idx = findMatchingMessageIndex(
        mergedMessages,
        msg,
        existingCtx,
        incomingCtx,
      );
      if (idx >= 0) {
        const current = mergedMessages[idx];
        if (current) {
          mergedMessages[idx] = mergeMessage(current, msg, isSameSource);
        }
      } else {
        mergedMessages.push(msg);
      }
    }

    const preserveExistingCompleteness =
      isPartialCompleteness(incoming.completeness.level) &&
      !isPartialCompleteness(existing.completeness.level);

    const updated: NormalizedConversation = {
      ...existing,
      ...incoming,
      metadata: {
        ...existing.metadata,
        ...incoming.metadata,
        title: incoming.metadata.title ?? existing.metadata.title,
        model: incoming.metadata.model.isUnknown
          ? existing.metadata.model
          : incoming.metadata.model,
      },
      messages: mergedMessages,
      completeness: preserveExistingCompleteness
        ? existing.completeness
        : incoming.completeness,
    };

    this.conversations.set(targetStorageKey, updated);
    return updated;
  }

  private applyMessageUpsert(
    event: Extract<NormalizedConversationEvent, { type: 'message_upsert' }>,
  ): NormalizedConversation {
    // Unresolved messages always route to a deterministic isolated record, never a resolved one.
    if (event.message.identityStatus === 'unresolved_identity') {
      const isolatedKey = buildDeterministicIsolatedKey(
        event.conversationId,
        'unresolved',
        event.platform,
        event.provenance.sourceId,
        event.sourceConversationKey,
      );
      return this.upsertIntoConversationKey(
        isolatedKey,
        event,
        'unresolved_identity',
      );
    }

    const existing = this.conversations.get(event.conversationId);
    if (!existing) {
      return this.upsertIntoConversationKey(
        event.conversationId,
        event,
        'resolved',
      );
    }

    const existingCtx: ReconciliationContext = {
      platform: existing.platform,
      conversationIdentityStatus: existing.identityStatus,
      sourceConversationKey: existing.sourceConversationKey,
      provenance: existing.provenance,
    };
    const incomingCtx: ReconciliationContext = {
      platform: event.platform,
      conversationIdentityStatus: 'resolved',
      // Never inherit existing.sourceConversationKey when omitted by the event.
      sourceConversationKey: event.sourceConversationKey,
      provenance: event.provenance,
    };

    if (!canCrossSourceReconcile(existingCtx, incomingCtx)) {
      const isolatedKey = buildDeterministicIsolatedKey(
        event.conversationId,
        'isolated',
        event.platform,
        event.provenance.sourceId,
        event.sourceConversationKey,
      );
      return this.upsertIntoConversationKey(isolatedKey, event, 'resolved');
    }

    return this.upsertIntoConversationKey(
      event.conversationId,
      event,
      'resolved',
    );
  }

  private upsertIntoConversationKey(
    storageKey: string,
    event: Extract<NormalizedConversationEvent, { type: 'message_upsert' }>,
    recordIdentityStatus: IdentityStatus,
  ): NormalizedConversation {
    const existing = this.conversations.get(storageKey);
    if (!existing) {
      const created: NormalizedConversation = {
        conversationId: storageKey,
        platform: event.platform,
        sourceConversationKey: event.sourceConversationKey,
        identityStatus: recordIdentityStatus,
        metadata: {
          title: undefined,
          model: createUnknownModelMetadata(),
          interactionMode: 'unknown',
        },
        messages: [event.message],
        provenance: event.provenance,
        completeness: event.completeness,
        updatedAt: event.updatedAt,
      };
      this.conversations.set(storageKey, created);
      return created;
    }

    const existingCtx: ReconciliationContext = {
      platform: existing.platform,
      conversationIdentityStatus: existing.identityStatus,
      sourceConversationKey: existing.sourceConversationKey,
      provenance: existing.provenance,
    };
    const incomingCtx: ReconciliationContext = {
      platform: event.platform,
      conversationIdentityStatus: recordIdentityStatus,
      sourceConversationKey: event.sourceConversationKey,
      provenance: event.provenance,
    };

    const isSameSource =
      existing.provenance.sourceId === event.provenance.sourceId;

    const messages = [...existing.messages];
    const idx = findMatchingMessageIndex(
      messages,
      event.message,
      existingCtx,
      incomingCtx,
    );
    if (idx >= 0) {
      const current = messages[idx];
      if (current) {
        messages[idx] = mergeMessage(current, event.message, isSameSource);
      }
    } else {
      messages.push(event.message);
    }

    const preserveCompleteness =
      isPartialCompleteness(event.completeness.level) &&
      !isPartialCompleteness(existing.completeness.level);

    const updated: NormalizedConversation = {
      ...existing,
      messages,
      provenance: event.provenance,
      completeness: preserveCompleteness
        ? existing.completeness
        : event.completeness,
      updatedAt: event.updatedAt,
    };

    this.conversations.set(storageKey, updated);
    return updated;
  }

  private applyBranchSwitch(
    event: Extract<NormalizedConversationEvent, { type: 'branch_switch' }>,
  ): NormalizedConversation {
    const existing = this.conversations.get(event.conversationId);
    if (!existing) {
      throw new Error(
        `Cannot switch branch for unknown conversation: ${event.conversationId}`,
      );
    }

    const targetMessage = existing.messages.find(
      (msg) => msg.logicalMessageId === event.logicalMessageId,
    );
    if (!targetMessage) {
      throw new Error(
        `Unknown logical message ${event.logicalMessageId} in conversation ${event.conversationId}`,
      );
    }

    const targetExists = targetMessage.versions.some(
      (v) => v.versionId === event.activeVersionId,
    );
    if (!targetExists) {
      throw new Error(
        `Unknown version ${event.activeVersionId} on message ${event.logicalMessageId}`,
      );
    }

    const deactivatedSiblingIds = targetMessage.versions
      .filter((v) => v.versionId !== event.activeVersionId)
      .map((v) => v.versionId);

    const deactivatedSubtree = collectDescendantVersionIds(
      existing.messages,
      deactivatedSiblingIds,
    );

    const messages = existing.messages.map((msg) => {
      if (msg.logicalMessageId === event.logicalMessageId) {
        return {
          ...msg,
          activeVersionId: event.activeVersionId,
          versions: msg.versions.map((v) => ({
            ...v,
            selection:
              v.versionId === event.activeVersionId
                ? ('active' as const)
                : ('inactive' as const),
          })),
        };
      }

      const hasDeactivatedVersion = msg.versions.some((v) =>
        deactivatedSubtree.has(v.versionId),
      );
      if (!hasDeactivatedVersion) {
        return msg;
      }

      const nextActiveVersionId =
        msg.activeVersionId !== undefined &&
        deactivatedSubtree.has(msg.activeVersionId)
          ? undefined
          : msg.activeVersionId;

      return {
        ...msg,
        activeVersionId: nextActiveVersionId,
        versions: msg.versions.map((v) =>
          deactivatedSubtree.has(v.versionId)
            ? { ...v, selection: 'inactive' as const }
            : v,
        ),
      };
    });

    const updated: NormalizedConversation = {
      ...existing,
      messages,
      updatedAt: event.updatedAt,
    };

    this.conversations.set(event.conversationId, updated);
    return updated;
  }
}
