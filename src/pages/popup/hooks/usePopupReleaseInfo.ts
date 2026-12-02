import { useEffect, useState } from 'react';

import { shouldShowSafariUpdateReminder } from '@/core/utils/browser';
import { shouldShowUpdateReminderForCurrentVersion } from '@/core/utils/updateReminder';
import { compareVersions } from '@/core/utils/version';

const normalizeVersionString = (version?: string | null): string | null => {
  if (!version) return null;
  const trimmed = version.trim();
  return trimmed ? trimmed.replace(/^v/i, '') : null;
};

const toReleaseTag = (version?: string | null): string | null => {
  if (!version) return null;
  const trimmed = version.trim();
  if (!trimmed) return null;
  return trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
};

export function usePopupReleaseInfo(isSafariBrowser: boolean) {
  const [extVersion, setExtVersion] = useState<string | null>(null);
  const latestVersion: string | null = null;
  const safariDmgUrl: string | null = null;
  useEffect(() => {
    try {
      const version = chrome?.runtime?.getManifest?.()?.version;
      if (version) {
        setExtVersion(version);
      }
    } catch (err) {
      console.error('[Gemini Voyager] Failed to get extension version:', err);
    }
  }, []);

  const normalizedCurrentVersion = normalizeVersionString(extVersion);
  const normalizedLatestVersion = normalizeVersionString(latestVersion);
  const safariUpdateReminderEnabled = isSafariBrowser && shouldShowSafariUpdateReminder();
  const shouldShowUpdateNotification = shouldShowUpdateReminderForCurrentVersion({
    currentVersion: normalizedCurrentVersion,
    isSafariBrowser,
    safariReminderEnabled: safariUpdateReminderEnabled,
  });
  const hasUpdate =
    shouldShowUpdateNotification && normalizedCurrentVersion && normalizedLatestVersion
      ? compareVersions(normalizedLatestVersion, normalizedCurrentVersion) > 0
      : false;
  const latestReleaseTag = toReleaseTag(latestVersion ?? normalizedLatestVersion ?? undefined);
  const latestReleaseUrl = latestReleaseTag
    ? `https://github.com/voyager-crew/voyager/releases/tag/${latestReleaseTag}`
    : 'https://github.com/voyager-crew/voyager/releases/latest';
  const currentReleaseTag = toReleaseTag(extVersion);
  const releaseUrl = extVersion
    ? `https://github.com/voyager-crew/voyager/releases/tag/${currentReleaseTag ?? `v${extVersion}`}`
    : 'https://github.com/voyager-crew/voyager/releases';

  return {
    extVersion,
    normalizedCurrentVersion,
    normalizedLatestVersion,
    safariDmgUrl,
    hasUpdate,
    latestReleaseUrl,
    releaseUrl,
  };
}
