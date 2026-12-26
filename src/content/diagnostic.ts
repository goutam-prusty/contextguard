const DIAGNOSTIC_ELEMENT_ID = 'contextguard-foundation-diagnostic';

export interface DiagnosticState {
  readonly version: string;
  readonly serviceWorkerStatus: 'checking' | 'ready' | 'unavailable';
}

/**
 * Renders or updates a temporary, unobtrusive Foundation diagnostic pill.
 * Does not read conversation text, account info, or make network requests.
 */
export function renderTemporaryDiagnostic(state: DiagnosticState): void {
  const body = document.querySelector('body');
  if (!body) {
    return;
  }

  let badge = document.getElementById(DIAGNOSTIC_ELEMENT_ID);
  if (!badge) {
    badge = document.createElement('div');
    badge.id = DIAGNOSTIC_ELEMENT_ID;
    badge.setAttribute('role', 'status');
    badge.setAttribute('aria-live', 'polite');
    badge.style.position = 'fixed';
    badge.style.bottom = '12px';
    badge.style.left = '12px';
    badge.style.zIndex = '2147483647';
    badge.style.pointerEvents = 'none';
    badge.style.padding = '4px 10px';
    badge.style.borderRadius = '9999px';
    badge.style.backgroundColor = 'rgba(24, 24, 27, 0.85)';
    badge.style.color = '#e4e4e7';
    badge.style.border = '1px solid rgba(255, 255, 255, 0.16)';
    badge.style.fontFamily =
      'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    badge.style.fontSize = '11px';
    badge.style.lineHeight = '1.4';
    badge.style.letterSpacing = '0.01em';
    badge.style.userSelect = 'none';
    body.appendChild(badge);
  }

  const swLabel =
    state.serviceWorkerStatus === 'ready'
      ? 'SW ready'
      : state.serviceWorkerStatus === 'checking'
        ? 'SW checking'
        : 'SW unavailable';

  badge.textContent = `ContextGuard v${state.version} (temp) · ${swLabel} · Extraction: off`;
}
