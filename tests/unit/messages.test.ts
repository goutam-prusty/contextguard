import { describe, expect, it } from 'vitest';
import {
  createPongResponse,
  EXTENSION_VERSION,
  isPingRequest,
  isPingResponse,
  SUPPORTED_ORIGIN,
} from '../../src/shared/messages';

describe('Foundation runtime messages', () => {
  it('validates a canonical ping request and rejects invalid payloads', () => {
    expect(isPingRequest({ type: 'CONTEXTGUARD_PING' })).toBe(true);
    expect(isPingRequest({ type: 'OTHER' })).toBe(false);
    expect(isPingRequest(null)).toBe(false);
    expect(isPingRequest('CONTEXTGUARD_PING')).toBe(false);
  });

  it('creates and validates the Foundation pong response', () => {
    const response = createPongResponse();
    expect(response).toEqual({
      type: 'CONTEXTGUARD_PONG',
      status: 'ready',
      version: EXTENSION_VERSION,
      extractionImplemented: false,
    });
    expect(isPingResponse(response)).toBe(true);
    expect(isPingResponse({ type: 'CONTEXTGUARD_PONG', status: 'ready' })).toBe(
      false,
    );
  });

  it('restricts supported origin to https://chatgpt.com', () => {
    expect(SUPPORTED_ORIGIN).toBe('https://chatgpt.com');
  });
});
