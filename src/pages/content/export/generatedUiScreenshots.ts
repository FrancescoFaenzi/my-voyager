/**
 * Screenshots of Gemini's generated-UI iframes for rich exports.
 *
 * Exports cannot read the cross-origin `gemini-code-immersive` iframes, so the
 * background captures the visible tab and this module crops each frame out of
 * it and inserts the image next to the frame. The inserted sections are part of
 * the live DOM only while an export runs; callers remove them afterwards.
 */

const GENERATED_UI_SCREENSHOT_SECTION_CLASS = 'gv-generated-ui-screenshot-section';

/** Remove inserted screenshots, except those already moved into the PDF print container. */
export function removeGeneratedUiScreenshotSections(): void {
  document.querySelectorAll(`.${GENERATED_UI_SCREENSHOT_SECTION_CLASS}`).forEach((el) => {
    // PDFPrintService owns the print container lifecycle after window.print().
    if (el.closest('#gv-pdf-print-container')) return;
    el.remove();
  });
}

/**
 * Disabled: Generated UI screenshots previously required <all_urls> host permission.
 * Export falls back cleanly to the interactive frame's link/text representation.
 */
export async function ensureGeneratedUiScreenshotPermission(): Promise<void> {}

export async function captureGeneratedUiScreenshots(): Promise<void> {
  removeGeneratedUiScreenshotSections();
}
