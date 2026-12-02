import { CleanupPositions } from '@/core/types/cleanupPositions';
import { StorageKeys } from '@/core/types/common';
import { CleanupManager } from '@/core/utils/cleanupManager';
import {
  hasValidExtensionContext,
  isExtensionContextInvalidatedError,
} from '@/core/utils/extensionContext';
import { startPluginHost } from '@/features/plugins';
import { createOfficialAdmission } from '@/features/plugins/runtime/officialAdmission';
import { isStaticallyInjectedHost } from '@/features/plugins/sites/hostPolicy';
import { SiteRegistry } from '@/features/plugins/sites/registry';
import { initI18n } from '@/utils/i18n';

import { admitAIStudioFolders } from './aistudioFolderStartup';
import { startAIStudioSidebarLayout } from './aistudioSidebarStartup';
import { admitBatchDelete } from './batchDeleteStartup';
import { claimContentScript } from './contentScriptHandoff';
import { startDevSettingsBridge } from './devSettingsBridge';
import { flushDraftsBeforeUnload } from './draftSave/draftUnloadFlush';
import { type NativeFeature, type StopNativeFeature, mountNativeFeature } from './featureLifecycle';
import { startFolderSpacingAdjuster } from './folderSpacing/index';
import { createGeminiBuiltinStartup } from './geminiBuiltinStartup';
import { startGeminiPage } from './geminiPageStartup';
import {
  HEAVY_FEATURE_INIT_DELAY,
  LIGHT_FEATURE_INIT_DELAY,
  getInitializationDelay,
  yieldToIdle,
} from './initPacing';
import { enterInitialization } from './initializationEntry';
import { createGeminiInputStartup, startAIStudioSendKeys, startPageSendKeys } from './inputStartup';
import { initKaTeXConfig } from './katexConfig';
import { NATIVE_FEATURES } from './nativeFeatures';
import { createOnboardingCoachmarks } from './onboardingCoachmarks';
import { PageRetiredError, createPageSteps } from './pageInitSteps';
import { ensureScheme, stopScheme } from './platformTheme/scheme';
import { registerBuiltinNativeHandlers } from './pluginNativeRegistration';
import { createPromptManagerEngine } from './prompt/promptManagerEngine';
import { resolvePromptSiteAdapter } from './prompt/resolvePromptSiteAdapter';
import { createGeminiRendererStartup } from './rendererStartup';
import { createSelectionStartup } from './selectionStartup';
import { admitSiteCheck } from './siteCheckStartup';
import { admitVisualEffectsForPage } from './visualEffectsStartup';

// Suppress Vite's CSS preload errors in the Chrome extension content script context.
// Dynamic imports (e.g., mermaid) trigger Vite's __vitePreload helper which tries to
// create <link> elements with paths like "/assets/foo.css". In a content script, these
// resolve to the web page origin (e.g., https://gemini.google.com/assets/foo.css)
// instead of the extension, causing false "Unable to preload CSS" errors.
// The CSS is already injected via contentStyle.css, so these preloads are unnecessary.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
});

if (import.meta.env.VOYAGER_DEV_SETTINGS_BRIDGE && isStaticallyInjectedHost(location.hostname)) {
  startDevSettingsBridge();
}

const cleanupManager = new CleanupManager();
// Aborted only when a newer copy retires this one, never on `beforeunload`
// (the user may cancel it): a start still in flight then stops itself at once.
const pageLifetime = new AbortController();
// One per content-script instance: initializeFeatures admits packaged official
// plugins where their native modules used to start, then closes it.
const officialAdmission = createOfficialAdmission();
const promptManager = createPromptManagerEngine(
  resolvePromptSiteAdapter(location.href),
  cleanupManager,
  pageLifetime.signal,
);
const geminiRenderers = createGeminiRendererStartup(
  officialAdmission,
  cleanupManager,
  pageLifetime.signal,
);
const geminiInputs = createGeminiInputStartup(officialAdmission, cleanupManager);
const geminiBuiltins = createGeminiBuiltinStartup(
  officialAdmission,
  cleanupManager,
  pageLifetime.signal,
);
const selectionStartup = createSelectionStartup(
  officialAdmission,
  cleanupManager,
  pageLifetime.signal,
);
const timelineCoachmarkLifetime = new AbortController();
cleanupManager.registerCleanupFunction(
  () => timelineCoachmarkLifetime.abort(),
  CleanupPositions.CleanupTimelineCoachmarks,
);
const showOnboardingCoachmarks = createOnboardingCoachmarks(timelineCoachmarkLifetime.signal);

// Every await in initializeFeatures goes through these, so a starter it calls
// directly (Quote Reply, folders, export buttons, …) never runs after retirement.
const { settle, adopt } = createPageSteps(pageLifetime.signal);

/** Mount a native feature for this page: one that settles after retirement stops at once. */
function mountForPage(feature: NativeFeature): Promise<StopNativeFeature> {
  return mountNativeFeature(cleanupManager, feature, pageLifetime.signal);
}

let initialized = false;
let initializationTimer: number | null = null;

/**
 * Initialize all features sequentially to reduce simultaneous load
 */
async function initializeFeatures(): Promise<void> {
  if (initialized) return;
  initialized = true;

  // Only the call that took initialization closes admission: every early
  // return (custom coverage, Enterprise, AI Studio off) or failure below
  // leaves the official plugins it did not admit denied.
  try {
    if (!hasValidExtensionContext() || !isStaticallyInjectedHost(location.hostname)) {
      return;
    }

    await settle(promptManager.startComposerFeatures());

    const delay = (ms: number) => settle(yieldToIdle(ms));

    // Custom-website coverage and Gemini Enterprise end initialization here.
    const entry = await enterInitialization(location, document, {
      settle,
      followCoverage: (host) => promptManager.followCoverage(host),
      mountEdgeNotice: () => mountForPage(NATIVE_FEATURES.edgeFinalVersionNotice),
      startEnterprisePanel: () => promptManager.startPanel(),
    });
    if (entry !== 'start-points') return;
    admitSiteCheck(officialAdmission, location.href);

    if (location.hostname === 'gemini.google.com') {
      await startGeminiPage({
        settle,
        adopt,
        delay,
        mountForPage,
        admission: officialAdmission,
        cleanupManager,
        lifetime: pageLifetime.signal,
        builtins: geminiBuiltins,
        inputs: geminiInputs,
        renderers: geminiRenderers,
        selection: selectionStartup,
        showOnboardingCoachmarks,
      });
    }

    if (
      location.hostname === 'gemini.google.com' ||
      location.hostname === 'aistudio.google.com' ||
      location.hostname === 'aistudio.google.cn'
    ) {
      await settle(promptManager.startPanel());
      await delay(HEAVY_FEATURE_INIT_DELAY);
    }

    // Not on Gemini Enterprise (returned above): the native diagram renderers
    // never ran there, and the official manifests do not match it.
    if (location.hostname === 'gemini.google.com') {
      // Mermaid, WaveDrom and ECharts (lazy-loaded), then user message LaTeX.
      await settle(geminiRenderers.startRenderers());
      await delay(LIGHT_FEATURE_INIT_DELAY);
    }

    if (location.hostname === 'aistudio.google.com' || location.hostname === 'aistudio.google.cn') {
      // Check if user has disabled Voyager on AI Studio
      const aiStudioEnabled = await settle(
        new Promise<boolean>((resolve) => {
          try {
            chrome.storage?.sync?.get({ [StorageKeys.GV_AISTUDIO_ENABLED]: true }, (res) =>
              resolve(res?.[StorageKeys.GV_AISTUDIO_ENABLED] !== false),
            );
          } catch {
            resolve(true);
          }
        }),
      );

      if (!aiStudioEnabled) {
        console.log('[Gemini Voyager] AI Studio features disabled by user');
        // Admit while off: PluginHost follows the master live and can remount without a reload.
        startAIStudioSidebarLayout(officialAdmission);
        admitAIStudioFolders(officialAdmission, { masterOn: false, lifetime: pageLifetime.signal });
        officialAdmission.admit('aistudio', 'formulaCopy');
        await settle(startAIStudioSendKeys(officialAdmission));
        return;
      }

      startAIStudioSidebarLayout(officialAdmission);
      admitBatchDelete(officialAdmission, 'aistudio', pageLifetime.signal);
      admitAIStudioFolders(officialAdmission, { masterOn: true, lifetime: pageLifetime.signal });
      await delay(HEAVY_FEATURE_INIT_DELAY);

      startFolderSpacingAdjuster('aistudio');
      await delay(LIGHT_FEATURE_INIT_DELAY);

      // Formula copy support for AI Studio
      officialAdmission.admit('aistudio', 'formulaCopy');
      await delay(LIGHT_FEATURE_INIT_DELAY);

      // Send behavior (Enter to send)
      await settle(startAIStudioSendKeys(officialAdmission));
      await delay(LIGHT_FEATURE_INIT_DELAY);
    }
  } catch (e) {
    // Retired at an async boundary: the cleanups already ran, nothing more starts.
    if (e instanceof PageRetiredError) return;
    if (isExtensionContextInvalidatedError(e)) {
      return;
    }
    console.error('[Gemini Voyager] Initialization error:', e);
  } finally {
    officialAdmission.close();
  }
}

/**
 * Handle tab visibility changes
 */
function handleVisibilityChange(): void {
  if (document.visibilityState === 'visible' && !initialized) {
    // Tab became visible before initialization completed
    // Cancel any pending delayed initialization and start immediately
    if (initializationTimer !== null) {
      clearTimeout(initializationTimer);
      initializationTimer = null;
      console.log('[Gemini Voyager] Tab became visible, initializing immediately');
    }
    initializeFeatures();
  }
}

// Main initialization logic
(function () {
  try {
    if (!hasValidExtensionContext()) return;
    if (!isStaticallyInjectedHost(location.hostname)) return;

    // Before anything mounts: an orphan left by an extension reload/update
    // would otherwise keep its rail, panels and observers beside ours.
    claimContentScript(
      () => {
        initialized = true;
        // An initialization still running in this orphan admits nothing more
        // and mounts nothing more; the plugin host itself stops with the
        // cleanups below.
        officialAdmission.close();
        pageLifetime.abort();
        if (initializationTimer !== null) clearTimeout(initializationTimer);
        initializationTimer = null;
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        try {
          cleanupManager.executeCleanups();
        } catch {
          // An orphan's chrome.* calls throw; every other cleanup has still run.
        }
      },
      () => !hasValidExtensionContext(),
    );

    ensureScheme(SiteRegistry.createDefault().resolveByUrl(location.href)?.theme ?? null);
    cleanupManager.registerCleanupFunction(stopScheme, CleanupPositions.CleanupSchemeBridge);

    cleanupManager.registerCleanupFunction(
      registerBuiltinNativeHandlers(),
      CleanupPositions.CleanupVisualEffects,
    );
    admitVisualEffectsForPage(officialAdmission, false);

    // Answer the background's ping so injectPluginScriptIntoOpenTabs can tell
    // a live content script from a missing/orphaned one and skip re-injecting
    // CSS/JS into tabs that already run us.
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if ((message as { type?: string } | null)?.type === 'gv.content.ping') {
        sendResponse({ ok: true });
      }
    });

    // Saved Library and cloud sync need the same account identity as highlights.
    // This bridge must exist even when optional Folder Manager code never starts.
    void mountForPage(NATIVE_FEATURES.accountContextBridge);

    void mountForPage(NATIVE_FEATURES.chatGptJump);

    // Gemini and AI Studio send keys: one page coordinator that the native send
    // behavior and send plugins register on, so it exists before the host.
    startPageSendKeys(location.hostname, cleanupManager);
    cleanupManager.registerCleanupFunction(
      flushDraftsBeforeUnload,
      CleanupPositions.FlushDraftsBeforeUnload,
    );

    cleanupManager.registerCleanupFunction(
      startPluginHost({ admission: officialAdmission }),
      CleanupPositions.CleanupPluginHost,
    );

    void mountForPage(NATIVE_FEATURES.brandTheme);

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isExtensionContextInvalidatedError(event.reason)) {
        event.preventDefault();
      }
    };
    const onWindowError = (event: ErrorEvent) => {
      if (isExtensionContextInvalidatedError(event.error ?? event.message)) {
        event.preventDefault();
      }
    };
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    cleanupManager.registerCleanupFunction(
      () => window.removeEventListener('unhandledrejection', onUnhandledRejection),
      CleanupPositions.RemoveUnhandledRejectionEventListener,
    );
    window.addEventListener('error', onWindowError);
    cleanupManager.registerCleanupFunction(
      () => window.removeEventListener('error', onWindowError),
      CleanupPositions.RemoveErrorEventListener,
    );
    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (
        (areaName !== 'sync' && areaName !== 'local') ||
        location.hostname !== 'gemini.google.com'
      ) {
        return;
      }

      geminiInputs.handleStorageChange(changes, areaName);
    };

    void mountForPage(NATIVE_FEATURES.remoteAnnouncements);

    // Initialize KaTeX configuration early to suppress Unicode warnings
    // This must run before any formulas are rendered on the page
    initKaTeXConfig();
    // Initialize i18n early to ensure translations are available
    initI18n().catch((e) => console.error('[Gemini Voyager] i18n init error:', e));
    void mountForPage(NATIVE_FEATURES.storageQuotaWarning);
    chrome.storage?.onChanged?.addListener(onStorageChanged);
    cleanupManager.registerCleanupFunction(
      () => chrome.storage?.onChanged?.removeListener(onStorageChanged),
      CleanupPositions.RemoveStorageOnChangedListener,
    );

    const delay = getInitializationDelay();

    if (delay === 0) {
      // Immediate initialization for foreground tabs
      initializeFeatures();
    } else {
      // Delayed initialization for background tabs
      initializationTimer = window.setTimeout(() => {
        initializationTimer = null;
        initializeFeatures();
      }, delay);
    }

    // Listen for visibility changes to handle tab switching
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Setup cleanup on page unload to prevent memory leaks
    window.addEventListener('beforeunload', () => {
      try {
        cleanupManager.executeCleanups();
      } catch (e) {
        if (isExtensionContextInvalidatedError(e)) {
          return;
        }
        console.error('[Gemini Voyager] Cleanup error:', e);
      }
    });
  } catch (e) {
    if (isExtensionContextInvalidatedError(e)) {
      return;
    }
    console.error('[Gemini Voyager] Fatal initialization error:', e);
  }
})();
