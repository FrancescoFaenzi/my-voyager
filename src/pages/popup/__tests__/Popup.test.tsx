import React, { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/contexts/LanguageContext';
import { StorageKeys } from '@/core/types/common';
import {
  PLUGIN_CATALOG_REFRESH_MESSAGE,
  PLUGIN_STATUS_MESSAGE,
} from '@/features/plugins/runtime/messages';
import { OFFICIAL_PLUGIN_IDS } from '@/features/plugins/sites/featureOwners';
import { TRANSLATIONS } from '@/utils/translations';

import Popup from '../Popup';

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

// Keep Popup and its settings components/hooks real; replace only browser APIs.
vi.mock('webextension-polyfill', () => ({ default: extensionApi }));

const MERMAID_SWITCH = `[data-official-plugin="${OFFICIAL_PLUGIN_IDS.geminiMermaid}"] input`;
const pluginRow = (id: string) => `[data-official-plugin="${id}"]`;

function readStorage(keys: unknown, stored: Record<string, unknown>): Record<string, unknown> {
  if (typeof keys === 'string') return { [keys]: stored[keys] };
  if (Array.isArray(keys)) return Object.fromEntries(keys.map((key) => [key, stored[key]]));
  if (keys && typeof keys === 'object') {
    return Object.fromEntries(
      Object.entries(keys).map(([key, fallback]) => [
        key,
        Object.hasOwn(stored, key) ? stored[key] : fallback,
      ]),
    );
  }
  return { ...stored };
}

describe('Popup settings integration', () => {
  let container: HTMLDivElement;
  let root: Root;
  let local: Record<string, unknown>;
  let sync: Record<string, unknown>;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.clearAllMocks();
    vi.stubGlobal('chrome', extensionApi);
    local = {
      [StorageKeys.CHANGELOG_NOTIFY_MODE]: 'badge',
      [StorageKeys.CHANGELOG_DISMISSED_VERSION]: '1.8.2',
    };
    sync = { [StorageKeys.MERMAID_ENABLED]: false };
    for (const [area, stored] of [
      ['local', local],
      ['sync', sync],
    ] as const) {
      extensionApi.storage[area].get.mockImplementation((keys: unknown, callback?: unknown) => {
        const result = readStorage(keys, stored);
        if (typeof callback === 'function') callback(result);
        return Promise.resolve(result);
      });
      extensionApi.storage[area].set.mockImplementation(
        (updates: Record<string, unknown>, callback?: unknown) => {
          Object.assign(stored, updates);
          if (typeof callback === 'function') callback();
          return Promise.resolve();
        },
      );
      extensionApi.storage[area].getBytesInUse.mockResolvedValue(0);
    }
    extensionApi.runtime.getManifest.mockReturnValue({
      version: '1.8.3',
      update_url: 'https://clients2.google.com/service/update2/crx',
    });
    extensionApi.runtime.sendMessage.mockResolvedValue(undefined);
    extensionApi.tabs.query.mockResolvedValue([{ id: 7, url: 'https://gemini.google.com/app' }]);
    extensionApi.tabs.sendMessage.mockResolvedValue(undefined);
    extensionApi.permissions.contains.mockResolvedValue(false);
    extensionApi.permissions.request.mockResolvedValue(true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  const mount = async () => {
    await act(async () => {
      root.render(
        <LanguageProvider>
          <Popup />
        </LanguageProvider>,
      );
    });
  };

  it('hydrates the badge inside General Options and toggles only local preferences', async () => {
    await mount();
    const generalHeading = Array.from(container.querySelectorAll('h3')).find(
      (heading) => heading.textContent === TRANSLATIONS.en.generalOptions,
    );
    expect(generalHeading).toBeDefined();
    const generalCard = generalHeading!.parentElement!;
    const badge = generalCard.querySelector<HTMLInputElement>('#changelog-notify-badge');
    expect(badge).not.toBeNull();
    expect(container.querySelectorAll('#changelog-notify-badge')).toHaveLength(1);
    expect(badge!.checked).toBe(true);
    expect(badge!.disabled).toBe(false);
    expect(generalCard.textContent).toContain(TRANSLATIONS.en.changelog_badge_mode_hint);

    extensionApi.storage.local.set.mockClear();
    extensionApi.storage.sync.set.mockClear();
    await act(async () => badge!.click());
    expect(badge!.checked).toBe(false);
    expect(extensionApi.storage.local.set).toHaveBeenLastCalledWith({
      [StorageKeys.CHANGELOG_NOTIFY_MODE]: 'popup',
    });
    expect(local[StorageKeys.CHANGELOG_DISMISSED_VERSION]).toBe('1.8.2');

    await act(async () => badge!.click());
    expect(badge!.checked).toBe(true);
    expect(extensionApi.storage.local.set).toHaveBeenLastCalledWith({
      [StorageKeys.CHANGELOG_NOTIFY_MODE]: 'badge',
      [StorageKeys.CHANGELOG_DISMISSED_VERSION]: '',
    });
    expect(extensionApi.storage.local.set).toHaveBeenCalledTimes(2);
    expect(extensionApi.storage.sync.set).not.toHaveBeenCalled();
    expect(
      extensionApi.storage.local.get.mock.calls.filter(
        ([key]) => key === StorageKeys.CHANGELOG_NOTIFY_MODE,
      ),
    ).toHaveLength(1);
  });

  it('hydrates General from one bulk read and keeps that read stable after a setting changes', async () => {
    await mount();
    const generalReads = () =>
      extensionApi.storage.sync.get.mock.calls.filter(
        ([keys]) =>
          keys &&
          typeof keys === 'object' &&
          Object.hasOwn(keys, StorageKeys.PERSISTENT_EXPORT_TOOLBAR_ENABLED),
      );
    expect(generalReads()).toHaveLength(1);
    expect(generalReads()[0][0]).toMatchObject({
      [StorageKeys.PERSISTENT_EXPORT_TOOLBAR_ENABLED]: true,
      [StorageKeys.REMOTE_ANNOUNCEMENTS_ENABLED]: true,
    });
    // Highlights and completion notifications are Plugins rows, read from the live snapshot.
    expect(generalReads()[0][0]).not.toHaveProperty(StorageKeys.HIGHLIGHT_ENABLED);
    expect(generalReads()[0][0]).not.toHaveProperty(
      StorageKeys.RESPONSE_COMPLETE_NOTIFICATION_ENABLED,
    );
    const toolbar = container.querySelector<HTMLInputElement>('#persistent-export-toolbar')!;
    expect(toolbar.checked).toBe(true);
    expect(extensionApi.storage.sync.set).not.toHaveBeenCalled();

    await act(async () => toolbar.click());
    expect(toolbar.checked).toBe(false);
    expect(extensionApi.storage.sync.set).toHaveBeenCalledExactlyOnceWith({
      [StorageKeys.PERSISTENT_EXPORT_TOOLBAR_ENABLED]: false,
    });
    expect(generalReads()).toHaveLength(1);
  });

  it('turning the Gemini rail off keeps message timestamps on and writes only the rail switch', async () => {
    sync[StorageKeys.GV_SHOW_MESSAGE_TIMESTAMPS] = true;
    await mount();
    const toggle = (id: string) =>
      container.querySelector<HTMLInputElement>(`${pluginRow(id)} input[aria-describedby]`)!;
    const rail = toggle(OFFICIAL_PLUGIN_IDS.geminiTimeline);
    const times = toggle(OFFICIAL_PLUGIN_IDS.geminiMessageTimestamps);
    expect(rail.checked).toBe(true);
    extensionApi.storage.sync.set.mockClear();
    await act(async () => rail.click());
    expect(rail.checked).toBe(false);
    expect(times.checked).toBe(true);
    expect(times.disabled).toBe(false);
    expect(extensionApi.storage.sync.set).toHaveBeenCalledExactlyOnceWith({
      [StorageKeys.GV_TIMELINE_ENABLED]: false,
    });
  });
  it('limits AI Studio to supported controls and writes isolation only for that platform', async () => {
    extensionApi.tabs.query.mockResolvedValue([
      { id: 8, url: 'https://aistudio.google.com/prompts/new_chat' },
    ]);
    sync[StorageKeys.GV_ACCOUNT_ISOLATION_ENABLED_GEMINI] = false;
    sync[StorageKeys.GV_ACCOUNT_ISOLATION_ENABLED_AISTUDIO] = true;
    await mount();
    expect(container.querySelector('#aistudio-enabled')).not.toBeNull();
    expect(
      container.querySelector(pluginRow(OFFICIAL_PLUGIN_IDS.aistudioEnterSend)),
    ).not.toBeNull();
    expect(container.querySelector('#folder-enabled')).not.toBeNull();
    expect(container.querySelector('#hide-container')).toBeNull();
    expect(container.querySelector(pluginRow(OFFICIAL_PLUGIN_IDS.geminiVimInput))).toBeNull();
    expect(container.querySelector(MERMAID_SWITCH)).toBeNull();
    expect(container.querySelector('#changelog-notify-badge')).not.toBeNull();
    const isolation = container.querySelector<HTMLInputElement>('#account-isolation-enabled')!;
    expect(isolation.checked).toBe(true);
    await act(async () => isolation.click());
    expect(extensionApi.storage.sync.set).toHaveBeenCalledExactlyOnceWith({
      [StorageKeys.GV_ACCOUNT_ISOLATION_ENABLED_AISTUDIO]: false,
    });
    expect(sync[StorageKeys.GV_ACCOUNT_ISOLATION_ENABLED_GEMINI]).toBe(false);
  });

  it('shows only the Google-only notice on non-Google sites without plugin controls or permission prompts', async () => {
    extensionApi.tabs.query.mockResolvedValue([{ id: 9, url: 'https://claude.ai/new' }]);
    await mount();
    expect(container.textContent).toContain(TRANSLATIONS.en.geminiOnlyNotice);
    expect(container.querySelector('#prompt-manager-site-enabled')).toBeNull();
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(container.querySelector('input[type="search"]')).toBeNull();
    expect(container.querySelector('#folder-enabled')).toBeNull();
    expect(container.querySelector(MERMAID_SWITCH)).toBeNull();
    expect(container.querySelector(pluginRow(OFFICIAL_PLUGIN_IDS.visualEffects))).toBeNull();
    expect(extensionApi.permissions.request).not.toHaveBeenCalled();
  });

  it('reaches local plugins from a Gemini tab without any catalog request', async () => {
    local[StorageKeys.PLUGIN_LOCAL_MANIFESTS] = {
      'local.me.gemini-tweak': {
        manifest: {
          id: 'local.me.gemini-tweak',
          name: 'My Gemini tweak',
          version: '1.0.0',
          description: 'd',
          author: 'me',
          category: 'layout',
          license: 'MIT',
          engine: '>=1.0.0',
          tier: 'declarative',
          matches: ['https://gemini.google.com/*'],
          contributes: { styles: [{ css: '.gv-x{color:red}' }] },
        },
        importedAt: 1,
        updatedAt: 1,
      },
    };
    await mount();
    // The page targets a local plugin, so the entry opens with its toggle and the import card.
    expect(container.textContent).toContain('My Gemini tweak');
    expect(container.textContent).toContain(TRANSLATIONS.en.localPluginsTitle);
    expect(container.querySelector('#folder-enabled')).not.toBeNull();
    const messageTypes = extensionApi.runtime.sendMessage.mock.calls.map(
      ([message]) => (message as { type?: string } | undefined)?.type ?? '',
    );
    expect(messageTypes).not.toContain(PLUGIN_CATALOG_REFRESH_MESSAGE);
  });

  it('says under formula copy and Vim which local plugin keeps them paused, without listing the official plugins', async () => {
    local[StorageKeys.PLUGIN_LOCAL_MANIFESTS] = {
      'local.me.formula': {
        manifest: {
          id: 'local.me.formula',
          name: 'My formula copy',
          version: '1.0.0',
          description: 'd',
          author: 'me',
          category: 'other',
          license: 'MIT',
          engine: '>=1.0.0',
          tier: 'declarative',
          matches: ['https://gemini.google.com/*'],
          contributes: { styles: [{ css: '.gv-x{color:red}' }] },
        },
        importedAt: 1,
        updatedAt: 1,
      },
    };
    extensionApi.tabs.sendMessage.mockImplementation(async (_tabId: number, message: unknown) =>
      (message as { type?: string }).type === PLUGIN_STATUS_MESSAGE
        ? {
            ok: true,
            statuses: [
              {
                id: OFFICIAL_PLUGIN_IDS.geminiFormulaCopy,
                version: '1.0.0',
                kind: 'blocked',
                blockedReason: 'conflict',
                blockedBy: 'local.me.formula',
              },
              {
                id: OFFICIAL_PLUGIN_IDS.geminiVimInput,
                version: '1.0.0',
                kind: 'blocked',
                blockedReason: 'releasing',
                blockedBy: OFFICIAL_PLUGIN_IDS.geminiVimInput,
              },
            ],
          }
        : undefined,
    );
    sync[StorageKeys.INPUT_VIM_MODE] = true;
    await mount();

    const formulaRow = container.querySelector(pluginRow(OFFICIAL_PLUGIN_IDS.geminiFormulaCopy))!;
    expect(formulaRow.textContent).toContain(
      TRANSLATIONS.en.officialFeaturePausedByLocal.replace('{name}', 'My formula copy'),
    );
    const vimRow = container.querySelector(pluginRow(OFFICIAL_PLUGIN_IDS.geminiVimInput))!;
    expect(vimRow.textContent).toContain(TRANSLATIONS.en.pluginBlockedReleasing);
    expect(vimRow.querySelector<HTMLInputElement>('input')!.disabled).toBe(false);
    // The official plugins are rows of the Plugins card, not listed as plugins.
    expect(container.querySelector('input[aria-label="My formula copy"]')).not.toBeNull();
    for (const name of [
      'Gemini · Formula Copy',
      'Gemini · Vim Input',
      'Gemini · Hide Input Halo',
    ]) {
      expect(container.querySelector(`input[aria-label="${name}"]`), name).toBeNull();
    }
  });
});
