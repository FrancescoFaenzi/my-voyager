import { type ReactNode, useMemo, useState } from 'react';

import { Card, CardContent } from '@/components/ui/card';
import { useLanguage } from '@/contexts/LanguageContext';
import { StorageKeys } from '@/core/types/common';
import {
  getVoyagerBuildTarget,
  isSafari,
  supportsExtensionNotifications,
} from '@/core/utils/browser';
import { isRTLLanguage } from '@/core/utils/rtl';
import { OFFICIAL_PLUGIN_IDS } from '@/features/plugins/sites/featureOwners';

import { AiStudioEnableCard } from './components/AiStudioEnableCard';
import { CloudSyncSettings } from './components/CloudSyncSettings';
import { DiagnosticsExportCard } from './components/DiagnosticsExportCard';
import { FolderSettingsCard } from './components/FolderSettingsCard';
import { GeneralSettingsCard } from './components/GeneralSettingsCard';
import { KeyboardShortcutSettings } from './components/KeyboardShortcutSettings';
import { NativeHealthNotice } from './components/NativeHealthNotice';
import { NativeLocalPluginsSection } from './components/NativeLocalPluginsSection';
import { PopupFooter } from './components/PopupFooter';
import { PopupHeader } from './components/PopupHeader';
import { PopupLayoutSettings } from './components/PopupLayoutSettings';
import { PopupSearchBox } from './components/PopupSearchBox';
import { PopupSection } from './components/PopupSection';
import { PopupToc } from './components/PopupToc';
import { PopupUpdateBanner } from './components/PopupUpdateBanner';
import { PromptManagerSettingsCard } from './components/PromptManagerSettingsCard';
import { StarredHistory } from './components/StarredHistory';
import { StorageManager } from './components/StorageManager';
import { StorageQuotaCard } from './components/StorageQuotaCard';
import { ToolbarPinHint } from './components/ToolbarPinHint';
import { UndoToast } from './components/UndoToast';
import { useActivePopupTab } from './hooks/useActivePopupTab';
import { useFolderPopupSettings } from './hooks/useFolderPopupSettings';
import { useFolderStructureCopy } from './hooks/useFolderStructureCopy';
import { useGeneralPopupSettings } from './hooks/useGeneralPopupSettings';
import { useNativeHealth } from './hooks/useNativeHealth';
import { usePopupBrandTheme } from './hooks/usePopupBrandTheme';
import { usePopupLayoutSettings } from './hooks/usePopupLayoutSettings';
import { usePopupPlugins } from './hooks/usePopupPlugins';
import { usePopupReleaseInfo } from './hooks/usePopupReleaseInfo';
import { usePopupScrollRestoration } from './hooks/usePopupScrollRestoration';
import {
  type PopupSectionId,
  type PopupSectionOptions,
  usePopupSections,
} from './hooks/usePopupSections';
import { usePopupSettingsHydration } from './hooks/usePopupSettingsHydration';
import { usePromptDataTransfer } from './hooks/usePromptDataTransfer';
import { usePromptManagerSettings } from './hooks/usePromptManagerSettings';
import { useUndoToast } from './hooks/useUndoToast';
import { OfficialPluginCards } from './officialPlugins/OfficialPluginCards';
import { useContextSyncRequest } from './officialPlugins/useContextSyncRequest';
import { useOfficialPluginList } from './officialPlugins/useOfficialPluginList';
import { writePopupSyncStorage } from './utils/popupStorage';
import { isPluginPopupSite } from './utils/siteMode';

interface PopupProps {
  sourceTabId?: number;
}

export default function Popup({ sourceTabId }: PopupProps = {}) {
  const { t, language } = useLanguage();
  const [showStarredHistory, setShowStarredHistory] = useState(false);
  const [showStorageManager, setShowStorageManager] = useState(false);
  const [aiStudioEnabled, setAiStudioEnabled] = useState(true);
  const tab = useActivePopupTab(sourceTabId);
  const plugins = usePopupPlugins(tab);
  // A page no manifest can match (chrome://, file://) still lists the effect: it is one shared
  // choice, and applies on the next page that can show it.
  const officialManifests = useMemo(() => {
    const scoped = plugins.siteScopedManifests;
    if (scoped.some((plugin) => plugin.id === OFFICIAL_PLUGIN_IDS.visualEffects)) return scoped;
    const effects = plugins.pluginManifests.find(
      (plugin) => plugin.id === OFFICIAL_PLUGIN_IDS.visualEffects,
    );
    return effects ? [...scoped, effects] : scoped;
  }, [plugins.siteScopedManifests, plugins.pluginManifests]);
  const nativeHealth = useNativeHealth(tab.activeTabId, tab.activeUrl);
  const isAIStudio = tab.activeAccountPlatform === 'aistudio';
  const isSafariBrowser = getVoyagerBuildTarget() === 'safari' || isSafari();
  const officialPlugins = useOfficialPluginList({
    manifests: officialManifests,
    pluginState: plugins.pluginState,
    legacy: plugins.legacySettings,
    legacyLoaded: plugins.legacySettingsLoaded,
    context: { isSafariBrowser },
    formFactor: plugins.formFactor,
  });
  const canUseSystemNotifications = supportsExtensionNotifications();
  const currentPlatformLabel = isAIStudio ? t('platformAIStudio') : t('platformGemini');
  const isPluginSite = isPluginPopupSite(tab.activeUrl, plugins.siteScopedManifests);
  const theme = usePopupBrandTheme({
    activeUrl: isPluginSite ? '' : tab.activeUrl,
    pluginManifests: plugins.pluginManifests,
    pluginSiteOverride: plugins.pluginSiteOverride,
  });
  const release = usePopupReleaseInfo(isSafariBrowser);

  // These owners remain mounted while search hides cards or an auxiliary view opens.
  const folder = useFolderPopupSettings({
    activeAccountPlatform: tab.activeAccountPlatform,
    writeSyncStorage: writePopupSyncStorage,
  });
  const general = useGeneralPopupSettings({
    writeSyncStorage: writePopupSyncStorage,
    isSafariBrowser,
    canUseSystemNotifications,
    storedResponseNotification: plugins.legacySettingsLoaded
      ? plugins.legacySettings[StorageKeys.RESPONSE_COMPLETE_NOTIFICATION_ENABLED] === true
      : undefined,
  });
  const layout = usePopupLayoutSettings({ isAIStudio });
  const promptManager = usePromptManagerSettings({
    t,
    pluginManifests: plugins.pluginManifests,
    refreshActiveTabContext: tab.refreshActiveTabContext,
    writeSyncStorage: writePopupSyncStorage,
  });
  const promptTransfer = usePromptDataTransfer(t);
  const folderStructureCopy = useFolderStructureCopy(language, sourceTabId);
  // Above every early return and section: a sync in flight outlives its card.
  const contextSync = useContextSyncRequest(sourceTabId);
  const sections = usePopupSections({
    // Non-Google sites hide native sections through `isPluginSite`.
    nativePopupPlatform: tab.activeAccountPlatform ?? 'gemini',
    isPluginSite,
    officialPluginTopics: officialPlugins.topics,
    officialPluginSearchItems: officialPlugins.searchItems,
    t,
    writeSyncStorage: writePopupSyncStorage,
  });
  usePopupSettingsHydration({
    folder: folder.hydrateFromStorage,
    general: general.hydrateFromStorage,
    promptManager: promptManager.hydrateFromStorage,
    sections: sections.hydrateFromStorage,
    aiStudio: setAiStudioEnabled,
  });
  usePopupScrollRestoration({
    activeTabContextLoaded: tab.activeTabContextLoaded,
    hasSettingsSearch: sections.hasSettingsSearch,
    isPluginSite,
    showStarredHistory,
    showStorageManager,
  });
  const undoToast = useUndoToast();
  const rtl = isRTLLanguage(language) ? 'rtl' : undefined;
  const wrapSection = (id: PopupSectionId, content: ReactNode, options?: PopupSectionOptions) => (
    <PopupSection key={id} {...sections.getSectionProps(id, options)}>
      {content}
    </PopupSection>
  );
  if (showStarredHistory)
    return (
      <StarredHistory sourceTabId={sourceTabId} onClose={() => setShowStarredHistory(false)} />
    );
  if (showStorageManager)
    return (
      <div style={theme.style}>
        <StorageManager
          onClose={() => setShowStorageManager(false)}
          onManageHighlights={() => {
            setShowStorageManager(false);
            setShowStarredHistory(true);
          }}
        />
      </div>
    );
  return (
    <div className="bg-background text-foreground w-[360px]" style={theme.style}>
      <PopupHeader themePicker={theme.picker} t={t}>
        {!isPluginSite && (
          <>
            <PopupSearchBox
              query={sections.settingsSearchQuery}
              onChange={sections.updateSettingsSearchQuery}
              dir={rtl}
              t={t}
            />
            {!sections.hasSettingsSearch && (
              <PopupToc sections={sections.displayedSections} dir={rtl} t={t} />
            )}
          </>
        )}
      </PopupHeader>
      <div className="flex flex-col gap-4 p-5">
        {/* First under the header, above the update banner (order -2, earlier in DOM). */}
        <ToolbarPinHint style={{ order: -2 }} />
        {!isPluginSite && sections.hasSettingsSearch && !sections.hasVisibleSearchResults && (
          <Card style={{ order: -2.5 }} className="p-4 text-center" role="status">
            <p className="text-muted-foreground text-sm">{t('popupSettingsSearchNoResults')}</p>
          </Card>
        )}
        <NativeHealthNotice
          style={{ order: -2 }}
          entries={nativeHealth.visibleEntries}
          language={language}
          onDismiss={nativeHealth.dismiss}
          t={t}
        />
        <PopupUpdateBanner release={release} isSafariBrowser={isSafariBrowser} t={t} />
        {!isPluginSite && (
          <div style={{ order: sections.getSectionProps('cloudSync').order + 1 }}>
            <StorageQuotaCard onManage={() => setShowStorageManager(true)} />
          </div>
        )}
        {/* AI Studio master toggle - only shown when on AI Studio */}
        {isAIStudio && (
          <AiStudioEnableCard
            style={{ order: -1 }}
            checked={aiStudioEnabled}
            onChange={(checked) => {
              setAiStudioEnabled(checked);
              void writePopupSyncStorage({ [StorageKeys.GV_AISTUDIO_ENABLED]: checked });
            }}
            t={t}
          />
        )}
        {/* Cloud Sync */}
        {wrapSection('cloudSync', <CloudSyncSettings sourceTabId={sourceTabId} />, {
          allowPluginSite: false,
        })}
        {isPluginSite && (
          <Card style={{ order: -2 }} className="p-4">
            <CardContent className="p-0">
              <p className="text-muted-foreground text-xs leading-relaxed">
                {t('geminiOnlyNotice')}
              </p>
            </CardContent>
          </Card>
        )}
        {/* Folder Options */}
        {wrapSection(
          'folder',
          <FolderSettingsCard
            values={folder.values}
            onChange={folder.onChange}
            accountIsolation={{
              enabled: folder.accountIsolationEnabled,
              platformLabel: currentPlatformLabel,
              onChange: folder.onAccountIsolationChange,
            }}
            aiStructureCopy={folderStructureCopy}
            isVisible={(settingId) => sections.shouldShowSetting('folder', settingId)}
            t={t}
          />,
        )}
        <PopupLayoutSettings settings={layout} t={t} wrapSection={wrapSection} />
        {/* Keyboard Shortcuts */}
        {wrapSection('keyboardShortcuts', <KeyboardShortcutSettings />, {
          allowPluginSite: false,
        })}

        {wrapSection(
          'promptManager',
          <PromptManagerSettingsCard
            settings={promptManager}
            transfer={promptTransfer}
            isPluginSite={isPluginSite}
            isVisible={(id) => sections.shouldShowSetting('promptManager', id)}
            t={t}
          />,
        )}
        {/* General Options */}
        {wrapSection(
          'general',
          <GeneralSettingsCard
            values={general.values}
            onChange={general.onChange}
            remoteAnnouncementPermissionCta={{
              visible:
                general.values.remoteAnnouncementEnabled &&
                canUseSystemNotifications &&
                !general.remoteAnnouncementPermissionGranted,
              onRequest: general.requestRemoteAnnouncementSystemPermission,
            }}
            isVisible={(settingId) => sections.shouldShowSetting('general', settingId)}
            t={t}
          />,
        )}

        {/* Official plugins on Gemini / AI Studio: one switch per feature, in topic cards. */}
        <OfficialPluginCards
          rows={officialPlugins.rows}
          statuses={plugins.pluginStatuses}
          nameSources={plugins.siteScopedManifests}
          isVisible={(topic, pluginId) => sections.shouldShowSetting(topic, pluginId)}
          onToggle={officialPlugins.setEnabled}
          onFlip={officialPlugins.flipEnabled}
          onSettingsChange={officialPlugins.setSettings}
          controls={{ responseNotification: general.responseNotification }}
          panelIo={{
            values: officialPlugins.panelValues,
            write: officialPlugins.writePanel,
            contextSync,
            openStarredHistory: () => setShowStarredHistory(true),
          }}
          onUndoOffer={undoToast.show}
          wrapSection={wrapSection}
          language={language}
          t={t}
        />
        {/* Gemini / AI Studio have no plugin page; local plugins get one section here. */}
        {wrapSection(
          'localPlugins',
          <NativeLocalPluginsSection
            plugins={{
              manifests: plugins.siteScopedManifests,
              loading: plugins.pluginsLoading,
              activeUrl: tab.activeUrl,
              sourceIds: plugins.pluginSourceIds,
              blockedUpdates: plugins.pluginBlockedUpdates,
              statuses: plugins.pluginStatuses,
            }}
            t={t}
          />,
        )}
      </div>

      <PopupFooter
        extVersion={release.extVersion}
        releaseUrl={release.releaseUrl}
        language={language}
        t={t}
      >
        <DiagnosticsExportCard
          activeUrl={tab.activeUrl}
          loading={plugins.pluginsLoading || !plugins.pluginStateLoaded}
          nativeHealth={nativeHealth.entries}
          plugins={plugins.diagnosticPlugins}
        />
      </PopupFooter>
      <UndoToast
        offer={undoToast.offer}
        undoLabel={t('pluginToggleUndo')}
        onUndo={undoToast.undo}
        onHover={undoToast.setHovered}
        onFocusInside={undoToast.setFocused}
        containerRef={undoToast.containerRef}
        dir={rtl}
      />
    </div>
  );
}
