import type { NormalizedConversation } from '../domain/types';

/**
 * Platform-neutral local persistence contract.
 * Core modules must not depend directly on chrome.storage, IndexedDB, or browser globals.
 */
export interface CoreStorage {
  getConversation(
    conversationId: string,
  ): Promise<NormalizedConversation | undefined>;
  saveConversation(conversation: NormalizedConversation): Promise<void>;
  listConversationIds(): Promise<readonly string[]>;
  deleteConversation(conversationId: string): Promise<void>;
}

/** In-memory storage implementation for deterministic core unit testing. */
export class InMemoryCoreStorage implements CoreStorage {
  private readonly conversations = new Map<string, NormalizedConversation>();

  getConversation(
    conversationId: string,
  ): Promise<NormalizedConversation | undefined> {
    return Promise.resolve(this.conversations.get(conversationId));
  }

  saveConversation(conversation: NormalizedConversation): Promise<void> {
    this.conversations.set(conversation.conversationId, conversation);
    return Promise.resolve();
  }

  listConversationIds(): Promise<readonly string[]> {
    return Promise.resolve(Array.from(this.conversations.keys()));
  }

  deleteConversation(conversationId: string): Promise<void> {
    this.conversations.delete(conversationId);
    return Promise.resolve();
  }
}
