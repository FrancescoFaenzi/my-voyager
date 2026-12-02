import React, { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StorageKeys } from '@/core/types/common';
import type { TranslationKey } from '@/utils/translations';

import { type CustomWebsitesOptions, useCustomWebsites } from '../useCustomWebsites';

const mocks = vi.hoisted(() => ({
  contains: vi.fn<(permissions: { origins: string[] }) => Promise<boolean>>(),
  request: vi.fn<(permissions: { origins: string[] }) => Promise<boolean>>(),
  remove: vi.fn<(permissions: { origins: string[] }) => Promise<boolean>>(),
  isFirefox: vi.fn<() => boolean>(),
  supported: vi.fn<() => boolean>(),
}));
vi.mock('webextension-polyfill', () => ({ default: { permissions: mocks } }));
vi.mock('@/core/utils/browser', () => ({
  isFirefox: mocks.isFirefox,
  supportsOptionalHostPermissions: mocks.supported,
}));

type Websites = ReturnType<typeof useCustomWebsites>;
const translate = (key: TranslationKey): string => key;

function Harness({
  options,
  capture,
}: {
  options: CustomWebsitesOptions;
  capture: (value: Websites) => void;
}) {
  const settings = useCustomWebsites(options);
  useEffect(() => {
    capture(settings);
  }, [capture, settings]);
  return null;
}

describe('useCustomWebsites', () => {
  let root: Root;
  let container: HTMLDivElement;
  let settings: Websites;
  let events: string[];
  let options: CustomWebsitesOptions;
  const write = vi.fn<(payload: Record<string, unknown>) => Promise<void>>();
  const refresh = vi.fn<() => Promise<void>>();
  const render = (overrides: Partial<CustomWebsitesOptions> = {}) => {
    options = { ...options, ...overrides };
    act(() => root.render(<Harness options={options} capture={(value) => (settings = value)} />));
  };

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.resetAllMocks();
    events = [];
    mocks.isFirefox.mockReturnValue(false);
    mocks.supported.mockReturnValue(true);
    mocks.contains.mockImplementation(async () => {
      events.push('contains');
      return false;
    });
    mocks.request.mockImplementation(async () => {
      events.push('request');
      return true;
    });
    mocks.remove.mockImplementation(async () => {
      events.push('remove');
      return true;
    });
    write.mockImplementation(async () => {
      events.push('write');
    });
    refresh.mockImplementation(async () => {
      events.push('refresh');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    options = {
      t: translate,
      pluginManifests: [],
      refreshActiveTabContext: refresh,
      writeSyncStorage: write,
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    render();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  const start = (action: 'add' | 'quick') =>
    action === 'add'
      ? settings.handleAddWebsite()
      : settings.toggleQuickWebsite('example.com', false);

  it('sanitizes legacy entries on hydrate without requesting permissions', async () => {
    await act(async () =>
      settings.hydrateFromStorage({
        [StorageKeys.PROMPT_CUSTOM_WEBSITES]: [
          ' HTTPS://WWW.Example.com/path ',
          'example.com',
          '<all_urls>',
        ],
      }),
    );

    expect(settings.customWebsites).toEqual(['example.com']);
    expect(
      write.mock.calls.map(([payload]) => payload[StorageKeys.PROMPT_CUSTOM_WEBSITES]),
    ).toEqual([['example.com']]);
    expect(mocks.contains).not.toHaveBeenCalled();
    expect(mocks.request).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('keeps hydration stable when translations, current tab or the catalog change', () => {
    const hydrate = settings.hydrateFromStorage;
    render({
      t: (key) => `translated:${key}`,
      refreshActiveTabContext: vi.fn(async () => {}),
      pluginManifests: [{ matches: ['https://claude.ai/*'] }],
    });
    expect(settings.hydrateFromStorage).toBe(hydrate);
    expect(mocks.contains).not.toHaveBeenCalled();
  });

  it.each(['add', 'quick'] as const)(
    'refuses %s without requesting host permissions or writing storage',
    async (action) => {
      act(() => settings.onWebsiteInputChange('example.com'));
      await act(async () => start(action));
      expect(settings.customWebsites).toEqual([]);
      expect(settings.websiteError).toBe('pluginUnsupportedPlatform');
      expect(write).not.toHaveBeenCalled();
      expect(mocks.contains).not.toHaveBeenCalled();
      expect(mocks.request).not.toHaveBeenCalled();
    },
  );

  it.each(['remove', 'quick'] as const)(
    '%s preserves permissions required anywhere in the full plugin catalog',
    async (action) => {
      mocks.contains.mockResolvedValue(true);
      await act(async () =>
        settings.hydrateFromStorage({
          [StorageKeys.PROMPT_CUSTOM_WEBSITES]: ['example.com', 'claude.ai'],
        }),
      );
      render({
        pluginManifests: [
          { matches: ['https://chatgpt.com/*'] },
          { matches: ['https://claude.ai/*'] },
        ],
      });
      await act(async () =>
        action === 'remove'
          ? settings.handleRemoveWebsite('claude.ai')
          : settings.toggleQuickWebsite('claude.ai', true),
      );
      expect(settings.customWebsites).toEqual(['example.com']);
      expect(write).toHaveBeenCalledWith({ [StorageKeys.PROMPT_CUSTOM_WEBSITES]: ['example.com'] });
      expect(mocks.remove).not.toHaveBeenCalled();
    },
  );

  const removeSite = (action: 'remove' | 'quick', domain: string) =>
    action === 'remove'
      ? settings.handleRemoveWebsite(domain)
      : settings.toggleQuickWebsite(domain, true);

  it.each(['remove', 'quick'] as const)(
    '%s keeps the parent-domain grant a subdomain-only plugin depends on',
    async (action) => {
      mocks.contains.mockResolvedValue(true);
      await act(async () =>
        settings.hydrateFromStorage({ [StorageKeys.PROMPT_CUSTOM_WEBSITES]: ['deepseek.com'] }),
      );
      render({ pluginManifests: [{ matches: ['https://chat.deepseek.com/*'] }] });
      await act(async () => removeSite(action, 'deepseek.com'));
      expect(settings.customWebsites).toEqual([]);
      expect(mocks.remove).not.toHaveBeenCalled();
    },
  );

  it.each(['remove', 'quick'] as const)(
    '%s still revokes when only a lookalike host has a plugin',
    async (action) => {
      mocks.contains.mockResolvedValue(true);
      await act(async () =>
        settings.hydrateFromStorage({ [StorageKeys.PROMPT_CUSTOM_WEBSITES]: ['deepseek.com'] }),
      );
      render({
        pluginManifests: [
          { matches: ['https://evildeepseek.com/*'] },
          { matches: ['https://chat.evildeepseek.com/*'] },
        ],
      });
      await act(async () => removeSite(action, 'deepseek.com'));
      expect(mocks.remove).toHaveBeenCalledWith({
        origins: ['https://*.deepseek.com/*', 'http://*.deepseek.com/*'],
      });
    },
  );

  it('removing a parent site keeps the grant a remaining subdomain site still uses', async () => {
    mocks.contains.mockResolvedValue(true);
    await act(async () =>
      settings.hydrateFromStorage({
        [StorageKeys.PROMPT_CUSTOM_WEBSITES]: ['example.com', 'app.example.com'],
      }),
    );
    await act(async () => settings.handleRemoveWebsite('example.com'));
    expect(settings.customWebsites).toEqual(['app.example.com']);
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('removes an ordinary host grant only after persisting the reduced website list', async () => {
    mocks.contains.mockResolvedValue(true);
    await act(async () =>
      settings.hydrateFromStorage({ [StorageKeys.PROMPT_CUSTOM_WEBSITES]: ['example.com'] }),
    );
    events = [];
    await act(async () => settings.handleRemoveWebsite('example.com'));
    expect(events).toEqual(['write', 'remove']);
    expect(mocks.remove).toHaveBeenCalledWith({
      origins: ['https://*.example.com/*', 'http://*.example.com/*'],
    });
    expect(settings.customWebsites).toEqual([]);
  });
});
