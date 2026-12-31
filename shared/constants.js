(function (root) {
  'use strict';

  const PETS = [
    { id: 'cat', name: 'Gato', role: 'Atigrado sereno', accent: '#a78bfa' },
    { id: 'owl', name: 'Búho', role: 'Sabio nocturno', accent: '#60a5fa' },
    { id: 'axolotl', name: 'Ajolote', role: 'Alegre y ágil', accent: '#f472b6' },
    { id: 'capybara', name: 'Capibara', role: 'Zen con yuzu', accent: '#fb923c' },
    { id: 'raccoon', name: 'Mapache', role: 'Enfoque astuto', accent: '#94a3b8' },
    { id: 'dog', name: 'Perro', role: 'Leal y entusiasta', accent: '#fbbf24' }
  ];

  const PET_STATES = [
    { id: 'idle', label: 'Espera' },
    { id: 'focus_typing', label: 'Enfoque' },
    { id: 'coffee_break', label: 'Café' },
    { id: 'angry_expel', label: 'Expulsar' },
    { id: 'celebrate', label: 'Celebrar' },
    { id: 'sleep', label: 'Dormir' },
    { id: 'paused', label: 'Pausa' }
  ];

  const DEFAULT_BLOCKS = [
    {
      id: 'preset-25-5',
      name: 'Clásico 25/5',
      focusMinutes: 25,
      breakMinutes: 5,
      cycles: 4,
      isPreset: true
    },
    {
      id: 'preset-50-10',
      name: 'Profundo 50/10',
      focusMinutes: 50,
      breakMinutes: 10,
      cycles: 3,
      isPreset: true
    },
    {
      id: 'preset-90-15',
      name: 'Extendido 90/15',
      focusMinutes: 90,
      breakMinutes: 15,
      cycles: 2,
      isPreset: true
    }
  ];

  const AMBIENT_LAYERS = [
    { id: 'rain', label: 'Lluvia suave', desc: 'Gotas y ruido rosado', defaultVol: 0 },
    { id: 'forest', label: 'Bosque y brisa', desc: 'Viento cálido y aire', defaultVol: 0 },
    { id: 'cafe', label: 'Café murmurio', desc: 'Ruido marrón acogedor', defaultVol: 0 },
    { id: 'drone', label: 'Pad alfa', desc: 'Armónico suave continuo', defaultVol: 0 },
    { id: 'fireplace', label: 'Chimenea', desc: 'Calidez y chispas leves', defaultVol: 0 }
  ];

  const STORAGE_KEYS = {
    SETTINGS: 'fp_settings',
    TIMER: 'fp_timer',
    BLOCKS: 'fp_blocks',
    TAB_RULES: 'fp_tab_rules',
    AUDIO: 'fp_audio',
    PENDING_EXPEL: 'fp_pending_expel',
    LAST_CLOSED: 'fp_last_closed',
    RUNTIME_META: 'fp_runtime_meta'
  };

  const DEFAULT_SETTINGS = {
    enabled: true, // Apagado total de FocusPet (desmonta overlays y detiene vigilancia)
    petId: 'cat',
    scale: 1, // 0.5 a 2.0
    position: { x: null, y: null }, // null = bottom-right default
    hidden: false,
    minimized: false,
    hudExpanded: true,
    expelDurationMs: 5000, // 4000 - 6000 ms
    undoWindowMs: 10000 // 8000 - 10000 ms
  };

  const DEFAULT_TIMER = {
    status: 'idle', // 'idle' | 'running' | 'paused' | 'completed'
    phase: 'focus', // 'focus' | 'break'
    activeBlockId: 'preset-25-5',
    currentCycle: 1,
    totalCycles: 4,
    phaseDurationMs: 25 * 60 * 1000,
    remainingMs: 25 * 60 * 1000,
    phaseEndsAt: null,
    sessionPaused: false, // Pausa anti-distracciones sin perder estado del bloque
    tempPassUntil: null, // Pase temporal (timestamp ms)
    celebrateUntil: null,
    typingActiveUntil: null,
    updatedAt: 0
  };

  const DEFAULT_TAB_RULES = {
    active: false,
    allowSameDomain: true,
    allowedTabIds: [],
    allowedUrls: [],
    allowedHosts: [],
    allowedEntries: [] // { tabId, title, url, host } para mostrar en UI
  };

  const DEFAULT_AUDIO = {
    globalMuted: false,
    autoMute: true,
    sfxEnabled: true,
    sfxVolume: 0.7,
    ambient: {
      rain: 0,
      forest: 0,
      cafe: 0,
      drone: 0,
      fireplace: 0
    },
    ducked: false
  };

  const MSG = {
    GET_SNAPSHOT: 'FP_GET_SNAPSHOT',
    STATE_UPDATED: 'FP_STATE_UPDATED',
    TIMER_START: 'FP_TIMER_START',
    TIMER_PAUSE: 'FP_TIMER_PAUSE',
    TIMER_RESUME: 'FP_TIMER_RESUME',
    TIMER_SKIP: 'FP_TIMER_SKIP',
    TIMER_RESET: 'FP_TIMER_RESET',
    TIMER_SELECT_BLOCK: 'FP_TIMER_SELECT_BLOCK',
    BLOCKS_SAVE: 'FP_BLOCKS_SAVE',
    BLOCKS_DELETE: 'FP_BLOCKS_DELETE',
    SESSION_TOGGLE_PAUSE: 'FP_SESSION_TOGGLE_PAUSE',
    SESSION_TEMP_PASS: 'FP_SESSION_TEMP_PASS',
    SETTINGS_UPDATE: 'FP_SETTINGS_UPDATE',
    SET_ENABLED: 'FP_SET_ENABLED',
    OVERLAY_TEARDOWN: 'FP_OVERLAY_TEARDOWN',
    AUDIO_UPDATE: 'FP_AUDIO_UPDATE',
    AUDIO_PLAY_SFX: 'FP_AUDIO_PLAY_SFX',
    TAB_RULES_SET: 'FP_TAB_RULES_SET',
    TAB_RULES_ADD_CURRENT: 'FP_TAB_RULES_ADD_CURRENT',
    TAB_RULES_CLEAR: 'FP_TAB_RULES_CLEAR',
    EXPEL_CANCEL: 'FP_EXPEL_CANCEL',
    EXPEL_FORCE_PAUSE: 'FP_EXPEL_FORCE_PAUSE',
    EXPEL_ALLOW_TAB: 'FP_EXPEL_ALLOW_TAB',
    EXPEL_EXECUTE: 'FP_EXPEL_EXECUTE',
    UNDO_CLOSE: 'FP_UNDO_CLOSE',
    UNDO_DISMISS: 'FP_UNDO_DISMISS',
    USER_TYPING: 'FP_USER_TYPING',
    PET_PREVIEW_STATE: 'FP_PET_PREVIEW_STATE',
    CONTENT_READY: 'FP_CONTENT_READY',
    OFFSCREEN_APPLY_AUDIO: 'FP_OFFSCREEN_APPLY_AUDIO',
    OFFSCREEN_PLAY_SFX: 'FP_OFFSCREEN_PLAY_SFX',
    OFFSCREEN_PING: 'FP_OFFSCREEN_PING'
  };

  const ALARMS = {
    PHASE_END: 'focuspet-phase-end',
    KEEP_CHECK: 'focuspet-keep-check',
    EXPEL_SAFETY: 'focuspet-expel-safety',
    TEMP_PASS_END: 'focuspet-temp-pass-end'
  };

  root.FocusPetConstants = {
    PETS,
    PET_STATES,
    DEFAULT_BLOCKS,
    AMBIENT_LAYERS,
    STORAGE_KEYS,
    DEFAULT_SETTINGS,
    DEFAULT_TIMER,
    DEFAULT_TAB_RULES,
    DEFAULT_AUDIO,
    MSG,
    ALARMS,
    TEMP_PASS_MS: 5 * 60 * 1000,
    CELEBRATE_MS: 4500,
    TYPING_PULSE_MS: 1800
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
