import { useCallback, useState } from 'react';

import browser from 'webextension-polyfill';

import { StorageKeys } from '@/core/types/common';
import { customWebsiteOriginPatterns, sanitizeCustomWebsites } from '@/core/utils/customWebsites';
import { pluginsToOriginPatterns } from '@/features/plugins/runtime/siteRegistration';
import { matchesAnyPattern, patternWithinAny } from '@/features/plugins/sites/matchPattern';
import type { PluginManifest } from '@/features/plugins/types';
import type { TranslationKey } from '@/utils/translations';

export interface CustomWebsitesOptions {
  t: (key: TranslationKey) => string;
  /** The complete catalog, including disabled plugins and plugins on other sites. */
  pluginManifests: readonly Pick<PluginManifest, 'matches'>[];
  refreshActiveTabContext: () => Promise<void>;
  writeSyncStorage: (payload: Record<string, unknown>) => Promise<void>;
}

function originPatternsForDomain(domain: string): string[] | null {
  try {
    return customWebsiteOriginPatterns(domain);
  } catch {
    return null;
  }
}

/** Prompt Manager website coverage (non-Google additions disabled; keeps legacy cleanup). */
export function useCustomWebsites({ t, pluginManifests, writeSyncStorage }: CustomWebsitesOptions) {
  const [customWebsites, setCustomWebsites] = useState<string[]>([]);
  const [newWebsiteInput, setNewWebsiteInput] = useState('');
  const [websiteError, setWebsiteError] = useState('');

  const hydrateFromStorage = useCallback(
    (raw: Record<string, unknown>): void => {
      const storedWebsites = raw[StorageKeys.PROMPT_CUSTOM_WEBSITES];
      const rawWebsites: unknown[] = Array.isArray(storedWebsites) ? storedWebsites : [];
      const loaded = sanitizeCustomWebsites(rawWebsites);
      setCustomWebsites(loaded);
      if (
        rawWebsites.length !== loaded.length ||
        rawWebsites.some((website, index) => website !== loaded[index])
      ) {
        void writeSyncStorage({ [StorageKeys.PROMPT_CUSTOM_WEBSITES]: loaded });
      }
    },
    [writeSyncStorage],
  );

  const revokeCustomWebsitePermission = useCallback(
    async (domain: string, remainingWebsites: readonly string[]): Promise<void> => {
      const origins = originPatternsForDomain(domain);
      if (!origins || !browser.permissions?.remove) return;
      const normalized = domain
        .trim()
        .toLowerCase()
        .replace(/^www\./, '');
      if (
        normalized &&
        pluginManifests.some((plugin) =>
          matchesAnyPattern(`https://${normalized}/`, plugin.matches),
        )
      )
        return;
      const stillNeeded = [
        ...pluginsToOriginPatterns(pluginManifests),
        ...remainingWebsites.flatMap((website) => originPatternsForDomain(website) ?? []),
      ];
      if (stillNeeded.some((pattern) => patternWithinAny(pattern, origins))) return;
      try {
        await browser.permissions.remove({ origins });
      } catch (error) {
        console.warn('[Gemini Voyager] Failed to revoke permission for', domain, error);
      }
    },
    [pluginManifests],
  );

  const onWebsiteInputChange = useCallback((value: string): void => {
    setNewWebsiteInput(value);
    setWebsiteError('');
  }, []);

  const handleAddWebsite = useCallback(async (): Promise<void> => {
    setWebsiteError(t('pluginUnsupportedPlatform'));
  }, [t]);

  const handleRemoveWebsite = useCallback(
    async (website: string): Promise<void> => {
      const updated = customWebsites.filter((entry) => entry !== website);
      setCustomWebsites(updated);
      await writeSyncStorage({ [StorageKeys.PROMPT_CUSTOM_WEBSITES]: updated });
      await revokeCustomWebsitePermission(website, updated);
    },
    [customWebsites, revokeCustomWebsitePermission, writeSyncStorage],
  );

  const toggleQuickWebsite = useCallback(
    async (domain: string, isEnabled: boolean): Promise<void> => {
      if (isEnabled) {
        await handleRemoveWebsite(domain);
        return;
      }
      setWebsiteError(t('pluginUnsupportedPlatform'));
    },
    [handleRemoveWebsite, t],
  );

  return {
    customWebsites,
    newWebsiteInput,
    websiteError,
    hydrateFromStorage,
    onWebsiteInputChange,
    handleAddWebsite,
    handleRemoveWebsite,
    toggleQuickWebsite,
  };
}
