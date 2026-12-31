(function (root) {
  'use strict';

  const C = root.FocusPetConstants;

  function mergeObjects(defaults, stored) {
    const out = { ...defaults };
    if (!stored || typeof stored !== 'object') return out;
    for (const key of Object.keys(stored)) {
      const defVal = defaults[key];
      const stVal = stored[key];
      if (
        defVal &&
        typeof defVal === 'object' &&
        !Array.isArray(defVal) &&
        stVal &&
        typeof stVal === 'object' &&
        !Array.isArray(stVal)
      ) {
        out[key] = { ...defVal, ...stVal };
      } else {
        out[key] = stVal;
      }
    }
    return out;
  }

  async function getLocal(key, fallback) {
    const data = await chrome.storage.local.get(key);
    const val = data[key];
    if (val === undefined) {
      if (Array.isArray(fallback)) return fallback.map((i) => ({ ...i }));
      if (fallback && typeof fallback === 'object') return mergeObjects(fallback, null);
      return fallback;
    }
    if (fallback && typeof fallback === 'object' && !Array.isArray(fallback)) {
      return mergeObjects(fallback, val);
    }
    return val;
  }

  async function setLocal(key, value) {
    await chrome.storage.local.set({ [key]: value });
  }

  async function getSnapshot() {
    const keys = [
      C.STORAGE_KEYS.SETTINGS,
      C.STORAGE_KEYS.TIMER,
      C.STORAGE_KEYS.BLOCKS,
      C.STORAGE_KEYS.TAB_RULES,
      C.STORAGE_KEYS.AUDIO,
      C.STORAGE_KEYS.PENDING_EXPEL,
      C.STORAGE_KEYS.LAST_CLOSED
    ];
    const data = await chrome.storage.local.get(keys);

    const blocks =
      Array.isArray(data[C.STORAGE_KEYS.BLOCKS]) && data[C.STORAGE_KEYS.BLOCKS].length > 0
        ? data[C.STORAGE_KEYS.BLOCKS]
        : C.DEFAULT_BLOCKS.map((b) => ({ ...b }));

    return {
      settings: mergeObjects(C.DEFAULT_SETTINGS, data[C.STORAGE_KEYS.SETTINGS]),
      timer: mergeObjects(C.DEFAULT_TIMER, data[C.STORAGE_KEYS.TIMER]),
      blocks,
      tabRules: mergeObjects(C.DEFAULT_TAB_RULES, data[C.STORAGE_KEYS.TAB_RULES]),
      audio: mergeObjects(C.DEFAULT_AUDIO, data[C.STORAGE_KEYS.AUDIO]),
      pendingExpel: data[C.STORAGE_KEYS.PENDING_EXPEL] || null,
      lastClosed: data[C.STORAGE_KEYS.LAST_CLOSED] || null
    };
  }

  async function ensureDefaults() {
    const snap = await getSnapshot();
    await chrome.storage.local.set({
      [C.STORAGE_KEYS.SETTINGS]: snap.settings,
      [C.STORAGE_KEYS.TIMER]: snap.timer,
      [C.STORAGE_KEYS.BLOCKS]: snap.blocks,
      [C.STORAGE_KEYS.TAB_RULES]: snap.tabRules,
      [C.STORAGE_KEYS.AUDIO]: snap.audio
    });
    return snap;
  }

  async function getSession(key, fallback = null) {
    if (!chrome.storage.session) return fallback;
    const data = await chrome.storage.session.get(key);
    return data[key] === undefined ? fallback : data[key];
  }

  async function setSession(key, value) {
    if (!chrome.storage.session) return;
    await chrome.storage.session.set({ [key]: value });
  }

  root.FocusPetStorage = {
    getLocal,
    setLocal,
    getSnapshot,
    ensureDefaults,
    getSession,
    setSession
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
