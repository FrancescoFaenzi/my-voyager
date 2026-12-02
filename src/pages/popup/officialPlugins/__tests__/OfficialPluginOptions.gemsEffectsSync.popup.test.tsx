import React, { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LanguageProvider } from '@/contexts/LanguageContext';
import { StorageKeys } from '@/core/types/common';
import { OFFICIAL_PLUGIN_IDS } from '@/features/plugins/sites/featureOwners';
import { TRANSLATIONS } from '@/utils/translations';

import Popup from '../../Popup';
import { AI_STUDIO, extensionApi, popupRows, resetPopupBrowser } from './popupHarness';

// Keep Popup, its hooks and the packaged manifests real; replace only browser APIs.
vi.mock('webextension-polyfill', async () => ({
  default: (await import('./popupHarness')).extensionApi,
}));
vi.mock('@/core/utils/browser', async (importOriginal) => {
  const { browserTarget } = await import('./popupHarness');
  return {
    ...(await importOriginal<typeof import('@/core/utils/browser')>()),
    isSafari: () => browserTarget.safari,
  };
});

/** The Recent Gems count, the visual effects choices and the Context Sync panel. */
describe('official plugin rows with a count, choices or a panel', () => {
  let container: HTMLDivElement;
  let root: Root;
  let sync: Record<string, unknown>;

  beforeEach(() => {
    ({ sync } = resetPopupBrowser());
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
  const row = (id: string) => popupRows(container).row(id);
  const toggle = (id: string) => popupRows(container).toggle(id);
  const drag = (input: HTMLInputElement, value: number | string) => {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        String(value),
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const pluginStateWritten = () =>
    extensionApi.storage.local.set.mock.calls.some(([updates]) =>
      Object.hasOwn(updates as object, StorageKeys.PLUGINS_STATE),
    );

  describe('the recent Gems row', () => {
    const id = OFFICIAL_PLUGIN_IDS.geminiGemsSidebar;
    const count = () => row(id)!.querySelector<HTMLInputElement>('input[type="range"]');

    it.each([undefined, true])(
      'shows Recent Gems on and adjustable with stored enabled=%s',
      async (stored) => {
        if (stored !== undefined) sync[StorageKeys.GV_GEMS_SIDEBAR_ENABLED] = stored;
        sync[StorageKeys.GV_GEMS_SIDEBAR_COUNT] = 6;
        await mount();
        expect(toggle(id).disabled).toBe(false);
        expect(toggle(id).checked).toBe(true);
        expect(count()!.disabled).toBe(false);
        expect(count()!.value).toBe('6');
      },
    );

    it('reads a stored count of 0 as a hidden list, with the row still on', async () => {
      sync[StorageKeys.GV_GEMS_SIDEBAR_COUNT] = 0;
      await mount();
      expect(toggle(id).checked).toBe(true);
      expect(count()!.value).toBe('0');
      expect(count()!.getAttribute('aria-valuetext')).toBe(TRANSLATIONS.en.gemsSidebarCountHidden);
      expect(row(id)!.textContent).toContain(TRANSLATIONS.en.gemsSidebarCountHidden);
      expect(row(id)!.textContent).not.toMatch(/\bOff\b/);
    });

    it('saves the count on release, to its old key only', async () => {
      await mount();
      expect(count()!.getAttribute('aria-valuetext')).toBe('3');
      drag(count()!, 5);
      expect(extensionApi.storage.sync.set).not.toHaveBeenCalled();
      await act(async () => count()!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
      expect(extensionApi.storage.sync.set).toHaveBeenCalledExactlyOnceWith({
        [StorageKeys.GV_GEMS_SIDEBAR_COUNT]: 5,
      });
      expect(pluginStateWritten()).toBe(false);
    });

    it('turns off and back on with its switch, keeping the stored count', async () => {
      sync[StorageKeys.GV_GEMS_SIDEBAR_COUNT] = 6;
      await mount();
      await act(async () => toggle(id).click());
      expect(toggle(id).checked).toBe(false);
      expect(count()).toBeNull();
      expect(extensionApi.storage.sync.set).toHaveBeenCalledExactlyOnceWith({
        [StorageKeys.GV_GEMS_SIDEBAR_ENABLED]: false,
      });
      expect(sync[StorageKeys.GV_GEMS_SIDEBAR_COUNT]).toBe(6);

      extensionApi.storage.sync.set.mockClear();
      await act(async () => toggle(id).click());
      expect(toggle(id).checked).toBe(true);
      expect(count()!.value).toBe('6');
      expect(extensionApi.storage.sync.set).toHaveBeenCalledExactlyOnceWith({
        [StorageKeys.GV_GEMS_SIDEBAR_ENABLED]: true,
      });
    });
  });

  describe('the visual effects row', () => {
    const id = OFFICIAL_PLUGIN_IDS.visualEffects;
    const choices = () =>
      [...row(id)!.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].map((button) => [
        button.textContent,
        button.getAttribute('aria-pressed'),
      ]);
    const choice = (label: string) =>
      [...row(id)!.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find(
        (button) => button.textContent === label,
      )!;
    // Effect choices anywhere but under the row: the retired card's.
    const choicesOffTheRow = () =>
      [...container.querySelectorAll('button[aria-pressed]')].filter(
        (button) => !row(id)?.contains(button),
      );

    it.each([
      ['missing', {}, false],
      ['off', { [StorageKeys.GV_VISUAL_EFFECT]: 'off' }, false],
      ['legacy snow', { [StorageKeys.GV_SNOW_EFFECT]: true }, true],
      ['sakura', { [StorageKeys.GV_VISUAL_EFFECT]: 'sakura' }, true],
    ] as const)(
      'replaces the old card on Gemini and reads a %s stored effect as the page does',
      async (_label, stored, on) => {
        Object.assign(sync, stored);
        await mount();
        expect(choicesOffTheRow()).toEqual([]);
        expect(toggle(id).checked).toBe(on);
        expect(row(id)!.querySelectorAll('button[aria-pressed]').length).toBe(on ? 3 : 0);
      },
    );

    it('offers Snow, Sakura and Rain under the row, since Off is its switch', async () => {
      sync[StorageKeys.GV_SNOW_EFFECT] = true;
      await mount();
      expect(choices()).toEqual([
        [TRANSLATIONS.en.visualEffectSnow, 'true'],
        [TRANSLATIONS.en.visualEffectSakura, 'false'],
        [TRANSLATIONS.en.visualEffectRain, 'false'],
      ]);
    });

    it('picking an effect writes the pair the card always wrote', async () => {
      sync[StorageKeys.GV_VISUAL_EFFECT] = 'snow';
      await mount();
      await act(async () => choice(TRANSLATIONS.en.visualEffectRain).click());
      expect(extensionApi.storage.sync.set).toHaveBeenCalledExactlyOnceWith({
        [StorageKeys.GV_VISUAL_EFFECT]: 'rain',
        [StorageKeys.GV_SNOW_EFFECT]: false,
      });
      expect(choice(TRANSLATIONS.en.visualEffectRain).getAttribute('aria-pressed')).toBe('true');
      expect(pluginStateWritten()).toBe(false);
    });

    it('its switch turns the effect off, and on again as Snow', async () => {
      sync[StorageKeys.GV_VISUAL_EFFECT] = 'sakura';
      await mount();
      await act(async () => toggle(id).click());
      await act(async () => toggle(id).click());
      expect(extensionApi.storage.sync.set.mock.calls.map(([payload]) => payload)).toEqual([
        { [StorageKeys.GV_VISUAL_EFFECT]: 'off', [StorageKeys.GV_SNOW_EFFECT]: false },
        { [StorageKeys.GV_VISUAL_EFFECT]: 'snow', [StorageKeys.GV_SNOW_EFFECT]: false },
      ]);
      expect(choice(TRANSLATIONS.en.visualEffectSnow).getAttribute('aria-pressed')).toBe('true');
    });

    it('is a row on AI Studio too', async () => {
      extensionApi.tabs.query.mockResolvedValue([{ id: 8, url: AI_STUDIO }]);
      sync[StorageKeys.GV_VISUAL_EFFECT] = 'rain';
      await mount();
      expect(choicesOffTheRow()).toEqual([]);
      expect(toggle(id).checked).toBe(true);
    });
  });

  describe('the context sync row', () => {
    const id = OFFICIAL_PLUGIN_IDS.geminiContextSync;

    it('hides the context sync row and never probes 127.0.0.1', async () => {
      sync[StorageKeys.CONTEXT_SYNC_ENABLED] = true;
      const fetch = vi.fn().mockResolvedValue({ ok: true });
      vi.stubGlobal('fetch', fetch);
      await mount();
      expect(row(id)).toBeNull();
      expect(fetch).not.toHaveBeenCalled();
    });
  });
});
