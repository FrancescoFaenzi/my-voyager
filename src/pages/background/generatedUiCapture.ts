import browser from 'webextension-polyfill';

import { StorageKeys } from '@/core/types/common';
import { getVoyagerBuildTarget } from '@/core/utils/browser';
import {
  SAFARI_CLIPBOARD_IMAGE_COPY_REQUEST,
  copySafariNativeImagePng,
} from '@/core/utils/safariNativeClipboard';
const GENERATED_UI_CAPTURE_PERMISSION_ORIGINS = ['<all_urls>'];

export function createGeneratedUiCapture(reconcile: {
  syncCustom(): Promise<void>;
  syncPlugins(): Promise<void>;
}) {
  async function ensureGeneratedUiCapturePermission(): Promise<boolean> {
    return false;
  }

  async function cleanupLegacyGeneratedUiCapturePermission(): Promise<void> {
    const key = StorageKeys.GENERATED_UI_CAPTURE_PERMISSION_CLEANUP_DONE;
    try {
      const stored = await chrome.storage.local.get({ [key]: false });
      if (stored[key] === true || !browser.permissions?.getAll || !browser.permissions?.remove) {
        return;
      }

      const current = await browser.permissions.getAll();
      const removed = current.origins?.includes('<all_urls>')
        ? await browser.permissions.remove({ origins: GENERATED_UI_CAPTURE_PERMISSION_ORIGINS })
        : false;
      await chrome.storage.local.set({ [key]: true });

      if (removed) {
        await reconcile.syncCustom();
        await reconcile.syncPlugins();
      }
    } catch (error) {
      console.warn(
        '[Background] Failed to clean up legacy generated UI capture permission:',
        error,
      );
    }
  }

  function handle(
    message: { type: string; payload?: unknown },
    _sender: chrome.runtime.MessageSender,
  ): Promise<unknown> | null {
    if (
      message.type !== 'gv.generatedUi.ensureCapturePermission' &&
      message.type !== 'gv.generatedUi.captureVisibleTab' &&
      message.type !== SAFARI_CLIPBOARD_IMAGE_COPY_REQUEST
    )
      return null;
    const payload = message.payload as { pngBase64?: unknown } | undefined;
    return (async () => {
      if (message?.type === 'gv.generatedUi.ensureCapturePermission') {
        return { ok: await ensureGeneratedUiCapturePermission() };
      }

      if (message?.type === 'gv.generatedUi.captureVisibleTab') {
        return { ok: false, error: 'capture_unavailable' };
      }

      if (message?.type === SAFARI_CLIPBOARD_IMAGE_COPY_REQUEST) {
        const pngBase64 = typeof payload?.pngBase64 === 'string' ? payload.pngBase64 : '';
        const copied =
          getVoyagerBuildTarget() === 'safari' &&
          pngBase64.length > 0 &&
          (await copySafariNativeImagePng(pngBase64));
        return { ok: true, copied };
      }
    })();
  }
  return { handle, cleanupLegacyGeneratedUiCapturePermission };
}
