import { BRIDGE_ACCOUNT_MAIN_SCRIPT_ID } from './bridge/accountObserverRegistration';
import { CHATGPT_PRO_USAGE_MAIN_SCRIPT_ID } from './chatgptProUsageRegistration';
import { unregisterRegisteredContentScripts } from './contentScriptRegistration';
import { createPromptNudgeRegistration } from './promptNudgeRegistration';
import { syncShadowKeyGuardRegistration } from './shadowKeyGuardRegistration';

const CUSTOM_CONTENT_SCRIPT_ID = 'gv-custom-content-script';
const PLUGIN_CONTENT_SCRIPT_ID = 'gv-plugin-content-script';
const PLUGIN_EMBEDDED_CONTENT_SCRIPT_ID = 'gv-plugin-embedded-content-script';
const CLAUDE_USAGE_MAIN_SCRIPT_ID = 'gv-plugin-claude-usage-main';

export function createSiteAccessRegistration() {
  async function refreshPluginSiteDomains(): Promise<void> {
    // Non-Google plugin sites and custom websites are disabled.
  }

  let customContentScriptSyncQueue: Promise<void> = Promise.resolve();

  function syncCustomContentScripts(_domains?: string[]): Promise<void> {
    const next = customContentScriptSyncQueue.then(() => doSyncCustomContentScripts());
    customContentScriptSyncQueue = next.catch(() => {});
    return next;
  }

  async function doSyncCustomContentScripts(): Promise<void> {
    if (!chrome.scripting?.unregisterContentScripts) return;
    await unregisterRegisteredContentScripts(chrome.scripting, [CUSTOM_CONTENT_SCRIPT_ID]);
  }

  let pluginContentScriptSyncQueue: Promise<void> = Promise.resolve();

  function syncPluginContentScripts(): Promise<void> {
    const next = pluginContentScriptSyncQueue.then(() => doSyncPluginContentScripts());
    pluginContentScriptSyncQueue = next.catch(() => {});
    return next;
  }

  async function doSyncPluginContentScripts(): Promise<void> {
    if (!chrome.scripting?.unregisterContentScripts) return;
    await syncShadowKeyGuardRegistration({
      scripting: chrome.scripting,
      manifest: chrome.runtime.getManifest(),
      enabledPlugins: [],
      filterGranted: async () => [],
      toResource: (path) => path,
    });
    await unregisterRegisteredContentScripts(chrome.scripting, [
      PLUGIN_CONTENT_SCRIPT_ID,
      PLUGIN_EMBEDDED_CONTENT_SCRIPT_ID,
      CLAUDE_USAGE_MAIN_SCRIPT_ID,
      CHATGPT_PRO_USAGE_MAIN_SCRIPT_ID,
      BRIDGE_ACCOUNT_MAIN_SCRIPT_ID,
    ]);
  }

  const { sync: syncPromptNudgeIcon } = createPromptNudgeRegistration(() => new Set());

  async function permissionAdded(_origins?: string[]): Promise<void> {
    await syncCustomContentScripts();
    await syncPluginContentScripts();
    await syncPromptNudgeIcon();
  }

  function permissionRemoved(): void {
    void syncCustomContentScripts();
    void syncPluginContentScripts();
    void syncPromptNudgeIcon();
  }

  return {
    syncCustom: syncCustomContentScripts,
    syncPlugins: syncPluginContentScripts,
    refreshPluginSiteDomains,
    syncPromptNudgeIcon,
    permissionAdded,
    permissionRemoved,
  };
}
