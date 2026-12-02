import { act } from 'react';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StorageKeys } from '@/core/types/common';
import { OFFICIAL_PLUGIN_IDS } from '@/features/plugins/sites/featureOwners';
import { TRANSLATIONS } from '@/utils/translations';

import {
  MERMAID_SWITCH,
  type PopupHarness,
  createPopupExtensionApiMock,
  pluginRow,
  setupPopupHarness,
} from './helpers/popupTestHarness';

const extensionApi = vi.hoisted(() => ({
  storage: {
    sync: { get: vi.fn(), set: vi.fn(), remove: vi.fn(), getBytesInUse: vi.fn() },
    local: { get: vi.fn(), set: vi.fn(), remove: vi.fn(), getBytesInUse: vi.fn() },
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  tabs: { get: vi.fn(), query: vi.fn(), sendMessage: vi.fn(), create: vi.fn() },
  runtime: {
    id: 'test-extension-id',
    getManifest: vi.fn(),
    getURL: vi.fn((path: string) => `chrome-extension://test-extension-id/${path}`),
    sendMessage: vi.fn(),
    onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  permissions: { contains: vi.fn(), request: vi.fn() },
  notifications: { create: vi.fn() },
  i18n: { getUILanguage: vi.fn(() => 'en'), getMessage: vi.fn((key: string) => key) },
}));

vi.mock('webextension-polyfill', () => ({ default: extensionApi }));

describe('Popup site isolation and search state', () => {
  let harness: PopupHarness;

  beforeEach(() => {
    harness = setupPopupHarness(extensionApi as ReturnType<typeof createPopupExtensionApiMock>);
  });

  afterEach(async () => {
    await harness.unmount();
  });

  it('keeps the native local plugins entry off non-Google sites and shows only the Google-only notice', async () => {
    await harness.mount();
    expect(harness.container.textContent).toContain(TRANSLATIONS.en.localPluginsNativeHint);
    await harness.remount();
    extensionApi.tabs.query.mockResolvedValue([{ id: 9, url: 'https://claude.ai/new' }]);
    await harness.mount();
    expect(harness.container.textContent).not.toContain(TRANSLATIONS.en.localPluginsNativeHint);
    expect(harness.container.textContent).not.toContain(TRANSLATIONS.en.localPluginsTitle);
    expect(harness.container.textContent).toContain(TRANSLATIONS.en.geminiOnlyNotice);
  });

  it.each([
    'https://chatgpt.com/c/abc',
    'https://claude.ai/chat/abc',
    'https://chat.deepseek.com/a/chat/s/abc',
    'https://example.com/',
  ])(
    'renders only the Google-only notice without third-party plugin controls on %s',
    async (url) => {
      extensionApi.tabs.query.mockResolvedValue([{ id: 10, url }]);
      harness.local[StorageKeys.FOLDER_DATA] = { folders: [], folderContents: {} };
      harness.sync[StorageKeys.GV_ACCOUNT_ISOLATION_ENABLED_GEMINI] = true;
      harness.local[StorageKeys.PLUGINS_STATE] = {
        'voyager.chatgpt-timeline': { enabled: true, installedAt: 1 },
        'voyager.claude-timeline': { enabled: true, installedAt: 1 },
        'voyager.deepseek-timeline': { enabled: true, installedAt: 1 },
      };
      await harness.mount();

      expect(harness.container.textContent).toContain(TRANSLATIONS.en.geminiOnlyNotice);
      expect(harness.container.textContent).not.toContain(TRANSLATIONS.en.pluginsTitle);
      expect(harness.container.textContent).not.toContain(TRANSLATIONS.en.cloudSync);
      expect(harness.container.querySelector('#prompt-manager-site-enabled')).toBeNull();
      expect(harness.container.querySelector('#shortcuts-enabled')).toBeNull();
      expect(harness.container.querySelector('#account-isolation-enabled')).toBeNull();
      expect(harness.container.querySelector('#folder-enabled')).toBeNull();
      expect(harness.container.querySelector(MERMAID_SWITCH)).toBeNull();

      const requestedLocalKeys = extensionApi.storage.local.get.mock.calls.flatMap(([keys]) =>
        typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys ?? {}),
      );
      expect(requestedLocalKeys).not.toContain(StorageKeys.FOLDER_DATA);
      const messageTypes = extensionApi.runtime.sendMessage.mock.calls.map(
        ([message]) => (message as { type?: string } | undefined)?.type,
      );
      expect(messageTypes).not.toContain('gv.sync.upload');
      expect(messageTypes).not.toContain('gv.sync.download');
      expect(extensionApi.storage.sync.set).not.toHaveBeenCalled();
    },
  );

  it('retains dependent input settings when search hides and then restores their row', async () => {
    await harness.mount();
    const collapseRow = () =>
      harness.container.querySelector(pluginRow(OFFICIAL_PLUGIN_IDS.geminiInputCollapse));
    const collapseSwitch = () =>
      collapseRow()?.querySelector<HTMLInputElement>('input[aria-describedby]') ?? null;
    const whenNotEmpty = () =>
      collapseRow()?.querySelector<HTMLInputElement>(
        `input[aria-label="${TRANSLATIONS.en.allowCollapseWhenNotEmpty}"]`,
      ) ?? null;
    await act(async () => collapseSwitch()!.click());
    await act(async () => whenNotEmpty()!.click());
    const search = harness.container.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        search,
        TRANSLATIONS.en.enableMermaidRendering,
      );
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(collapseRow()).toBeNull();
    expect(harness.container.querySelector(MERMAID_SWITCH)).not.toBeNull();
    const clear = Array.from(harness.container.querySelectorAll('button')).find(
      (button) => button.getAttribute('aria-label') === TRANSLATIONS.en.popupSettingsSearchClear,
    )!;
    await act(async () => clear.click());
    expect(collapseSwitch()!.checked).toBe(true);
    expect(whenNotEmpty()!.checked).toBe(true);
    const bulkReads = extensionApi.storage.sync.get.mock.calls.filter(
      ([keys]) =>
        keys &&
        typeof keys === 'object' &&
        Object.hasOwn(keys, StorageKeys.PERSISTENT_EXPORT_TOOLBAR_ENABLED),
    );
    expect(bulkReads).toHaveLength(1);
  });

  it('hides native search and third-party controls on ChatGPT while restoring them when returning to Gemini', async () => {
    harness.local[StorageKeys.GV_POPUP_SETTINGS_SEARCH_QUERY] = 'Mermaid';
    await harness.mount();
    expect(harness.container.querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe(
      'Mermaid',
    );
    expect(harness.container.querySelector(MERMAID_SWITCH)).not.toBeNull();
    expect(harness.container.textContent).not.toContain(TRANSLATIONS.en.cloudSync);

    await harness.remount();
    extensionApi.tabs.query.mockResolvedValue([{ id: 10, url: 'https://chatgpt.com/c/abc' }]);
    await harness.mount();
    expect(harness.container.querySelector('input[type="search"]')).toBeNull();
    expect(
      harness.container.querySelector(
        `button[aria-label="${TRANSLATIONS.en.popupSettingsSearchClear}"]`,
      ),
    ).toBeNull();
    expect(harness.container.querySelector('#prompt-manager-site-enabled')).toBeNull();
    expect(harness.container.textContent).toContain(TRANSLATIONS.en.geminiOnlyNotice);
    expect(harness.container.textContent).not.toContain(TRANSLATIONS.en.cloudSync);
    expect(harness.container.querySelector(MERMAID_SWITCH)).toBeNull();

    await harness.remount();
    extensionApi.tabs.query.mockResolvedValue([{ id: 7, url: 'https://gemini.google.com/app' }]);
    await harness.mount();
    expect(harness.container.querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe(
      'Mermaid',
    );
    expect(harness.container.textContent).not.toContain(TRANSLATIONS.en.cloudSync);
    const clear = harness.container.querySelector<HTMLButtonElement>(
      `button[aria-label="${TRANSLATIONS.en.popupSettingsSearchClear}"]`,
    )!;
    await act(async () => clear.click());
    expect(harness.container.textContent).toContain(TRANSLATIONS.en.cloudSync);
    expect(harness.local[StorageKeys.GV_POPUP_SETTINGS_SEARCH_QUERY]).toBe('');
  });
});
