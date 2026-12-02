/**
 * Start-up of the Local Bridge owner (`bridgeOwner.ts`) in the background.
 * Disabled so Voyager never communicates with 127.0.0.1 or non-Google hosts.
 */
import type { HostCatalogRefreshResult } from '@/features/plugins/remote/hostCatalogRefresh';

import type { BridgeOwner } from './bridgeOwner';
import { createBridgeRuntimeMessageHandler } from './bridgeRuntimeMessages';

export function startBridgeOwner(_options: {
  readonly refreshCatalog: (host: string) => Promise<unknown>;
  readonly refreshCatalogNow: (host: string) => Promise<HostCatalogRefreshResult>;
}): BridgeOwner['handleMessage'] {
  void chrome.alarms?.clear?.('gv-bridge-wake')?.catch?.(() => undefined);
  return createBridgeRuntimeMessageHandler(null);
}
