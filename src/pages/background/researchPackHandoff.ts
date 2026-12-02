/**
 * Background side of "Continue in ChatGPT / Claude" (see
 * `features/researchPack/services/handoff.ts`). Opens the new chat tab, keeps
 * the one-shot record for it, and hands the record to Voyager's content script
 * on that tab once.
 */
import {
  HANDOFF_MESSAGES,
  type HandoffBroker,
  type HandoffStorageArea,
  type HandoffTarget,
  createHandoffBroker,
  handoffAlarmName,
  parseHandoffMessage,
  tabIdFromHandoffAlarm,
} from '@/features/researchPack/services/handoff';

/** Whether a sender is Voyager's content script on a Gemini page (the research pack owner's rule). */
export type GeminiSenderCheck = (sender: chrome.runtime.MessageSender) => boolean;

/**
 * `storage.session` keeps the pack in memory only, gone when the browser
 * closes, and at its default access level out of reach of content scripts, so
 * a page can only get it by claiming through this owner. There is no
 * `storage.local` fallback: plaintext there would outlive a failed alarm and a
 * browser restart. Chrome before 102 and Safari before 16.4 lack it (Firefox
 * has it from 115, our floor); they get null and take the clipboard path.
 */
export function handoffArea(
  storage: typeof chrome.storage = chrome.storage,
): HandoffStorageArea | null {
  const area = (storage as { session?: chrome.storage.StorageArea }).session;
  if (!area) return null;
  return {
    get: (keys) => area.get(keys),
    set: (items) => area.set(items),
    remove: (keys) => area.remove(keys),
  };
}

export interface ReceiverReadinessApi {
  containsOrigin: (origin: string) => Promise<boolean>;
  /** Undefined when the browser cannot list registered content scripts. */
  registeredMatches: () => Promise<(readonly string[])[] | undefined>;
}

const browserReadinessApi: ReceiverReadinessApi = {
  containsOrigin: async () => false,
  registeredMatches: async () => [],
};

export async function isHandoffReceiverReady(
  _target: HandoffTarget,
  _api: ReceiverReadinessApi = browserReadinessApi,
): Promise<boolean> {
  return false;
}

export function handleResearchPackHandoffMessage(
  _broker: HandoffBroker,
  message: unknown,
  _sender: chrome.runtime.MessageSender,
  _isGeminiSender: GeminiSenderCheck,
): Promise<unknown> | null {
  const parsed = parseHandoffMessage(message);
  if (!parsed) return null;
  switch (parsed.type) {
    case HANDOFF_MESSAGES.status:
      return Promise.resolve({ chatgpt: false, claude: false });
    case HANDOFF_MESSAGES.open:
      return Promise.resolve({ ok: false, reason: 'unavailable' });
    case HANDOFF_MESSAGES.peek:
      return Promise.resolve({ ok: false, pending: null });
    case HANDOFF_MESSAGES.claim:
      return Promise.resolve({ ok: false });
  }
}

export function startResearchPackHandoff(isGeminiSender: GeminiSenderCheck): void {
  const broker = createHandoffBroker({
    area: handoffArea(),
    isReceiverReady: isHandoffReceiverReady,
    openTab: async () => undefined,
    scheduleExpiry: async () => {},
    clearExpiry: async (tabId) => {
      await chrome.alarms?.clear?.(handoffAlarmName(tabId));
    },
  });

  void broker.sweep().catch(() => undefined);

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const pending = handleResearchPackHandoffMessage(broker, message, sender, isGeminiSender);
    if (!pending) return undefined;
    void pending.then(sendResponse, () => sendResponse({ ok: false }));
    return true;
  });

  chrome.alarms?.onAlarm?.addListener((alarm) => {
    const tabId = tabIdFromHandoffAlarm(alarm.name);
    if (tabId !== null) void broker.expire(tabId).catch(() => undefined);
  });

  chrome.tabs?.onRemoved?.addListener((tabId) => {
    void broker.discard(tabId).catch(() => undefined);
  });
}
