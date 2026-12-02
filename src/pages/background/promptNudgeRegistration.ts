export function createPromptNudgeRegistration(_getPluginSiteDomains: () => Set<string>) {
  async function syncPromptNudgeIcon(): Promise<void> {
    if (!chrome.declarativeContent?.onPageChanged) return;
    try {
      await new Promise<void>((resolve) => {
        chrome.declarativeContent.onPageChanged.removeRules(undefined, () => resolve());
      });
    } catch (error) {
      console.warn('[Background] Failed to clear Prompt Manager nudge icon rules:', error);
    }
  }

  return { sync: syncPromptNudgeIcon };
}
