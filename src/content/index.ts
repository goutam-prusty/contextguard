import {
  EXTENSION_VERSION,
  isPingResponse,
  SUPPORTED_ORIGIN,
  type PingRequest,
} from '../shared/messages';
import { renderTemporaryDiagnostic } from './diagnostic';

function bootstrapFoundation(): void {
  if (window.location.origin !== SUPPORTED_ORIGIN) {
    return;
  }

  renderTemporaryDiagnostic({
    version: EXTENSION_VERSION,
    serviceWorkerStatus: 'checking',
  });

  const ping: PingRequest = { type: 'CONTEXTGUARD_PING' };

  chrome.runtime.sendMessage(ping, (response: unknown) => {
    if (chrome.runtime.lastError || !isPingResponse(response)) {
      renderTemporaryDiagnostic({
        version: EXTENSION_VERSION,
        serviceWorkerStatus: 'unavailable',
      });
      return;
    }

    renderTemporaryDiagnostic({
      version: response.version,
      serviceWorkerStatus: response.status,
    });
  });
}

bootstrapFoundation();
