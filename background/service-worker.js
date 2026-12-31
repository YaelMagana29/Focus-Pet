'use strict';

importScripts(
  '../shared/constants.js',
  '../shared/url-rules.js',
  '../shared/storage.js'
);

const C = globalThis.FocusPetConstants;
const U = globalThis.FocusPetUrlRules;
const S = globalThis.FocusPetStorage;

// Only ephemeral in-flight handles live here; ALL durable state lives in chrome.storage.
let creatingOffscreenPromise = null;
let expelIntervalId = null;
let expelTimeoutId = null;
let activeExpelToken = null;
let expellingToken = null;
let undoClearTimeoutId = null;

// ==================== LIFECYCLE ====================

chrome.runtime.onInstalled.addListener(async () => {
  const snap = await S.ensureDefaults();
  await ensureKeepCheckAlarm();
  await syncAudioAudibleState();
  await refreshBadge();
  if (snap.settings.enabled !== false) {
    await injectIntoExistingTabs();
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await S.ensureDefaults();
  await ensureKeepCheckAlarm();
  await reconcileTimerState();
  await syncAudioAudibleState();
  await refreshBadge();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === C.ALARMS.PHASE_END || alarm.name === C.ALARMS.KEEP_CHECK) {
    await reconcileTimerState();
    await reconcilePendingExpel();
    await cleanExpiredUndo();
  } else if (alarm.name === C.ALARMS.EXPEL_SAFETY) {
    await reconcilePendingExpel();
  } else if (alarm.name === C.ALARMS.TEMP_PASS_END) {
    await broadcastSnapshot();
    await evaluateActiveTab();
  }
});

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  if (expellingToken) return;
  let activatedTab = null;
  if (activeInfo && typeof activeInfo.tabId === 'number') {
    try {
      activatedTab = await chrome.tabs.get(activeInfo.tabId);
    } catch {
      activatedTab = null;
    }
  }
  await evaluateActiveTab(activatedTab);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.audible !== undefined) {
    await syncAudioAudibleState();
  }
  if (expellingToken) return;
  if (changeInfo.url || changeInfo.status === 'complete') {
    if (tab && tab.active) {
      await evaluateActiveTab(tab);
    }
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const snap = await S.getSnapshot();
  if (snap.pendingExpel && snap.pendingExpel.tabId === tabId) {
    await cancelPendingExpel(false);
  }
  await syncAudioAudibleState();
});

chrome.notifications.onButtonClicked.addListener(async (notifId, buttonIndex) => {
  if (notifId.startsWith('fp-expel-')) {
    if (buttonIndex === 0) {
      await toggleSessionPause(true);
    } else if (buttonIndex === 1) {
      const snap = await S.getSnapshot();
      if (snap.pendingExpel) {
        await allowTabById(snap.pendingExpel.tabId);
      }
    }
    chrome.notifications.clear(notifId);
  } else if (notifId.startsWith('fp-undo-')) {
    if (buttonIndex === 0) {
      await undoLastClosed();
    }
    chrome.notifications.clear(notifId);
  }
});

// ==================== MESSAGES ====================

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return;
  // Ignore messages targeted at offscreen document
  if (
    message.type === C.MSG.OFFSCREEN_APPLY_AUDIO ||
    message.type === C.MSG.OFFSCREEN_PLAY_SFX ||
    message.type === C.MSG.OFFSCREEN_PING
  ) {
    return;
  }

  (async () => {
    try {
      const res = await handleMessage(message, sender);
      sendResponse(res !== undefined ? res : { ok: true });
    } catch (err) {
      console.error('[FocusPet SW] Error:', err);
      sendResponse({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  })();

  return true;
});

async function handleMessage(msg, sender) {
  switch (msg.type) {
    case C.MSG.GET_SNAPSHOT:
    case C.MSG.CONTENT_READY: {
      await reconcileTimerState();
      await cleanExpiredUndo();
      const snap = await S.getSnapshot();
      const stateMeta = await getMetaFlags();
      return { ok: true, snapshot: snap, meta: stateMeta };
    }

    case C.MSG.TIMER_START:
      return await startTimer();

    case C.MSG.TIMER_PAUSE:
      return await pauseTimer();

    case C.MSG.TIMER_RESUME:
      return await resumeTimer();

    case C.MSG.TIMER_SKIP:
      return await skipPhase();

    case C.MSG.TIMER_RESET:
      return await resetTimer();

    case C.MSG.TIMER_SELECT_BLOCK:
      return await selectBlock(msg.blockId);

    case C.MSG.BLOCKS_SAVE:
      return await saveBlock(msg.block);

    case C.MSG.BLOCKS_DELETE:
      return await deleteBlock(msg.blockId);

    case C.MSG.SESSION_TOGGLE_PAUSE:
      return await toggleSessionPause(msg.paused);

    case C.MSG.SESSION_TEMP_PASS:
      return await grantTempPass(msg.durationMs || C.TEMP_PASS_MS);

    case C.MSG.SETTINGS_UPDATE:
      return await updateSettings(msg.patch || {});

    case C.MSG.SET_ENABLED:
      return await setEnabled(Boolean(msg.enabled));

    case C.MSG.AUDIO_UPDATE:
      return await updateAudio(msg.patch || {});

    case C.MSG.AUDIO_PLAY_SFX:
      await playSfx(msg.sfx);
      return { ok: true };

    case C.MSG.TAB_RULES_SET:
      return await setTabRules(msg.tabIds || [], msg.allowSameDomain);

    case C.MSG.TAB_RULES_ADD_CURRENT:
      return await addCurrentTabRule();

    case C.MSG.TAB_RULES_CLEAR:
      return await clearTabRules();

    case C.MSG.EXPEL_CANCEL:
      await cancelPendingExpel(true);
      return { ok: true };

    case C.MSG.EXPEL_FORCE_PAUSE:
      await toggleSessionPause(true);
      return { ok: true };

    case C.MSG.EXPEL_ALLOW_TAB: {
      const targetTabId = msg.tabId || (sender && sender.tab && sender.tab.id);
      if (typeof targetTabId === 'number') {
        await allowTabById(targetTabId);
      }
      return { ok: true };
    }

    case C.MSG.EXPEL_EXECUTE: {
      // Authoritative real tabId from Chrome (sender.tab.id) takes precedence
      const senderTabId = sender && sender.tab && typeof sender.tab.id === 'number'
        ? sender.tab.id
        : null;
      const requestedTabId = senderTabId !== null
        ? senderTabId
        : (typeof msg.tabId === 'number' ? msg.tabId : null);

      const snap = await S.getSnapshot();
      const pending = snap.pendingExpel;
      if (!pending) {
        console.warn('[FocusPet SW] EXPEL_EXECUTE recibido sin pendingExpel activo.');
        return { ok: false, error: 'Sin expulsión pendiente' };
      }

      if (msg.token && pending.token && msg.token !== pending.token) {
        console.warn('[FocusPet SW] EXPEL_EXECUTE con token obsoleto:', msg.token, 'esperado:', pending.token);
        return { ok: false, error: 'Token obsoleto' };
      }

      // Allow small clock/RAF rounding tolerance (300ms) so 0.0s trigger is never dropped
      const msLeft = pending.expelAt - Date.now();
      if (msLeft > 300) {
        console.warn(`[FocusPet SW] EXPEL_EXECUTE llegó pronto (${msLeft}ms restantes); esperando finalización.`);
        scheduleExpelTimers(pending);
        return { ok: false, error: 'Conteo aún activo', msLeft };
      }

      const targetId = requestedTabId !== null ? requestedTabId : pending.tabId;
      console.info(`[FocusPet SW] Ejecutando EXPEL_EXECUTE para tabId=${targetId} (sender=${senderTabId})`);
      return await executeExpel(pending, targetId);
    }

    case C.MSG.UNDO_CLOSE:
      return await undoLastClosed();

    case C.MSG.UNDO_DISMISS:
      await S.setLocal(C.STORAGE_KEYS.LAST_CLOSED, null);
      await broadcastSnapshot();
      return { ok: true };

    case C.MSG.USER_TYPING: {
      const snap = await S.getSnapshot();
      if (snap.timer.status === 'running' && snap.timer.phase === 'focus' && !snap.timer.sessionPaused) {
        const now = Date.now();
        await S.setLocal(C.STORAGE_KEYS.TIMER, {
          ...snap.timer,
          typingActiveUntil: now + C.TYPING_PULSE_MS
        });
        await playSfx('typing');
        if (sender && sender.tab && sender.tab.id) {
          sendToTabSafe(sender.tab.id, { type: 'FP_TYPING_PULSE', until: now + C.TYPING_PULSE_MS });
        }
      }
      return { ok: true };
    }

    case C.MSG.PET_PREVIEW_STATE: {
      await broadcastToTabs({ type: C.MSG.PET_PREVIEW_STATE, state: msg.state });
      return { ok: true };
    }

    default:
      return { ok: false, error: `Unknown message: ${msg.type}` };
  }
}

// ==================== HELPERS ====================

async function ensureKeepCheckAlarm() {
  const existing = await chrome.alarms.get(C.ALARMS.KEEP_CHECK);
  if (!existing) {
    chrome.alarms.create(C.ALARMS.KEEP_CHECK, { periodInMinutes: 0.5 });
  }
}

async function getMetaFlags() {
  const snap = await S.getSnapshot();
  const now = Date.now();
  const tempPassActive = Boolean(snap.timer.tempPassUntil && snap.timer.tempPassUntil > now);
  return {
    now,
    tempPassActive,
    strictActive:
      snap.timer.status === 'running' &&
      snap.timer.phase === 'focus' &&
      !snap.timer.sessionPaused &&
      !tempPassActive &&
      Boolean(snap.tabRules && snap.tabRules.active)
  };
}

function getActiveBlock(blocks, blockId) {
  return blocks.find((b) => b.id === blockId) || blocks[0] || C.DEFAULT_BLOCKS[0];
}

function isStrictEnforcementActive(snap, nowMs) {
  const now = nowMs || Date.now();
  if (!snap || !snap.timer || !snap.tabRules || !snap.settings) return false;
  if (snap.settings.enabled === false) return false;
  if (!snap.tabRules.active) return false;
  if (snap.timer.status !== 'running' || snap.timer.phase !== 'focus') return false;
  if (snap.timer.sessionPaused) return false;
  if (snap.timer.tempPassUntil && snap.timer.tempPassUntil > now) return false;
  return true;
}

// ==================== TIMER ENGINE ====================

async function startTimer() {
  const snap = await S.getSnapshot();
  const block = getActiveBlock(snap.blocks, snap.timer.activeBlockId);
  const now = Date.now();

  let remainingMs = snap.timer.remainingMs;
  let phase = snap.timer.phase;
  let currentCycle = snap.timer.currentCycle;
  let totalCycles = block.cycles;
  let phaseDurationMs = (phase === 'break' ? block.breakMinutes : block.focusMinutes) * 60 * 1000;

  if (snap.timer.status === 'idle' || snap.timer.status === 'completed' || remainingMs <= 0) {
    phase = 'focus';
    currentCycle = 1;
    totalCycles = block.cycles;
    phaseDurationMs = block.focusMinutes * 60 * 1000;
    remainingMs = phaseDurationMs;
  }

  const nextTimer = {
    ...snap.timer,
    status: 'running',
    phase,
    activeBlockId: block.id,
    currentCycle,
    totalCycles,
    phaseDurationMs,
    remainingMs,
    phaseEndsAt: now + remainingMs,
    sessionPaused: false,
    celebrateUntil: null,
    updatedAt: now
  };

  await S.setLocal(C.STORAGE_KEYS.TIMER, nextTimer);
  await schedulePhaseAlarm(nextTimer.phaseEndsAt);
  await playSfx(phase === 'break' ? 'coffee' : 'bell');
  await syncAudioState();
  await broadcastSnapshot();
  await refreshBadge();
  await evaluateActiveTab();
  return { ok: true, timer: nextTimer };
}

async function pauseTimer() {
  const snap = await S.getSnapshot();
  if (snap.timer.status !== 'running') return { ok: true, timer: snap.timer };
  const now = Date.now();
  const remainingMs = Math.max(0, (snap.timer.phaseEndsAt || now) - now);
  const nextTimer = {
    ...snap.timer,
    status: 'paused',
    remainingMs,
    phaseEndsAt: null,
    updatedAt: now
  };
  await chrome.alarms.clear(C.ALARMS.PHASE_END);
  await S.setLocal(C.STORAGE_KEYS.TIMER, nextTimer);
  await cancelPendingExpel(false);
  await broadcastSnapshot();
  await refreshBadge();
  return { ok: true, timer: nextTimer };
}

async function resumeTimer() {
  const snap = await S.getSnapshot();
  if (snap.timer.status !== 'paused') return await startTimer();
  const now = Date.now();
  const remainingMs = Math.max(1000, snap.timer.remainingMs);
  const nextTimer = {
    ...snap.timer,
    status: 'running',
    phaseEndsAt: now + remainingMs,
    sessionPaused: false,
    updatedAt: now
  };
  await S.setLocal(C.STORAGE_KEYS.TIMER, nextTimer);
  await schedulePhaseAlarm(nextTimer.phaseEndsAt);
  await broadcastSnapshot();
  await refreshBadge();
  await evaluateActiveTab();
  return { ok: true, timer: nextTimer };
}

async function skipPhase() {
  const snap = await S.getSnapshot();
  await advancePhase(snap, true);
  return { ok: true };
}

async function resetTimer() {
  const snap = await S.getSnapshot();
  const block = getActiveBlock(snap.blocks, snap.timer.activeBlockId);
  const phaseDurationMs = block.focusMinutes * 60 * 1000;
  const nextTimer = {
    ...C.DEFAULT_TIMER,
    activeBlockId: block.id,
    totalCycles: block.cycles,
    phaseDurationMs,
    remainingMs: phaseDurationMs,
    updatedAt: Date.now()
  };
  await chrome.alarms.clear(C.ALARMS.PHASE_END);
  await chrome.alarms.clear(C.ALARMS.TEMP_PASS_END);
  await S.setLocal(C.STORAGE_KEYS.TIMER, nextTimer);
  await cancelPendingExpel(false);
  await broadcastSnapshot();
  await refreshBadge();
  return { ok: true, timer: nextTimer };
}

async function selectBlock(blockId) {
  const snap = await S.getSnapshot();
  const block = getActiveBlock(snap.blocks, blockId);
  const phaseDurationMs = block.focusMinutes * 60 * 1000;
  const nextTimer = {
    ...snap.timer,
    status: 'idle',
    phase: 'focus',
    activeBlockId: block.id,
    currentCycle: 1,
    totalCycles: block.cycles,
    phaseDurationMs,
    remainingMs: phaseDurationMs,
    phaseEndsAt: null,
    celebrateUntil: null,
    updatedAt: Date.now()
  };
  await chrome.alarms.clear(C.ALARMS.PHASE_END);
  await S.setLocal(C.STORAGE_KEYS.TIMER, nextTimer);
  await cancelPendingExpel(false);
  await broadcastSnapshot();
  await refreshBadge();
  return { ok: true, timer: nextTimer };
}

async function saveBlock(rawBlock) {
  if (!rawBlock) return { ok: false, error: 'Bloque inválido' };
  const snap = await S.getSnapshot();
  const focusMinutes = Math.max(1, Math.min(180, Math.round(Number(rawBlock.focusMinutes) || 25)));
  const breakMinutes = Math.max(1, Math.min(60, Math.round(Number(rawBlock.breakMinutes) || 5)));
  const cycles = Math.max(1, Math.min(12, Math.round(Number(rawBlock.cycles) || 4)));
  const name = String(rawBlock.name || `Bloque ${focusMinutes}/${breakMinutes}`).trim().slice(0, 32);

  let blocks = snap.blocks.slice();
  const id = rawBlock.id || `custom-${Date.now()}`;
  const idx = blocks.findIndex((b) => b.id === id);
  const cleanBlock = {
    id,
    name: name || `Bloque ${focusMinutes}/${breakMinutes}`,
    focusMinutes,
    breakMinutes,
    cycles,
    isPreset: idx >= 0 ? Boolean(blocks[idx].isPreset) : false
  };

  if (idx >= 0) {
    blocks[idx] = cleanBlock;
  } else {
    blocks.push(cleanBlock);
  }

  await S.setLocal(C.STORAGE_KEYS.BLOCKS, blocks);

  // Update active timer preview if idle and editing the selected block
  if (snap.timer.activeBlockId === id && snap.timer.status === 'idle') {
    const ms = focusMinutes * 60 * 1000;
    await S.setLocal(C.STORAGE_KEYS.TIMER, {
      ...snap.timer,
      totalCycles: cycles,
      phaseDurationMs: ms,
      remainingMs: ms,
      updatedAt: Date.now()
    });
  }

  await broadcastSnapshot();
  return { ok: true, blocks, saved: cleanBlock };
}

async function deleteBlock(blockId) {
  const snap = await S.getSnapshot();
  const filtered = snap.blocks.filter((b) => b.id !== blockId);
  if (filtered.length === 0) {
    return { ok: false, error: 'Debe quedar al menos un bloque.' };
  }
  await S.setLocal(C.STORAGE_KEYS.BLOCKS, filtered);

  if (snap.timer.activeBlockId === blockId) {
    const next = filtered[0];
    const ms = next.focusMinutes * 60 * 1000;
    await chrome.alarms.clear(C.ALARMS.PHASE_END);
    await S.setLocal(C.STORAGE_KEYS.TIMER, {
      ...C.DEFAULT_TIMER,
      activeBlockId: next.id,
      totalCycles: next.cycles,
      phaseDurationMs: ms,
      remainingMs: ms,
      updatedAt: Date.now()
    });
  }

  await broadcastSnapshot();
  return { ok: true, blocks: filtered };
}

async function schedulePhaseAlarm(phaseEndsAt) {
  await chrome.alarms.clear(C.ALARMS.PHASE_END);
  if (phaseEndsAt && phaseEndsAt > Date.now()) {
    chrome.alarms.create(C.ALARMS.PHASE_END, { when: phaseEndsAt });
  }
}

async function reconcileTimerState() {
  const snap = await S.getSnapshot();
  if (snap.timer.status === 'running' && snap.timer.phaseEndsAt) {
    if (Date.now() >= snap.timer.phaseEndsAt) {
      await advancePhase(snap, false);
    }
  }
  if (snap.timer.tempPassUntil && snap.timer.tempPassUntil <= Date.now()) {
    await S.setLocal(C.STORAGE_KEYS.TIMER, {
      ...snap.timer,
      tempPassUntil: null
    });
    await broadcastSnapshot();
    await evaluateActiveTab();
  }
}

async function advancePhase(snap, skipped) {
  const block = getActiveBlock(snap.blocks, snap.timer.activeBlockId);
  const now = Date.now();
  const wasFocus = snap.timer.phase === 'focus';

  if (wasFocus) {
    // Move to break phase
    const breakMs = block.breakMinutes * 60 * 1000;
    const nextTimer = {
      ...snap.timer,
      status: snap.timer.status === 'paused' ? 'paused' : 'running',
      phase: 'break',
      phaseDurationMs: breakMs,
      remainingMs: breakMs,
      phaseEndsAt: snap.timer.status === 'paused' ? null : now + breakMs,
      celebrateUntil: now + (skipped ? 0 : 2800),
      updatedAt: now
    };
    await cancelPendingExpel(false);
    await S.setLocal(C.STORAGE_KEYS.TIMER, nextTimer);
    if (nextTimer.phaseEndsAt) await schedulePhaseAlarm(nextTimer.phaseEndsAt);
    await playSfx(skipped ? 'coffee' : 'bell');
    if (!skipped) {
      setTimeout(() => playSfx('coffee'), 450);
      showNotification('fp-phase', 'Descanso con café ☕', `Terminaste un bloque de enfoque. Tómate ${block.breakMinutes} min de descanso.`);
    }
  } else {
    // Was break -> next focus cycle OR completed
    if (snap.timer.currentCycle >= block.cycles) {
      const nextTimer = {
        ...snap.timer,
        status: 'completed',
        phase: 'focus',
        currentCycle: block.cycles,
        totalCycles: block.cycles,
        phaseDurationMs: block.focusMinutes * 60 * 1000,
        remainingMs: 0,
        phaseEndsAt: null,
        celebrateUntil: now + C.CELEBRATE_MS + 4000,
        updatedAt: now
      };
      await chrome.alarms.clear(C.ALARMS.PHASE_END);
      await cancelPendingExpel(false);
      await S.setLocal(C.STORAGE_KEYS.TIMER, nextTimer);
      await playSfx('celebrate');
      showNotification('fp-phase', '¡Sesión completada! 🎉', `Completaste los ${block.cycles} ciclos de "${block.name}".`);
    } else {
      const focusMs = block.focusMinutes * 60 * 1000;
      const nextTimer = {
        ...snap.timer,
        status: snap.timer.status === 'paused' ? 'paused' : 'running',
        phase: 'focus',
        currentCycle: snap.timer.currentCycle + 1,
        totalCycles: block.cycles,
        phaseDurationMs: focusMs,
        remainingMs: focusMs,
        phaseEndsAt: snap.timer.status === 'paused' ? null : now + focusMs,
        celebrateUntil: null,
        updatedAt: now
      };
      await S.setLocal(C.STORAGE_KEYS.TIMER, nextTimer);
      if (nextTimer.phaseEndsAt) await schedulePhaseAlarm(nextTimer.phaseEndsAt);
      await playSfx('bell');
      if (!skipped) {
        showNotification('fp-phase', '¡De vuelta al enfoque! 💻', `Ciclo ${nextTimer.currentCycle} de ${block.cycles} iniciado.`);
      }
      await evaluateActiveTab();
    }
  }

  await broadcastSnapshot();
  await refreshBadge();
}

// ==================== SESSION PAUSE & TEMP PASS ====================

async function toggleSessionPause(explicitValue) {
  const snap = await S.getSnapshot();
  const nextPaused = typeof explicitValue === 'boolean' ? explicitValue : !snap.timer.sessionPaused;
  const nextTimer = {
    ...snap.timer,
    sessionPaused: nextPaused,
    updatedAt: Date.now()
  };
  await S.setLocal(C.STORAGE_KEYS.TIMER, nextTimer);
  if (nextPaused) {
    await cancelPendingExpel(false);
  } else {
    await evaluateActiveTab();
  }
  await broadcastSnapshot();
  await refreshBadge();
  return { ok: true, sessionPaused: nextPaused };
}

async function grantTempPass(durationMs) {
  const snap = await S.getSnapshot();
  const until = Date.now() + Math.max(5000, Number(durationMs) || C.TEMP_PASS_MS);
  const nextTimer = {
    ...snap.timer,
    tempPassUntil: until,
    updatedAt: Date.now()
  };
  await S.setLocal(C.STORAGE_KEYS.TIMER, nextTimer);
  await cancelPendingExpel(false);
  await chrome.alarms.clear(C.ALARMS.TEMP_PASS_END);
  chrome.alarms.create(C.ALARMS.TEMP_PASS_END, { when: until + 200 });
  await broadcastSnapshot();
  await refreshBadge();
  return { ok: true, tempPassUntil: until };
}

// ==================== TAB RULES & EXPEL ENGINE ====================

async function setTabRules(tabIds, allowSameDomain) {
  const allTabs = await chrome.tabs.query({});
  const selectedTabs = allTabs.filter((t) => tabIds.includes(t.id));
  const rules = U.buildRulesFromTabs(
    selectedTabs,
    allowSameDomain !== undefined ? Boolean(allowSameDomain) : true
  );
  await S.setLocal(C.STORAGE_KEYS.TAB_RULES, rules);
  await cancelPendingExpel(false);
  await broadcastSnapshot();
  await evaluateActiveTab();
  return { ok: true, tabRules: rules };
}

async function addCurrentTabRule() {
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!activeTab) return { ok: false, error: 'Sin pestaña activa' };
  const snap = await S.getSnapshot();
  const built = U.buildRulesFromTabs([activeTab], snap.tabRules.allowSameDomain);
  const nextRules = {
    active: true,
    allowSameDomain: snap.tabRules.allowSameDomain,
    allowedTabIds: Array.from(new Set([...(snap.tabRules.allowedTabIds || []), ...built.allowedTabIds])),
    allowedUrls: Array.from(new Set([...(snap.tabRules.allowedUrls || []), ...built.allowedUrls])),
    allowedHosts: Array.from(new Set([...(snap.tabRules.allowedHosts || []), ...built.allowedHosts])),
    allowedEntries: Array.from(
      new Map([...(snap.tabRules.allowedEntries || []), ...built.allowedEntries].map((e) => [e.url, e])).values()
    )
  };
  await S.setLocal(C.STORAGE_KEYS.TAB_RULES, nextRules);
  await cancelPendingExpel(false);
  await broadcastSnapshot();
  return { ok: true, tabRules: nextRules };
}

async function clearTabRules() {
  await S.setLocal(C.STORAGE_KEYS.TAB_RULES, { ...C.DEFAULT_TAB_RULES });
  await cancelPendingExpel(false);
  await broadcastSnapshot();
  return { ok: true };
}

async function allowTabById(tabId) {
  let tab = null;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    return;
  }
  const snap = await S.getSnapshot();
  const built = U.buildRulesFromTabs([tab], snap.tabRules.allowSameDomain);
  const nextRules = {
    active: true,
    allowSameDomain: snap.tabRules.allowSameDomain,
    allowedTabIds: Array.from(new Set([...(snap.tabRules.allowedTabIds || []), ...built.allowedTabIds])),
    allowedUrls: Array.from(new Set([...(snap.tabRules.allowedUrls || []), ...built.allowedUrls])),
    allowedHosts: Array.from(new Set([...(snap.tabRules.allowedHosts || []), ...built.allowedHosts])),
    allowedEntries: Array.from(
      new Map([...(snap.tabRules.allowedEntries || []), ...built.allowedEntries].map((e) => [e.url, e])).values()
    )
  };
  await S.setLocal(C.STORAGE_KEYS.TAB_RULES, nextRules);
  await cancelPendingExpel(false);
  await broadcastSnapshot();
}

async function evaluateActiveTab(explicitTab) {
  if (expellingToken) return;
  const snap = await S.getSnapshot();
  if (!isStrictEnforcementActive(snap)) {
    if (snap.pendingExpel) await cancelPendingExpel(false);
    return;
  }

  let activeTab = explicitTab || null;
  if (!activeTab) {
    try {
      const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      activeTab = tabs[0] || null;
    } catch (err) {
      console.error('[FocusPet SW] Error consultando pestaña activa:', err);
      return;
    }
  }
  if (!activeTab) return;

  const allowed = U.isTabAllowed(activeTab, snap.tabRules);
  if (allowed) {
    if (snap.pendingExpel) await cancelPendingExpel(false);
    return;
  }

  // Already counting down for this exact tab? Ensure timers/alarms are active and execute if expired.
  if (snap.pendingExpel && snap.pendingExpel.tabId === activeTab.id) {
    if (Date.now() >= snap.pendingExpel.expelAt) {
      await executeExpel(snap.pendingExpel, activeTab.id);
    } else {
      scheduleExpelTimers(snap.pendingExpel);
    }
    return;
  }

  await startPendingExpel(activeTab, snap);
}

function clearExpelTimers() {
  if (expelIntervalId) {
    clearInterval(expelIntervalId);
    expelIntervalId = null;
  }
  if (expelTimeoutId) {
    clearTimeout(expelTimeoutId);
    expelTimeoutId = null;
  }
  try {
    chrome.alarms.clear(C.ALARMS.EXPEL_SAFETY);
  } catch {
    // Ignore
  }
}

function scheduleExpelTimers(expel) {
  if (!expel || !expel.token) return;
  clearExpelTimers();

  const remainingMs = Math.max(0, expel.expelAt - Date.now());
  let lastSec = Math.max(1, Math.ceil(remainingMs / 1000));
  setExpelBadge(lastSec);

  // 1) MV3 Alarm backup (survives service worker sleep/termination)
  try {
    chrome.alarms.create(C.ALARMS.EXPEL_SAFETY, {
      when: Math.max(Date.now() + 250, expel.expelAt + 80)
    });
  } catch (err) {
    console.error('[FocusPet SW] Error creando alarma EXPEL_SAFETY:', err);
  }

  // 2) Exact background timeout (does not depend on content script or rAF)
  expelTimeoutId = setTimeout(async () => {
    expelTimeoutId = null;
    const latest = await S.getSnapshot();
    const cur = latest.pendingExpel;
    if (!cur || cur.token !== expel.token) return;
    console.info(`[FocusPet SW] Timeout de expulsión cumplido para tabId=${cur.tabId}`);
    await executeExpel(cur, cur.tabId);
  }, remainingMs + 40);

  // 3) Visual badge countdown loop
  expelIntervalId = setInterval(async () => {
    const latest = await S.getSnapshot();
    const cur = latest.pendingExpel;
    if (!cur || cur.token !== expel.token) {
      clearExpelTimers();
      return;
    }

    if (!isStrictEnforcementActive(latest)) {
      await cancelPendingExpel(false);
      return;
    }

    const leftMs = cur.expelAt - Date.now();
    if (leftMs <= 0) {
      await executeExpel(cur, cur.tabId);
      return;
    }

    const sec = Math.ceil(leftMs / 1000);
    if (sec !== lastSec) {
      lastSec = sec;
      await setExpelBadge(sec);
      if (sec <= 3) await playSfx('tick_warn');
    }
  }, 250);
}

function removeTabSafely(tabId) {
  return new Promise((resolve) => {
    if (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId < 0) {
      const msg = `tabId inválido para chrome.tabs.remove: ${String(tabId)}`;
      console.error(`[FocusPet SW] ${msg}`);
      resolve({ ok: false, error: msg });
      return;
    }

    try {
      chrome.tabs.remove(tabId, () => {
        const lastErr = chrome.runtime.lastError;
        if (lastErr) {
          console.error(`[FocusPet SW] chrome.tabs.remove(${tabId}) falló:`, lastErr.message, lastErr);
          resolve({ ok: false, error: lastErr.message });
          return;
        }
        resolve({ ok: true });
      });
    } catch (err) {
      console.error(`[FocusPet SW] Excepción ejecutando chrome.tabs.remove(${tabId}):`, err);
      resolve({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  });
}

function activateTabSafely(tabId) {
  return new Promise((resolve) => {
    try {
      chrome.tabs.update(tabId, { active: true }, () => {
        const lastErr = chrome.runtime.lastError;
        if (lastErr) {
          console.error(`[FocusPet SW] chrome.tabs.update(${tabId}, active) falló:`, lastErr.message);
          resolve(false);
          return;
        }
        resolve(true);
      });
    } catch (err) {
      console.error(`[FocusPet SW] Excepción en chrome.tabs.update(${tabId}):`, err);
      resolve(false);
    }
  });
}

async function startPendingExpel(tab, snap) {
  const rawDuration = Number(snap.settings.expelDurationMs) || 5000;
  const durationMs = Math.max(4000, Math.min(6000, rawDuration));
  const now = Date.now();
  const url = tab.url || tab.pendingUrl || '';
  const restricted = !U.canInjectContentScript(url);

  const expel = {
    token: `${tab.id}-${now}`,
    tabId: tab.id,
    windowId: tab.windowId,
    url,
    title: tab.title || U.formatDomainLabel(url),
    host: U.formatDomainLabel(url),
    restricted,
    startedAt: now,
    expelAt: now + durationMs,
    durationMs
  };

  await S.setLocal(C.STORAGE_KEYS.PENDING_EXPEL, expel);
  activeExpelToken = expel.token;

  // Ensure content script is present ONLY if injectable and not already listening
  if (!restricted) {
    const alive = await pingTabOverlay(tab.id);
    if (!alive) {
      await tryInjectContentScript(tab.id);
    }
  }

  await playSfx('angry');
  await broadcastSnapshot();

  // Fallback notification for chrome://, Chrome Web Store, PDFs
  if (restricted) {
    const secs = Math.ceil(durationMs / 1000);
    showNotification(
      `fp-expel-${expel.token}`,
      '¡Pestaña fuera de tu sesión!',
      `Tu mascota expulsará "${expel.host}" en ${secs}s si no regresas.`,
      [
        { title: 'Pausar sesión' },
        { title: 'Permitir pestaña' }
      ]
    );
  }

  scheduleExpelTimers(expel);
}

async function reconcilePendingExpel() {
  if (expellingToken) return;
  const snap = await S.getSnapshot();
  if (!snap.pendingExpel) return;
  if (!isStrictEnforcementActive(snap)) {
    await cancelPendingExpel(false);
    return;
  }
  if (Date.now() >= snap.pendingExpel.expelAt) {
    await executeExpel(snap.pendingExpel, snap.pendingExpel.tabId);
  } else if (!expelTimeoutId) {
    scheduleExpelTimers(snap.pendingExpel);
  }
}

async function cancelPendingExpel(playCalm) {
  clearExpelTimers();
  activeExpelToken = null;
  await S.setLocal(C.STORAGE_KEYS.PENDING_EXPEL, null);
  await refreshBadge();
  await broadcastSnapshot();
  if (playCalm) {
    await playSfx('undo');
  }
}

async function executeExpel(expel, explicitTabId) {
  if (!expel || !expel.token) {
    return { ok: false, error: 'Expulsión inválida' };
  }
  if (expellingToken === expel.token) {
    return { ok: true, alreadyRunning: true };
  }

  expellingToken = expel.token;
  clearExpelTimers();
  activeExpelToken = null;

  try {
    const snap = await S.getSnapshot();
    if (!isStrictEnforcementActive(snap)) {
      await cancelPendingExpel(false);
      return { ok: false, error: 'Sesión no estricta' };
    }

    const targetTabId = typeof explicitTabId === 'number' ? explicitTabId : expel.tabId;
    let tab = null;
    try {
      tab = await chrome.tabs.get(targetTabId);
    } catch (err) {
      console.error(`[FocusPet SW] No se pudo obtener tabId=${targetTabId}:`, err);
      await S.setLocal(C.STORAGE_KEYS.PENDING_EXPEL, null);
      await refreshBadge();
      await broadcastSnapshot();
      return { ok: false, error: 'Pestaña no encontrada' };
    }

    // Re-verify still disallowed
    if (U.isTabAllowed(tab, snap.tabRules)) {
      await cancelPendingExpel(false);
      return { ok: false, error: 'Pestaña ahora permitida' };
    }

    let windowTabs = [];
    try {
      windowTabs = await chrome.tabs.query({ windowId: tab.windowId });
    } catch (err) {
      console.error('[FocusPet SW] Error consultando pestañas de la ventana:', err);
    }
    const allowedFallback = windowTabs.find((t) => t.id !== tab.id && U.isTabAllowed(t, snap.tabRules));

    // Avoid accidentally closing the entire Chrome window if it's the only tab
    if (windowTabs.length <= 1) {
      const firstAllowedUrl = (snap.tabRules.allowedUrls || [])[0];
      if (firstAllowedUrl && U.canInjectContentScript(firstAllowedUrl)) {
        try {
          await chrome.tabs.create({ windowId: tab.windowId, url: firstAllowedUrl, active: true });
        } catch (err) {
          console.error('[FocusPet SW] No se pudo abrir pestaña de respaldo:', err);
          await cancelPendingExpel(false);
          return { ok: false, error: 'No se pudo abrir pestaña permitida' };
        }
      } else {
        await S.setLocal(C.STORAGE_KEYS.PENDING_EXPEL, null);
        await refreshBadge();
        await broadcastSnapshot();
        showNotification(
          'fp-last-tab',
          'FocusPet: última pestaña',
          'No cerré esta pestaña porque es la única abierta. Regresa a una pestaña de estudio o pausa la sesión.'
        );
        return { ok: false, error: 'Última pestaña abierta' };
      }
    }

    // Save URL in chrome.storage.local BEFORE removing so Undo always works reliably
    const undoMs = Math.max(8000, Math.min(10000, Number(snap.settings.undoWindowMs) || 10000));
    const tabUrl = tab.url || tab.pendingUrl || expel.url || '';
    const lastClosed = {
      url: tabUrl,
      title: tab.title || expel.title || U.formatDomainLabel(tabUrl),
      host: U.formatDomainLabel(tabUrl),
      closedAt: Date.now(),
      expiresAt: Date.now() + undoMs
    };

    await S.setLocal(C.STORAGE_KEYS.LAST_CLOSED, lastClosed);
    await S.setLocal(C.STORAGE_KEYS.PENDING_EXPEL, null);

    // Remove the distracting tab FIRST (avoids onActivated race cancelling removal)
    const removeRes = await removeTabSafely(targetTabId);
    if (!removeRes.ok) {
      console.error(`[FocusPet SW] Falló el cierre de "${lastClosed.host}" (tabId=${targetTabId}): ${removeRes.error}`);
      await S.setLocal(C.STORAGE_KEYS.LAST_CLOSED, null);
      await refreshBadge();
      await broadcastSnapshot();
      return { ok: false, error: removeRes.error };
    }

    // Focus permitted fallback tab cleanly after closing
    if (allowedFallback) {
      await activateTabSafely(allowedFallback.id);
    }

    await playSfx('expel');
    await refreshBadge();
    await broadcastSnapshot();

    chrome.notifications.clear(`fp-expel-${expel.token}`);

    if (allowedFallback && !U.canInjectContentScript(allowedFallback.url || '')) {
      showNotification(
        `fp-undo-${lastClosed.closedAt}`,
        'Pestaña expulsada',
        `Se cerró "${lastClosed.host}". Puedes deshacer durante ${Math.round(undoMs / 1000)}s.`,
        [{ title: 'Deshacer' }]
      );
    }

    if (undoClearTimeoutId) clearTimeout(undoClearTimeoutId);
    undoClearTimeoutId = setTimeout(async () => {
      await cleanExpiredUndo();
    }, undoMs + 250);

    return { ok: true, closedTabId: targetTabId, url: tabUrl };
  } finally {
    expellingToken = null;
  }
}

async function cleanExpiredUndo() {
  const snap = await S.getSnapshot();
  if (snap.lastClosed && snap.lastClosed.expiresAt <= Date.now()) {
    await S.setLocal(C.STORAGE_KEYS.LAST_CLOSED, null);
    await broadcastSnapshot();
  }
}

async function undoLastClosed() {
  const snap = await S.getSnapshot();
  const lc = snap.lastClosed;
  if (!lc || !lc.url) return { ok: false, error: 'Nada para deshacer' };

  await S.setLocal(C.STORAGE_KEYS.LAST_CLOSED, null);
  await playSfx('undo');

  // Grant a short 30s grace pass so the reopened tab isn't instantly expelled again
  const graceUntil = Math.max(snap.timer.tempPassUntil || 0, Date.now() + 30000);
  await S.setLocal(C.STORAGE_KEYS.TIMER, {
    ...snap.timer,
    tempPassUntil: graceUntil,
    updatedAt: Date.now()
  });
  await chrome.alarms.clear(C.ALARMS.TEMP_PASS_END);
  chrome.alarms.create(C.ALARMS.TEMP_PASS_END, { when: graceUntil + 250 });

  await chrome.tabs.create({ url: lc.url, active: true });
  await broadcastSnapshot();
  return { ok: true, reopened: lc.url };
}

// ==================== SETTINGS & AUDIO ====================

async function setEnabled(enabled) {
  const snap = await S.getSnapshot();
  const nextSettings = {
    ...snap.settings,
    enabled: Boolean(enabled)
  };
  await S.setLocal(C.STORAGE_KEYS.SETTINGS, nextSettings);

  if (!enabled) {
    // Full shutdown: cancel pending expel, pause running timer cleanly, mute audio, unmount overlays
    await cancelPendingExpel(false);
    if (snap.timer.status === 'running') {
      const now = Date.now();
      const remainingMs = Math.max(0, (snap.timer.phaseEndsAt || now) - now);
      await chrome.alarms.clear(C.ALARMS.PHASE_END);
      await S.setLocal(C.STORAGE_KEYS.TIMER, {
        ...snap.timer,
        status: 'paused',
        remainingMs,
        phaseEndsAt: null,
        updatedAt: now
      });
    }
    await chrome.alarms.clear(C.ALARMS.TEMP_PASS_END);
    // Silence offscreen audio cleanly without erasing user's saved slider levels
    try {
      await chrome.runtime.sendMessage({
        type: C.MSG.OFFSCREEN_APPLY_AUDIO,
        audio: { ...snap.audio, globalMuted: true }
      });
    } catch {
      // No active offscreen document
    }
    await broadcastToTabs({ type: C.MSG.OVERLAY_TEARDOWN });
    await refreshBadge();
    await broadcastPopupSnapshot();
    return { ok: true, enabled: false };
  }

  // Power ON: restore audio, re-inject overlays into open http/https tabs, evaluate current tab
  await syncAudioState(snap.audio);
  await injectIntoExistingTabs();
  await refreshBadge();
  await broadcastSnapshot();
  await evaluateActiveTab();
  return { ok: true, enabled: true };
}

async function updateSettings(patch) {
  if (patch && typeof patch.enabled === 'boolean') {
    const rest = { ...patch };
    delete rest.enabled;
    if (Object.keys(rest).length > 0) {
      const cur = await S.getSnapshot();
      await S.setLocal(C.STORAGE_KEYS.SETTINGS, { ...cur.settings, ...rest });
    }
    return await setEnabled(patch.enabled);
  }
  const snap = await S.getSnapshot();
  const nextSettings = {
    ...snap.settings,
    ...patch
  };
  if (nextSettings.scale !== undefined) {
    nextSettings.scale = Math.max(0.5, Math.min(2.0, Number(nextSettings.scale) || 1));
  }
  if (nextSettings.expelDurationMs !== undefined) {
    nextSettings.expelDurationMs = Math.max(4000, Math.min(6000, Number(nextSettings.expelDurationMs) || 5000));
  }
  await S.setLocal(C.STORAGE_KEYS.SETTINGS, nextSettings);
  await broadcastSnapshot();
  return { ok: true, settings: nextSettings };
}

async function updateAudio(patch) {
  const snap = await S.getSnapshot();
  const nextAudio = {
    ...snap.audio,
    ...patch,
    ambient: {
      ...snap.audio.ambient,
      ...(patch.ambient || {})
    }
  };
  await S.setLocal(C.STORAGE_KEYS.AUDIO, nextAudio);
  await syncAudioState(nextAudio);
  await broadcastSnapshot();
  return { ok: true, audio: nextAudio };
}

async function syncAudioAudibleState() {
  const snap = await S.getSnapshot();
  if (snap.settings.enabled === false) return;
  let hasAudible = false;
  try {
    const audibleTabs = await chrome.tabs.query({ audible: true });
    hasAudible = audibleTabs.length > 0;
  } catch {
    hasAudible = false;
  }
  if (Boolean(snap.audio.ducked) !== hasAudible) {
    const nextAudio = { ...snap.audio, ducked: hasAudible };
    await S.setLocal(C.STORAGE_KEYS.AUDIO, nextAudio);
    await syncAudioState(nextAudio);
    await broadcastSnapshot();
  }
}

async function ensureOffscreenDocument() {
  if (!chrome.offscreen) return false;
  if (creatingOffscreenPromise) {
    await creatingOffscreenPromise;
    return true;
  }

  let hasDoc = false;
  try {
    if (chrome.runtime.getContexts) {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT']
      });
      hasDoc = contexts.length > 0;
    }
  } catch {
    hasDoc = false;
  }

  if (hasDoc) return true;

  creatingOffscreenPromise = chrome.offscreen
    .createDocument({
      url: 'offscreen/offscreen.html',
      reasons: ['AUDIO_PLAYBACK'],
      justification: 'Reproducción persistente de capas de audio ambiental y efectos reactivos de FocusPet.'
    })
    .catch((err) => {
      if (!String(err && err.message).includes('single offscreen')) {
        console.warn('[FocusPet SW] Offscreen error:', err);
      }
    })
    .finally(() => {
      creatingOffscreenPromise = null;
    });

  await creatingOffscreenPromise;
  return true;
}

async function syncAudioState(audioObj) {
  const snap = await S.getSnapshot();
  if (snap.settings.enabled === false) return;
  const audio = audioObj || snap.audio;
  const anyAmbient = Object.values(audio.ambient || {}).some((v) => Number(v) > 0.005);
  if (!anyAmbient) {
    // Still push zero volumes if offscreen doc exists
    try {
      await chrome.runtime.sendMessage({ type: C.MSG.OFFSCREEN_APPLY_AUDIO, audio });
    } catch {
      // No active offscreen doc needed
    }
    return;
  }

  const ready = await ensureOffscreenDocument();
  if (!ready) return;
  try {
    await chrome.runtime.sendMessage({ type: C.MSG.OFFSCREEN_APPLY_AUDIO, audio });
  } catch {
    // Retries on next interaction
  }
}

async function playSfx(sfxName) {
  if (!sfxName) return;
  const snap = await S.getSnapshot();
  if (snap.settings.enabled === false) return;
  if (snap.audio.globalMuted || !snap.audio.sfxEnabled) return;
  const ready = await ensureOffscreenDocument();
  if (!ready) return;
  try {
    await chrome.runtime.sendMessage({ type: C.MSG.OFFSCREEN_APPLY_AUDIO, audio: snap.audio });
    await chrome.runtime.sendMessage({ type: C.MSG.OFFSCREEN_PLAY_SFX, sfx: sfxName });
  } catch {
    // Ignore transient wakeup errors
  }
}

// ==================== BADGE & NOTIFICATIONS ====================

async function setExpelBadge(secondsLeft) {
  try {
    await chrome.action.setBadgeText({ text: String(Math.max(1, secondsLeft)) });
    await chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });
  } catch {
    // Ignore
  }
}

async function refreshBadge() {
  const snap = await S.getSnapshot();
  try {
    if (snap.settings.enabled === false) {
      await chrome.action.setBadgeText({ text: 'OFF' });
      await chrome.action.setBadgeBackgroundColor({ color: '#475569' });
      return;
    }
    if (snap.pendingExpel) {
      const left = Math.max(1, Math.ceil((snap.pendingExpel.expelAt - Date.now()) / 1000));
      await setExpelBadge(left);
      return;
    }
    if (snap.timer.sessionPaused) {
      await chrome.action.setBadgeText({ text: 'II' });
      await chrome.action.setBadgeBackgroundColor({ color: '#f59e0b' });
      return;
    }
    if (snap.timer.status === 'running') {
      await chrome.action.setBadgeText({ text: snap.timer.phase === 'break' ? '☕' : '●' });
      await chrome.action.setBadgeBackgroundColor({
        color: snap.timer.phase === 'break' ? '#2dd4bf' : '#6366f1'
      });
      return;
    }
    if (snap.timer.status === 'paused') {
      await chrome.action.setBadgeText({ text: 'II' });
      await chrome.action.setBadgeBackgroundColor({ color: '#64748b' });
      return;
    }
    await chrome.action.setBadgeText({ text: '' });
  } catch {
    // Ignore
  }
}

function showNotification(id, title, message, buttons) {
  try {
    const opts = {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
      title,
      message,
      priority: 2
    };
    if (buttons && buttons.length > 0) {
      opts.buttons = buttons;
    }
    chrome.notifications.create(id, opts);
  } catch (err) {
    console.warn('[FocusPet SW] Notification error:', err);
  }
}

// ==================== BROADCAST & INJECTION ====================

async function broadcastPopupSnapshot() {
  const snap = await S.getSnapshot();
  const meta = await getMetaFlags();
  const payload = { type: C.MSG.STATE_UPDATED, snapshot: snap, meta };
  try {
    chrome.runtime.sendMessage(payload).catch(() => {});
  } catch {
    // No popup open
  }
}

async function pingTabOverlay(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'FP_PING' });
    return true;
  } catch {
    return false;
  }
}

async function broadcastSnapshot() {
  const snap = await S.getSnapshot();
  const meta = await getMetaFlags();
  const payload = { type: C.MSG.STATE_UPDATED, snapshot: snap, meta };

  // Broadcast to extension pages (popup)
  try {
    chrome.runtime.sendMessage(payload).catch(() => {});
  } catch {
    // No popup open
  }

  await broadcastToTabs(payload);
}

async function broadcastToTabs(message) {
  if (message && message.type === C.MSG.STATE_UPDATED && message.snapshot && message.snapshot.settings && message.snapshot.settings.enabled === false) {
    return;
  }
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch {
    return;
  }
  for (const tab of tabs) {
    if (!tab.id || !U.canInjectContentScript(tab.url || '')) continue;
    sendToTabSafe(tab.id, message);
  }
}

async function sendToTabSafe(tabId, message) {
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // Tab doesn't have content script yet or navigated
  }
}

async function tryInjectContentScript(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: [
        'shared/constants.js',
        'shared/url-rules.js',
        'shared/pet-renderer.js',
        'content/overlay.js'
      ]
    });
  } catch {
    // Restricted page or tab closed
  }
}

async function injectIntoExistingTabs() {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch {
    return;
  }
  for (const tab of tabs) {
    if (!tab.id || !U.canInjectContentScript(tab.url || '')) continue;
    await tryInjectContentScript(tab.id);
  }
}
