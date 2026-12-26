export const EXTENSION_VERSION = '0.1.0';
export const SUPPORTED_ORIGIN = 'https://chatgpt.com';

export interface PingRequest {
  readonly type: 'CONTEXTGUARD_PING';
}

export interface PingResponse {
  readonly type: 'CONTEXTGUARD_PONG';
  readonly status: 'ready';
  readonly version: string;
  readonly extractionImplemented: false;
}

/** Validates an untrusted runtime message as a ContextGuard ping request. */
export function isPingRequest(value: unknown): value is PingRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    value.type === 'CONTEXTGUARD_PING'
  );
}

/** Validates an untrusted runtime response as a ContextGuard pong response. */
export function isPingResponse(value: unknown): value is PingResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    candidate['type'] === 'CONTEXTGUARD_PONG' &&
    candidate['status'] === 'ready' &&
    typeof candidate['version'] === 'string' &&
    candidate['extractionImplemented'] === false
  );
}

/** Creates the canonical Foundation ping response. */
export function createPongResponse(): PingResponse {
  return {
    type: 'CONTEXTGUARD_PONG',
    status: 'ready',
    version: EXTENSION_VERSION,
    extractionImplemented: false,
  };
}
