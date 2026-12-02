import React, { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/contexts/LanguageContext';
import { StorageKeys } from '@/core/types/common';
import { OFFICIAL_PLUGIN_IDS } from '@/features/plugins/sites/featureOwners';
import { TRANSLATIONS } from '@/utils/translations';

import Popup from '../../Popup';
import { extensionApi, popupRows, resetPopupBrowser } from './popupHarness';

// Keep Popup, its hooks and the packaged manifests real; replace only browser APIs.
vi.mock('webextension-polyfill', async () => ({
  default: (await import('./popupHarness')).extensionApi,
}));

const CLAUDE = 'https://claude.ai/';
const CHATGPT = 'https://chatgpt.com/c/abc';

/** Plugin sites: each feature has one place, a row of the site's plugin card. */
describe.each(['en', 'ar'] as const)('the plugin card on a plugin site (%s)', (language) => {
  let container: HTMLDivElement;
  let root: Root;
  let sync: Record<string, unknown>;
  const text = TRANSLATIONS[language];
  const rtl = language === 'ar' ? 'rtl' : null;

  beforeEach(() => {
    ({ sync } = resetPopupBrowser());
    sync[StorageKeys.LANGUAGE] = language;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  const mount = async (url: string) => {
    extensionApi.tabs.query.mockResolvedValue([{ id: 9, url }]);
    await act(async () => {
      root.render(
        <LanguageProvider>
          <Popup />
        </LanguageProvider>,
      );
    });
  };
  const row = (id: string) => popupRows(container).row(id);
  const toggle = (id: string) => popupRows(container).toggle(id);

  it('shows only the Google-only notice on third-party AI sites like Claude and ChatGPT', async () => {
    sync[StorageKeys.PROMPT_CUSTOM_WEBSITES] = ['claude.ai'];
    extensionApi.permissions.contains.mockResolvedValue(true);
    await mount(CLAUDE);
    expect(container.textContent).toContain(text.geminiOnlyNotice);
    expect([...container.querySelectorAll('h3')].map((h) => h.textContent)).not.toContain(
      text.pluginsTitle,
    );
    expect(container.querySelector('#prompt-manager-site-enabled')).toBeNull();
    expect(row(OFFICIAL_PLUGIN_IDS.visualEffects)).toBeNull();

    await mount(CHATGPT);
    expect(container.textContent).toContain(text.geminiOnlyNotice);
    expect([...container.querySelectorAll('h3')].map((h) => h.textContent)).not.toContain(
      text.pluginsTitle,
    );
    expect(container.querySelector('#timeline-enabled')).toBeNull();
  });

  it('a page Voyager cannot run on still lists the shared visual effects choice', async () => {
    const id = OFFICIAL_PLUGIN_IDS.visualEffects;
    sync[StorageKeys.GV_VISUAL_EFFECT] = 'sakura';
    await mount('chrome://newtab/');
    expect(toggle(id).checked).toBe(true);
    expect(
      row(id)!.closest('ul')!.parentElement!.closest('[dir]')?.getAttribute('dir') ?? null,
    ).toBe(rtl);
    await act(async () => toggle(id).click());
    expect(extensionApi.storage.sync.set).toHaveBeenCalledExactlyOnceWith({
      [StorageKeys.GV_VISUAL_EFFECT]: 'off',
      [StorageKeys.GV_SNOW_EFFECT]: false,
    });
  });
});
