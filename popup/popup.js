(function () {
  'use strict';

  const C = globalThis.FocusPetConstants;
  const U = globalThis.FocusPetUrlRules;
  const R = globalThis.FocusPetRenderer;

  // Inject vector pet animation keyframes once into popup document
  const animStyle = document.createElement('style');
  animStyle.textContent = R.getAnimationCss();
  document.head.appendChild(animStyle);

  const ICONS = {
    volOn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>',
    volOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.1 10.1 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.1-5.9"/><path d="M1 1l22 22"/></svg>'
  };

  let snapshot = null;
  let openTabs = [];
  let checkedTabIds = new Set();
  let previewState = null;
  let previewTimer = null;
  let lastStagePetKey = '';
  let toastTimer = null;
  let tickInterval = null;
  let popupExpelSentToken = null;

  const $ = (id) => document.getElementById(id);

  function sendMsg(payload) {
    return chrome.runtime.sendMessage(payload).catch((err) => {
      console.warn('[FocusPet Popup] sendMessage error:', err);
      return null;
    });
  }

  function showToast(text) {
    const el = $('popup-toast');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2000);
  }

  function formatMs(ms) {
    const clamped = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function getRemainingMs() {
    if (!snapshot || !snapshot.timer) return 0;
    const t = snapshot.timer;
    if (t.status === 'running' && t.phaseEndsAt) {
      return Math.max(0, t.phaseEndsAt - Date.now());
    }
    return Math.max(0, t.remainingMs || 0);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ==================== NAVIGATION ====================

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('is-active', p.dataset.panel === target));
      if (target === 'tabs') {
        loadOpenTabs();
      }
    });
  });

  // ==================== RENDER ALL ====================

  function renderAll() {
    if (!snapshot) return;
    renderHeader();
    renderSession();
    renderBlocks();
    renderPetControls();
    renderAudioControls();
    updateRulesBadge();
  }

  function renderHeader() {
    const { timer, audio, settings } = snapshot;
    const isEnabled = settings.enabled !== false;

    const appEl = document.querySelector('.app');
    appEl.classList.toggle('is-disabled', !isEnabled);
    $('off-banner').classList.toggle('hidden', isEnabled);

    const powerBtn = $('hdr-power-btn');
    powerBtn.classList.toggle('is-on', isEnabled);
    powerBtn.classList.toggle('is-off', !isEnabled);
    $('hdr-power-label').textContent = isEnabled ? 'Encendida' : 'Apagada';

    const muteBtn = $('hdr-mute-btn');
    muteBtn.innerHTML = audio.globalMuted ? ICONS.volOff : ICONS.volOn;
    muteBtn.classList.toggle('is-muted', Boolean(audio.globalMuted));
    muteBtn.title = audio.globalMuted ? 'Activar audio' : 'Silenciar todo';

    const visBtn = $('hdr-vis-btn');
    visBtn.innerHTML = settings.hidden ? ICONS.eyeOff : ICONS.eye;
    visBtn.title = settings.hidden ? 'Mostrar mascota flotante' : 'Ocultar mascota flotante';

    const sub = $('header-status');
    if (!isEnabled) {
      sub.textContent = 'Apagada — sin vigilancia';
    } else if (snapshot.pendingExpel) {
      sub.textContent = 'Expulsando pestaña no permitida';
    } else if (timer.sessionPaused) {
      sub.textContent = 'Bloqueo pausado';
    } else if (timer.status === 'running') {
      sub.textContent = timer.phase === 'break' ? 'En descanso con café' : 'Sesión de enfoque activa';
    } else if (timer.status === 'paused') {
      sub.textContent = 'Temporizador en pausa';
    } else if (timer.status === 'completed') {
      sub.textContent = '¡Bloque completado!';
    } else {
      sub.textContent = 'Listo para estudiar';
    }
  }

  function renderSession() {
    const { timer, blocks, settings, tabRules, pendingExpel, lastClosed } = snapshot;
    const now = Date.now();
    const block = blocks.find((b) => b.id === timer.activeBlockId) || blocks[0];

    // Live animated pet stage
    const petState = previewState || R.derivePetState(snapshot, now);
    const stageKey = `${settings.petId}:${petState}`;
    if (stageKey !== lastStagePetKey) {
      lastStagePetKey = stageKey;
      $('stage-pet').innerHTML = R.renderPetSvg(settings.petId, petState);
    }

    // Timer & pills
    const pill = $('phase-pill');
    pill.className = 'pill';
    if (pendingExpel) {
      pill.textContent = '¡Alerta!';
      pill.classList.add('is-danger');
    } else if (timer.sessionPaused) {
      pill.textContent = 'Pausa de sesión';
      pill.classList.add('is-warn');
    } else if (timer.status === 'running') {
      pill.textContent = timer.phase === 'break' ? 'Descanso' : 'Enfoque';
      if (timer.phase === 'break') pill.classList.add('is-break');
    } else if (timer.status === 'paused') {
      pill.textContent = 'Pausado';
      pill.classList.add('is-warn');
    } else if (timer.status === 'completed') {
      pill.textContent = 'Completado';
      pill.classList.add('is-break');
    } else {
      pill.textContent = 'Listo';
    }

    $('cycle-pill').textContent = `Ciclo ${timer.currentCycle || 1}/${timer.totalCycles || block.cycles}`;
    $('active-block-label').textContent = `${block.name} (${block.focusMinutes}/${block.breakMinutes} min)`;

    updateTimerTick();

    const playBtn = $('btn-play-pause');
    if (timer.status === 'running') playBtn.textContent = 'Pausar';
    else if (timer.status === 'paused') playBtn.textContent = 'Reanudar';
    else if (timer.status === 'completed') playBtn.textContent = 'Iniciar de nuevo';
    else playBtn.textContent = 'Iniciar';

    // Guard / Session pause card
    const guardText = $('guard-status-text');
    const spBtn = $('btn-session-pause');
    if (!tabRules.active) {
      guardText.textContent = 'Sin pestañas seleccionadas (ve a "Pestañas")';
    } else if (timer.sessionPaused) {
      guardText.textContent = 'Cierres automáticos suspendidos';
    } else if (timer.tempPassUntil && timer.tempPassUntil > now) {
      const leftMin = Math.ceil((timer.tempPassUntil - now) / 60000);
      guardText.textContent = `Pase temporal activo (${leftMin} min)`;
    } else {
      const count = (tabRules.allowedEntries || []).length;
      guardText.textContent = `Activo: ${count} pestaña${count === 1 ? '' : 's'} permitida${count === 1 ? '' : 's'}`;
    }

    spBtn.textContent = timer.sessionPaused ? 'Reanudar bloqueo' : 'Pausar sesión';
    spBtn.className = timer.sessionPaused ? 'btn btn-sm btn-amber' : 'btn btn-sm btn-secondary';

    // Pass label
    if (timer.tempPassUntil && timer.tempPassUntil > now) {
      const secs = Math.ceil((timer.tempPassUntil - now) / 1000);
      $('temp-pass-label').textContent = `Pase activo: ${formatMs(secs * 1000)}`;
    } else {
      $('temp-pass-label').textContent = '¿Necesitas consultar algo rápido?';
    }

    // Active Expel banner
    const expelCard = $('session-expel-alert');
    if (pendingExpel && pendingExpel.expelAt > now - 1500) {
      expelCard.classList.remove('hidden');
      const left = Math.max(0, (pendingExpel.expelAt - now) / 1000);
      $('session-expel-title').textContent = `Expulsando en ${left.toFixed(1)}s`;
      $('session-expel-sub').textContent = pendingExpel.host || pendingExpel.title;
      if (left <= 0 && popupExpelSentToken !== pendingExpel.token) {
        popupExpelSentToken = pendingExpel.token;
        sendMsg({
          type: C.MSG.EXPEL_EXECUTE,
          token: pendingExpel.token,
          tabId: pendingExpel.tabId
        });
      }
    } else {
      popupExpelSentToken = null;
      expelCard.classList.add('hidden');
    }

    // Undo card
    const undoCard = $('session-undo-card');
    if (lastClosed && lastClosed.expiresAt > now) {
      undoCard.classList.remove('hidden');
      const left = Math.max(1, Math.ceil((lastClosed.expiresAt - now) / 1000));
      $('session-undo-title').textContent = `Se cerró: ${lastClosed.host}`;
      $('session-undo-sub').textContent = `Deshacer disponible (${left}s)`;
    } else {
      undoCard.classList.add('hidden');
    }
  }

  function updateTimerTick() {
    if (!snapshot) return;
    const rem = getRemainingMs();
    const total = Math.max(1000, snapshot.timer.phaseDurationMs || 1500000);
    $('timer-display').textContent = formatMs(rem);
    const pct = snapshot.timer.status === 'idle' ? 0 : Math.min(100, Math.max(0, ((total - rem) / total) * 100));
    $('timer-progress').style.width = `${pct.toFixed(1)}%`;
  }

  // ==================== BLOCKS ====================

  function renderBlocks() {
    const list = $('block-list');
    const activeId = snapshot.timer.activeBlockId;
    list.innerHTML = '';

    for (const block of snapshot.blocks) {
      const item = document.createElement('div');
      item.className = `block-item ${block.id === activeId ? 'is-selected' : ''}`;
      item.innerHTML = `
        <div class="block-item-meta">
          <div class="block-item-name">${escapeHtml(block.name)}</div>
          <div class="block-item-sub">${block.focusMinutes} min enfoque · ${block.breakMinutes} min descanso · ${block.cycles} ciclos</div>
        </div>
        <div class="block-item-actions">
          <button class="btn btn-xs btn-ghost" data-action="edit">Editar</button>
          ${snapshot.blocks.length > 1 ? '<button class="btn btn-xs btn-danger-ghost" data-action="del">Eliminar</button>' : ''}
        </div>
      `;

      item.addEventListener('click', async (e) => {
        const actionBtn = e.target.closest('button[data-action]');
        if (actionBtn) {
          e.stopPropagation();
          if (actionBtn.dataset.action === 'edit') {
            openBlockForm(block);
          } else if (actionBtn.dataset.action === 'del') {
            const res = await sendMsg({ type: C.MSG.BLOCKS_DELETE, blockId: block.id });
            if (res && res.ok) showToast('Bloque eliminado');
          }
          return;
        }
        await sendMsg({ type: C.MSG.TIMER_SELECT_BLOCK, blockId: block.id });
        showToast(`Bloque seleccionado: ${block.name}`);
      });

      list.appendChild(item);
    }
  }

  function openBlockForm(block) {
    const form = $('block-form');
    form.classList.remove('hidden');
    if (block) {
      $('block-form-title').textContent = 'Editar bloque';
      $('block-id').value = block.id;
      $('block-name').value = block.name;
      $('block-focus').value = block.focusMinutes;
      $('block-break').value = block.breakMinutes;
      $('block-cycles').value = block.cycles;
    } else {
      $('block-form-title').textContent = 'Nuevo bloque';
      $('block-id').value = '';
      $('block-name').value = '';
      $('block-focus').value = 30;
      $('block-break').value = 5;
      $('block-cycles').value = 4;
    }
    $('block-name').focus();
  }

  function closeBlockForm() {
    $('block-form').classList.add('hidden');
  }

  // ==================== TABS CONTROL ====================

  async function loadOpenTabs() {
    try {
      const tabs = await chrome.tabs.query({});
      openTabs = tabs.filter((t) => {
        const u = t.url || t.pendingUrl || '';
        return !U.isOwnExtensionUrl(u);
      });
    } catch {
      openTabs = [];
    }

    // Pre-check currently allowed tab IDs / matching URLs
    const rules = (snapshot && snapshot.tabRules) || C.DEFAULT_TAB_RULES;
    checkedTabIds = new Set();
    for (const t of openTabs) {
      if (rules.active && U.isTabAllowed(t, rules)) {
        checkedTabIds.add(t.id);
      }
    }

    $('toggle-same-domain').checked = rules.allowSameDomain !== false;
    renderTabChecklist();
  }

  function renderTabChecklist() {
    const container = $('tab-checklist');
    container.innerHTML = '';

    if (openTabs.length === 0) {
      container.innerHTML = '<div class="card-sub">No se encontraron pestañas abiertas.</div>';
      return;
    }

    for (const tab of openTabs) {
      const url = tab.url || tab.pendingUrl || '';
      const host = U.formatDomainLabel(url);
      const restricted = !U.canInjectContentScript(url);
      const row = document.createElement('label');
      row.className = 'tab-row';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = checkedTabIds.has(tab.id);
      cb.addEventListener('change', () => {
        if (cb.checked) checkedTabIds.add(tab.id);
        else checkedTabIds.delete(tab.id);
      });

      const fav = document.createElement('img');
      fav.className = 'tab-favicon';
      fav.src = tab.favIconUrl && /^https?:\/\//i.test(tab.favIconUrl) ? tab.favIconUrl : '../icons/icon-16.png';
      fav.addEventListener('error', () => {
        fav.src = '../icons/icon-16.png';
      });

      const info = document.createElement('div');
      info.className = 'tab-row-info';
      info.innerHTML = `
        <div class="tab-row-title">${escapeHtml(tab.title || host)}</div>
        <div class="tab-row-host">${escapeHtml(host)}</div>
      `;

      row.appendChild(cb);
      row.appendChild(fav);
      row.appendChild(info);

      if (restricted) {
        const tag = document.createElement('span');
        tag.className = 'tab-tag';
        tag.textContent = U.isPdfUrl(url) ? 'PDF' : 'Restringida';
        tag.title = 'Usará notificación del sistema como respaldo';
        row.appendChild(tag);
      }

      container.appendChild(row);
    }
  }

  function updateRulesBadge() {
    if (!snapshot) return;
    const count = (snapshot.tabRules.allowedEntries || []).length;
    $('rules-count-badge').textContent = snapshot.tabRules.active
      ? `${count} permitida${count === 1 ? '' : 's'}`
      : 'Filtro inactivo';
  }

  // ==================== PET CUSTOMIZATION ====================

  function initPetGalleryOnce() {
    const grid = $('pet-grid');
    grid.innerHTML = '';
    for (const pet of C.PETS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'pet-card';
      card.dataset.petId = pet.id;
      card.innerHTML = `
        <div class="pet-card-svg">${R.renderPetSvg(pet.id, 'idle')}</div>
        <span class="pet-card-name">${escapeHtml(pet.name)}</span>
        <span class="pet-card-role">${escapeHtml(pet.role)}</span>
      `;
      card.addEventListener('click', async () => {
        await sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { petId: pet.id } });
        showToast(`Mascota: ${pet.name}`);
      });
      grid.appendChild(card);
    }

    const chips = $('state-chips');
    chips.innerHTML = '';
    for (const st of C.PET_STATES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn';
      btn.textContent = st.label;
      btn.addEventListener('click', () => {
        previewState = st.id;
        clearTimeout(previewTimer);
        previewTimer = setTimeout(() => {
          previewState = null;
          renderSession();
        }, 3200);
        renderSession();
        sendMsg({ type: C.MSG.PET_PREVIEW_STATE, state: st.id });
        showToast(`Vista previa: ${st.label}`);
      });
      chips.appendChild(btn);
    }
  }

  function renderPetControls() {
    const { settings } = snapshot;
    document.querySelectorAll('.pet-card').forEach((card) => {
      card.classList.toggle('is-selected', card.dataset.petId === settings.petId);
    });
    const pct = Math.round((settings.scale || 1) * 100);
    $('scale-slider').value = pct;
    $('scale-value').textContent = `${pct}%`;

    const expelSec = (settings.expelDurationMs || 5000) / 1000;
    $('expel-dur-slider').value = expelSec;
    $('expel-dur-value').textContent = `${expelSec}s`;

    $('toggle-hud').checked = Boolean(settings.hudExpanded);
    $('toggle-minimized').checked = Boolean(settings.minimized);
    $('toggle-hidden').checked = Boolean(settings.hidden);
  }

  // ==================== AUDIO CONTROLS ====================

  function initAmbientMixerOnce() {
    const list = $('ambient-list');
    list.innerHTML = '';
    for (const layer of C.AMBIENT_LAYERS) {
      const row = document.createElement('div');
      row.className = 'ambient-item';
      row.innerHTML = `
        <div class="ambient-head">
          <div class="ambient-meta">
            <span>${escapeHtml(layer.label)}</span>
            <span class="ambient-desc">${escapeHtml(layer.desc)}</span>
          </div>
          <span class="ambient-pct" id="amb-pct-${layer.id}">0%</span>
        </div>
        <input type="range" id="amb-slider-${layer.id}" min="0" max="100" step="2" value="0" />
      `;
      const slider = row.querySelector('input');
      slider.addEventListener('input', () => {
        const val = Number(slider.value);
        $(`amb-pct-${layer.id}`).textContent = `${val}%`;
        sendMsg({ type: C.MSG.AUDIO_UPDATE, patch: { ambient: { [layer.id]: val / 100 } } });
      });
      list.appendChild(row);
    }
  }

  function renderAudioControls() {
    const { audio } = snapshot;
    const muteBtn = $('btn-global-mute');
    muteBtn.textContent = audio.globalMuted ? 'Silenciado' : 'Activo';
    muteBtn.className = audio.globalMuted ? 'btn btn-sm btn-amber' : 'btn btn-sm btn-secondary';

    $('toggle-auto-mute').checked = Boolean(audio.autoMute);
    const autoSub = $('auto-mute-status');
    if (audio.autoMute && audio.ducked) {
      autoSub.textContent = 'Audio externo detectado — atenuando';
    } else if (audio.autoMute) {
      autoSub.textContent = 'Activo (sin audio externo ahora)';
    } else {
      autoSub.textContent = 'Desactivado';
    }

    $('toggle-sfx').checked = Boolean(audio.sfxEnabled);
    const sfxPct = Math.round((audio.sfxVolume ?? 0.7) * 100);
    $('sfx-vol-slider').value = sfxPct;
    $('sfx-vol-value').textContent = `${sfxPct}%`;

    for (const layer of C.AMBIENT_LAYERS) {
      const pct = Math.round(((audio.ambient && audio.ambient[layer.id]) || 0) * 100);
      const sl = $(`amb-slider-${layer.id}`);
      const lbl = $(`amb-pct-${layer.id}`);
      if (sl && document.activeElement !== sl) sl.value = pct;
      if (lbl) lbl.textContent = `${pct}%`;
    }
  }

  // ==================== EVENT WIRING ====================

  $('hdr-power-btn').addEventListener('click', async () => {
    if (!snapshot) return;
    const nextEnabled = snapshot.settings.enabled === false;
    await sendMsg({ type: C.MSG.SET_ENABLED, enabled: nextEnabled });
    showToast(nextEnabled ? 'FocusPet encendida' : 'FocusPet apagada');
  });

  $('hdr-mute-btn').addEventListener('click', () => {
    if (!snapshot) return;
    sendMsg({ type: C.MSG.AUDIO_UPDATE, patch: { globalMuted: !snapshot.audio.globalMuted } });
  });

  $('hdr-vis-btn').addEventListener('click', () => {
    if (!snapshot) return;
    sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { hidden: !snapshot.settings.hidden } });
  });

  $('btn-play-pause').addEventListener('click', () => {
    if (!snapshot) return;
    if (snapshot.timer.status === 'running') sendMsg({ type: C.MSG.TIMER_PAUSE });
    else if (snapshot.timer.status === 'paused') sendMsg({ type: C.MSG.TIMER_RESUME });
    else sendMsg({ type: C.MSG.TIMER_START });
  });

  $('btn-skip').addEventListener('click', () => sendMsg({ type: C.MSG.TIMER_SKIP }));
  $('btn-reset').addEventListener('click', () => sendMsg({ type: C.MSG.TIMER_RESET }));
  $('btn-session-pause').addEventListener('click', () => sendMsg({ type: C.MSG.SESSION_TOGGLE_PAUSE }));
  $('btn-temp-pass').addEventListener('click', async () => {
    await sendMsg({ type: C.MSG.SESSION_TEMP_PASS, durationMs: 5 * 60 * 1000 });
    showToast('Pase temporal de 5 min activado');
  });

  $('session-expel-pause').addEventListener('click', () => sendMsg({ type: C.MSG.EXPEL_FORCE_PAUSE }));
  $('session-undo-btn').addEventListener('click', () => sendMsg({ type: C.MSG.UNDO_CLOSE }));

  // Blocks form
  $('btn-new-block').addEventListener('click', () => openBlockForm(null));
  $('btn-cancel-block').addEventListener('click', closeBlockForm);
  $('block-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const block = {
      id: $('block-id').value || undefined,
      name: $('block-name').value.trim(),
      focusMinutes: Number($('block-focus').value),
      breakMinutes: Number($('block-break').value),
      cycles: Number($('block-cycles').value)
    };
    const res = await sendMsg({ type: C.MSG.BLOCKS_SAVE, block });
    if (res && res.ok) {
      closeBlockForm();
      showToast('Bloque guardado');
    }
  });

  // Tabs actions
  $('btn-refresh-tabs').addEventListener('click', () => {
    loadOpenTabs();
    showToast('Lista actualizada');
  });
  $('btn-select-all-tabs').addEventListener('click', () => {
    checkedTabIds = new Set(openTabs.map((t) => t.id));
    renderTabChecklist();
  });
  $('btn-select-none-tabs').addEventListener('click', () => {
    checkedTabIds.clear();
    renderTabChecklist();
  });
  $('btn-apply-tabs').addEventListener('click', async () => {
    const allowSameDomain = $('toggle-same-domain').checked;
    await sendMsg({
      type: C.MSG.TAB_RULES_SET,
      tabIds: Array.from(checkedTabIds),
      allowSameDomain
    });
    showToast(`${checkedTabIds.size} pestaña${checkedTabIds.size === 1 ? '' : 's'} guardadas`);
  });
  $('btn-clear-tabs').addEventListener('click', async () => {
    checkedTabIds.clear();
    await sendMsg({ type: C.MSG.TAB_RULES_CLEAR });
    renderTabChecklist();
    showToast('Filtro de pestañas desactivado');
  });
  $('toggle-same-domain').addEventListener('change', async () => {
    if (!snapshot || !snapshot.tabRules.active) return;
    await sendMsg({
      type: C.MSG.TAB_RULES_SET,
      tabIds: snapshot.tabRules.allowedTabIds || [],
      allowSameDomain: $('toggle-same-domain').checked
    });
  });

  // Pet settings
  $('scale-slider').addEventListener('input', () => {
    const pct = Number($('scale-slider').value);
    $('scale-value').textContent = `${pct}%`;
    sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { scale: pct / 100 } });
  });
  $('expel-dur-slider').addEventListener('input', () => {
    const sec = Number($('expel-dur-slider').value);
    $('expel-dur-value').textContent = `${sec}s`;
    sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { expelDurationMs: Math.round(sec * 1000) } });
  });
  $('toggle-hud').addEventListener('change', (e) => {
    sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { hudExpanded: e.target.checked } });
  });
  $('toggle-minimized').addEventListener('change', (e) => {
    sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { minimized: e.target.checked } });
  });
  $('toggle-hidden').addEventListener('change', (e) => {
    sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { hidden: e.target.checked } });
  });
  $('btn-reset-pos').addEventListener('click', async () => {
    await sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { position: { x: null, y: null } } });
    showToast('Posición restablecida');
  });

  // Audio settings
  $('btn-global-mute').addEventListener('click', () => {
    if (!snapshot) return;
    sendMsg({ type: C.MSG.AUDIO_UPDATE, patch: { globalMuted: !snapshot.audio.globalMuted } });
  });
  $('toggle-auto-mute').addEventListener('change', (e) => {
    sendMsg({ type: C.MSG.AUDIO_UPDATE, patch: { autoMute: e.target.checked } });
  });
  $('toggle-sfx').addEventListener('change', (e) => {
    sendMsg({ type: C.MSG.AUDIO_UPDATE, patch: { sfxEnabled: e.target.checked } });
  });
  $('sfx-vol-slider').addEventListener('input', () => {
    const pct = Number($('sfx-vol-slider').value);
    $('sfx-vol-value').textContent = `${pct}%`;
    sendMsg({ type: C.MSG.AUDIO_UPDATE, patch: { sfxVolume: pct / 100 } });
  });
  document.querySelectorAll('.sfx-test-row button[data-sfx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendMsg({ type: C.MSG.AUDIO_PLAY_SFX, sfx: btn.dataset.sfx });
    });
  });

  // ==================== LIVE SYNC ====================

  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === C.MSG.STATE_UPDATED && message.snapshot) {
      snapshot = message.snapshot;
      renderAll();
    }
  });

  (async () => {
    initPetGalleryOnce();
    initAmbientMixerOnce();
    const res = await sendMsg({ type: C.MSG.GET_SNAPSHOT });
    if (res && res.snapshot) {
      snapshot = res.snapshot;
      renderAll();
      await loadOpenTabs();
    }
    tickInterval = setInterval(() => {
      if (!snapshot) return;
      if (snapshot.timer.status === 'running' || snapshot.pendingExpel || snapshot.lastClosed) {
        updateTimerTick();
        if (snapshot.pendingExpel || snapshot.lastClosed || (snapshot.timer.tempPassUntil || 0) > Date.now()) {
          renderSession();
        }
      }
    }, 250);
  })();

  window.addEventListener('unload', () => clearInterval(tickInterval));
})();
