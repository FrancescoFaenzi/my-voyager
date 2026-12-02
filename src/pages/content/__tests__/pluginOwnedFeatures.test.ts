/**
 * Gemini and AI Studio with features owned by their packaged official plugins,
 * on the owner table this build ships (nothing here replaces it): the content
 * start points admit the official plugin instead of starting the native
 * module, and the real bundled catalog, builtin plugins, local source and host
 * decide what runs. The formula runtime is a counter; prompt history and input
 * collapse run their real builtin handlers.
 */
import { type Mock, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { StorageKeys } from '@/core/types/common';
import { CleanupManager } from '@/core/utils/cleanupManager';
import type { LocalPluginRecordMap } from '@/features/plugins/local/localPluginStore';
import { createOfficialAdmission } from '@/features/plugins/runtime/officialAdmission';
import { OFFICIAL_PLUGIN_IDS } from '@/features/plugins/sites/featureOwners';

import { createGeminiInputStartup } from '../inputStartup';
import { registerBuiltinNativeHandlers } from '../pluginNativeRegistration';
import {
  AISTUDIO_URL,
  GEMINI_URL,
  createOwnedFeatureHost,
  enable,
  flush,
  kindOf,
  legacy,
  liveLegacy,
} from './helpers/pluginOwnedFeaturesHelpers';

const formula = vi.hoisted(() => ({ starts: 0, live: 0 }));

vi.mock('@/features/formulaCopy', () => ({
  activateFormulaCopy: (scope: { effect: (run: () => () => void, label: string) => void }) => {
    scope.effect(() => {
      formula.starts += 1;
      formula.live += 1;
      return () => {
        formula.live -= 1;
      };
    }, 'formula-copy');
  },
}));

const FORMULA_KEY = StorageKeys.FORMULA_COPY_ENABLED;
const MASTER_KEY = StorageKeys.GV_AISTUDIO_ENABLED;
const LOCAL_FORMULA = 'local.me.gemini-formula';

/** A local formula plugin as the popup stored it, before the gate re-reads it. */
const storedLocalFormula: LocalPluginRecordMap = {
  [LOCAL_FORMULA]: {
    manifest: {
      id: LOCAL_FORMULA,
      name: 'My formula copy',
      version: '1.0.0',
      description: 'Click a formula to copy its LaTeX',
      author: 'me',
      category: 'productivity',
      license: 'MIT',
      engine: '>=1.3.0',
      tier: 'declarative',
      matches: ['https://gemini.google.com/*'],
      contributes: { domOps: [{ op: 'native', handler: 'formulaCopy', params: {} }] },
    },
    importedAt: 1,
    updatedAt: 1,
  },
};

beforeAll(() => {
  registerBuiltinNativeHandlers();
});

beforeEach(() => {
  formula.starts = 0;
  formula.live = 0;
  enable(LOCAL_FORMULA);
});

afterEach(() => {
  (chrome.storage.local.get as unknown as Mock).mockReset();
  (chrome.storage.sync.get as unknown as Mock).mockReset();
  (chrome.storage.onChanged.addListener as unknown as Mock).mockClear();
});

describe('Gemini formula copy owned by its official plugin', () => {
  it('keeps the official plugin off when the legacy switch is off, and runs the user’s local one', async () => {
    const admission = createOfficialAdmission();
    admission.admit('gemini', 'formulaCopy');
    const pluginHost = createOwnedFeatureHost(
      GEMINI_URL,
      admission,
      legacy({ [FORMULA_KEY]: false }),
      storedLocalFormula,
    );
    await pluginHost.start();
    await flush();

    expect(formula.starts).toBe(1);
    expect(formula.live).toBe(1);
    expect(kindOf(pluginHost, LOCAL_FORMULA)).toBe('mounted');
    expect(kindOf(pluginHost, OFFICIAL_PLUGIN_IDS.geminiFormulaCopy)).toBe('ready');
    pluginHost.stop();
    expect(formula.live).toBe(0);
  });

  it('runs the official plugin once admitted when the legacy switch was never set, and keeps the local one waiting', async () => {
    const admission = createOfficialAdmission();
    admission.admit('gemini', 'formulaCopy');
    const pluginHost = createOwnedFeatureHost(
      GEMINI_URL,
      admission,
      legacy({}),
      storedLocalFormula,
    );
    await pluginHost.start();
    await flush();

    expect(formula.starts).toBe(1);
    expect(kindOf(pluginHost, OFFICIAL_PLUGIN_IDS.geminiFormulaCopy)).toBe('mounted');
    expect(kindOf(pluginHost, LOCAL_FORMULA)).toBe('blocked:conflict');
    pluginHost.stop();
    expect(formula.live).toBe(0);
  });
});

describe('AI Studio formula copy under the master switch', () => {
  function setMaster(value: boolean): void {
    (chrome.storage.sync.get as unknown as Mock).mockImplementation(
      async (defaults: Record<string, unknown>) => ({ ...defaults, [MASTER_KEY]: value }),
    );
  }

  function fireMaster(value: boolean): void {
    const listeners = (chrome.storage.onChanged.addListener as unknown as Mock).mock.calls;
    for (const [listener] of listeners) listener({ [MASTER_KEY]: { newValue: value } }, 'sync');
  }

  it('unmounts and remounts the official plugin as the switch goes off, on and off, writing nothing', async () => {
    enable();
    setMaster(false);
    const admission = createOfficialAdmission();
    admission.admit('aistudio', 'formulaCopy');
    admission.close();
    expect(admission.stateOf(OFFICIAL_PLUGIN_IDS.aistudioFormulaCopy)).toBe('admitted');

    const pluginHost = createOwnedFeatureHost(AISTUDIO_URL, admission, legacy({}));
    await pluginHost.start();
    await flush();
    expect(formula.live).toBe(0);

    fireMaster(true);
    await flush();
    expect(formula.live).toBe(1);
    expect(kindOf(pluginHost, OFFICIAL_PLUGIN_IDS.aistudioFormulaCopy)).toBe('mounted');

    fireMaster(false);
    await flush();
    expect(formula.live).toBe(0);

    fireMaster(true);
    await flush();
    expect(formula.starts).toBe(2);
    expect(formula.live).toBe(1);

    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
    pluginHost.stop();
    expect(formula.live).toBe(0);
  });
});

describe('Gemini prompt history and input collapse owned by their official plugins', () => {
  const HISTORY_KEY = StorageKeys.PROMPT_HISTORY_ENABLED;
  const COLLAPSE_KEY = StorageKeys.INPUT_COLLAPSE_ENABLED;
  const WHEN_NOT_EMPTY_KEY = StorageKeys.INPUT_COLLAPSE_WHEN_NOT_EMPTY;
  const COLLAPSE_STYLE_ID = 'gemini-voyager-input-collapse';
  const historyTrigger = () => document.querySelector('.gv-ph-trigger') !== null;
  const collapseStyle = () => document.getElementById(COLLAPSE_STYLE_ID) !== null;

  beforeEach(() => {
    enable();
    document.body.replaceChildren();
    document.head.replaceChildren();
    (chrome.storage.sync.get as unknown as Mock).mockImplementation(
      (_keys: unknown, callback?: (result: Record<string, unknown>) => void) => {
        callback?.({});
        return Promise.resolve({});
      },
    );
  });

  afterEach(() => {
    (chrome.storage.local.remove as unknown as Mock).mockClear();
  });

  it('admits the history plugin and starts no native history', async () => {
    const admission = createOfficialAdmission();
    const cleanupManager = new CleanupManager();
    await createGeminiInputStartup(admission, cleanupManager).startPromptHistory();
    admission.close();

    expect(admission.stateOf(OFFICIAL_PLUGIN_IDS.geminiPromptHistory)).toBe('admitted');
    await flush();
    expect(historyTrigger()).toBe(false);
    expect(chrome.storage.onChanged.addListener).not.toHaveBeenCalled();

    const live = liveLegacy({ [HISTORY_KEY]: false });
    const pluginHost = createOwnedFeatureHost(GEMINI_URL, admission, live.legacySettings);
    await pluginHost.start();
    await flush();
    expect(kindOf(pluginHost, OFFICIAL_PLUGIN_IDS.geminiPromptHistory)).toBe('ready');
    expect(historyTrigger()).toBe(false);

    live.fire({ [HISTORY_KEY]: true });
    await flush();
    expect(kindOf(pluginHost, OFFICIAL_PLUGIN_IDS.geminiPromptHistory)).toBe('mounted');
    expect(historyTrigger()).toBe(true);

    live.fire({ [HISTORY_KEY]: false });
    await flush();
    expect(kindOf(pluginHost, OFFICIAL_PLUGIN_IDS.geminiPromptHistory)).toBe('ready');
    expect(historyTrigger()).toBe(false);
    expect(chrome.storage.local.remove).not.toHaveBeenCalled();
    pluginHost.stop();
    cleanupManager.executeCleanups();
  });

  it('admits the collapse plugin and starts no native collapse', async () => {
    const admission = createOfficialAdmission();
    const cleanupManager = new CleanupManager();
    const startup = createGeminiInputStartup(admission, cleanupManager);
    await startup.startInputCollapse();
    admission.close();

    expect(admission.stateOf(OFFICIAL_PLUGIN_IDS.geminiInputCollapse)).toBe('admitted');
    expect(collapseStyle()).toBe(false);
    startup.handleStorageChange({ [COLLAPSE_KEY]: { newValue: true } }, 'sync');
    await flush();
    expect(collapseStyle()).toBe(false);

    const live = liveLegacy({ [COLLAPSE_KEY]: false });
    const pluginHost = createOwnedFeatureHost(GEMINI_URL, admission, live.legacySettings);
    await pluginHost.start();
    await flush();
    expect(kindOf(pluginHost, OFFICIAL_PLUGIN_IDS.geminiInputCollapse)).toBe('ready');

    live.fire({ [COLLAPSE_KEY]: true });
    await flush();
    expect(kindOf(pluginHost, OFFICIAL_PLUGIN_IDS.geminiInputCollapse)).toBe('mounted');
    expect(collapseStyle()).toBe(true);
    const style = document.getElementById(COLLAPSE_STYLE_ID);

    live.fire({ [WHEN_NOT_EMPTY_KEY]: true });
    await flush();
    expect(document.getElementById(COLLAPSE_STYLE_ID)).toBe(style);

    live.fire({ [COLLAPSE_KEY]: false });
    await flush();
    expect(kindOf(pluginHost, OFFICIAL_PLUGIN_IDS.geminiInputCollapse)).toBe('ready');
    expect(collapseStyle()).toBe(false);
    pluginHost.stop();
    cleanupManager.executeCleanups();
  });
});
