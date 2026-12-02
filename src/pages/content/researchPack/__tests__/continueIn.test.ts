import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StorageKeys } from '@/core/types/common';
import { HANDOFF_MESSAGES, type HandoffMessage } from '@/features/researchPack/services/handoff';

import { startResearchPack } from '../index';
import { clickAdd, flush, sharedStorage, turn } from './fixtures';

const KEY = StorageKeys.RESEARCH_PACK;

function continueButton(target: 'chatgpt' | 'claude'): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>(`.gv-rp-continue-btn[data-target="${target}"]`);
}

describe('research pack: continue in ChatGPT / Claude', () => {
  let stop: (() => void) | null = null;
  let send: ReturnType<typeof vi.fn<(message: HandoffMessage) => Promise<unknown>>>;
  let writeClipboard: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;

  const opens = () =>
    send.mock.calls
      .map(([message]) => message)
      .filter(({ type }) => type === HANDOFF_MESSAGES.open);

  async function startWithOneItem(): Promise<void> {
    const host = turn('<p>Answer about Rayleigh scattering.</p>');
    stop = startResearchPack({
      store: sharedStorage().store,
      resolveKey: async () => KEY,
      continueIn: { send, writeClipboard, hasNavigationApi: () => true },
    });
    clickAdd(host);
    await flush();
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    send = vi.fn(async () => ({ chatgpt: false, claude: false }));
    writeClipboard = vi.fn(async () => {});
  });

  afterEach(() => {
    stop?.();
    stop = null;
    document.body.innerHTML = '';
  });

  it('omits Continue in ChatGPT / Claude buttons from the panel', async () => {
    await startWithOneItem();
    expect(continueButton('chatgpt')).toBeNull();
    expect(continueButton('claude')).toBeNull();
    expect(opens()).toEqual([]);
    expect(writeClipboard).not.toHaveBeenCalled();
  });

  it('leaves no continue buttons in DOM after stop', async () => {
    stop = startResearchPack({
      store: sharedStorage().store,
      resolveKey: async () => KEY,
      continueIn: { send, writeClipboard, hasNavigationApi: () => true },
    });
    await flush();
    stop();
    stop = null;
    expect(document.querySelector('[data-target="chatgpt"]')).toBeNull();
    expect(document.querySelector('[data-target="claude"]')).toBeNull();
  });
});
