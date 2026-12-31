(function () {
  'use strict';

  // If a previous instance exists (e.g., after extension reload), clean it up cleanly first.
  if (typeof window.__FOCUSPET_TEARDOWN__ === 'function') {
    try {
      window.__FOCUSPET_TEARDOWN__();
    } catch {
      // Ignore cleanup error from invalidated prior instance
    }
  }
  if (window.__FOCUSPET_OVERLAY_MOUNTED__) return;

  function isContextValid() {
    try {
      return Boolean(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  if (!isContextValid()) return;

  const C = globalThis.FocusPetConstants;
  const R = globalThis.FocusPetRenderer;
  if (!C || !R) return;

  window.__FOCUSPET_OVERLAY_MOUNTED__ = true;

  const ICONS = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
    skip: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8.5-8 9.5C7.5 20.5 4 17 4 12V6l8-3z"/></svg>',
    shieldOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 2.5-.8 4.7-2.2 6.4"/><path d="M4.2 6.2L4 6v6c0 5 3.5 8.5 8 9.5 1.8-.4 3.4-1.2 4.7-2.4"/><line x1="2" y1="2" x2="22" y2="22"/></svg>',
    volOn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>',
    volOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.1 10.1 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.1-5.9"/><path d="M1 1l22 22"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>'
  };

  let snapshot = null;
  let previewState = null;
  let previewTimeout = null;
  let typingFastUntil = 0;
  let lastTypingSentAt = 0;
  let lastRenderedPetKey = '';
  let lastRenderedExpelPetKey = '';
  let lastRenderedMinPetKey = '';
  let rafId = null;
  let expelTriggeredToken = null;
  let expelClientTimeoutId = null;
  let tornDown = false;
  let mounted = false;

  // DOM refs (populated lazily when FocusPet is enabled — fast document_start boot!)
  let host = null;
  let shadow = null;
  let el = null;

  // Dragging state
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let widgetStartX = 0;
  let widgetStartY = 0;
  let movedDistance = 0;

  // ==================== SAFE MESSAGING & TEARDOWN ====================

  function sendMsg(payload) {
    if (tornDown || !isContextValid()) {
      teardown();
      return Promise.resolve(null);
    }
    try {
      return chrome.runtime.sendMessage(payload).catch((err) => {
        const msg = err && err.message ? err.message : String(err);
        if (msg.includes('Extension context invalidated') || !isContextValid()) {
          teardown();
        }
        return null;
      });
    } catch {
      teardown();
      return Promise.resolve(null);
    }
  }

  function clearClientExpelFallback() {
    if (expelClientTimeoutId) {
      clearTimeout(expelClientTimeoutId);
      expelClientTimeoutId = null;
    }
    expelTriggeredToken = null;
  }

  function teardown() {
    if (tornDown) return;
    tornDown = true;

    clearClientExpelFallback();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (previewTimeout) {
      clearTimeout(previewTimeout);
      previewTimeout = null;
    }
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = null;
    }

    window.removeEventListener('keydown', onGlobalKeyDown, true);
    window.removeEventListener('resize', onWindowResize);

    try {
      if (isContextValid() && chrome.runtime.onMessage.hasListener(onRuntimeMessage)) {
        chrome.runtime.onMessage.removeListener(onRuntimeMessage);
      }
    } catch {
      // Ignore if context already dead
    }

    // Remove mounted host and any stray duplicate hosts from the DOM
    if (host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
    host = null;
    shadow = null;
    el = null;
    mounted = false;

    try {
      document.querySelectorAll('#focuspet-shadow-host, [data-focuspet="true"]').forEach((node) => {
        if (node.parentNode) node.parentNode.removeChild(node);
      });
    } catch {
      // Ignore
    }

    window.__FOCUSPET_OVERLAY_MOUNTED__ = false;
    delete window.__FOCUSPET_TEARDOWN__;
  }

  window.__FOCUSPET_TEARDOWN__ = teardown;

  // ==================== LAZY HOST MOUNT (ZERO WASTE AT document_start) ====================

  function attachHostToDocument() {
    if (!host) return;
    const target = document.documentElement || document.body;
    if (target && !host.parentNode) {
      target.appendChild(host);
    } else if (!target) {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          if (!tornDown && host && !host.parentNode && document.documentElement) {
            document.documentElement.appendChild(host);
          }
        },
        { once: true }
      );
    }
  }

  function ensureMounted() {
    if (tornDown || mounted) return;
    if (!isContextValid()) {
      teardown();
      return;
    }
    mounted = true;

    host = document.createElement('div');
    host.id = 'focuspet-shadow-host';
    host.setAttribute('data-focuspet', 'true');
    // Keep hidden until CSS loads so there's zero unstyled flash on first frame
    host.style.visibility = 'hidden';
    shadow = host.attachShadow({ mode: 'open' });

    const linkCss = document.createElement('link');
    linkCss.rel = 'stylesheet';
    linkCss.href = chrome.runtime.getURL('content/overlay.css');
    linkCss.addEventListener('load', () => {
      if (host) host.style.visibility = 'visible';
      applyPosition();
    });
    linkCss.addEventListener('error', () => {
      if (host) host.style.visibility = 'visible';
    });
    shadow.appendChild(linkCss);

    const animStyle = document.createElement('style');
    animStyle.textContent = R.getAnimationCss();
    shadow.appendChild(animStyle);

    const layer = document.createElement('div');
    layer.className = 'fp-layer';
    layer.innerHTML = `
      <div class="fp-expel-vignette fp-hidden" id="fp-vignette"></div>

      <div class="fp-expel-banner fp-hidden" id="fp-expel-banner">
        <div class="fp-expel-pet" id="fp-expel-pet"></div>
        <div class="fp-expel-body">
          <div class="fp-expel-title-row">
            <span class="fp-expel-title">¡Fuera de tu sesión de estudio!</span>
            <span class="fp-expel-countdown" id="fp-expel-sec">5s</span>
          </div>
          <div class="fp-expel-desc" id="fp-expel-desc">Regresa a una pestaña permitida</div>
          <div class="fp-expel-bar-track">
            <div class="fp-expel-bar-fill" id="fp-expel-bar"></div>
          </div>
          <div class="fp-expel-actions">
            <button class="fp-expel-btn is-amber" id="fp-expel-pause">Pausar sesión</button>
            <button class="fp-expel-btn" id="fp-expel-allow">Permitir pestaña</button>
          </div>
        </div>
      </div>

      <div class="fp-undo-toast fp-hidden" id="fp-undo-toast">
        <div class="fp-undo-text">
          <div class="fp-undo-title" id="fp-undo-title">Pestaña cerrada</div>
          <div class="fp-undo-sub" id="fp-undo-sub">Puedes reabrirla antes de que expire</div>
        </div>
        <button class="fp-undo-btn" id="fp-undo-btn">Deshacer</button>
        <button class="fp-undo-close" id="fp-undo-close" title="Cerrar">×</button>
        <div class="fp-undo-bar" id="fp-undo-bar"></div>
      </div>

      <div class="fp-widget fp-hidden" id="fp-widget">
        <div class="fp-min-chip fp-hidden" id="fp-min-chip" title="Expandir FocusPet">
          <div class="fp-min-avatar" id="fp-min-avatar"></div>
          <span id="fp-min-time">25:00</span>
        </div>

        <div class="fp-pet-wrap" id="fp-pet-wrap" title="Arrastra para mover FocusPet">
          <div class="fp-pet-canvas" id="fp-pet-canvas"></div>
          <div class="fp-quick-hover">
            <button class="fp-mini-dot-btn" id="fp-btn-hud-toggle" title="Mostrar/ocultar HUD">${ICONS.chevron}</button>
            <button class="fp-mini-dot-btn" id="fp-btn-min" title="Minimizar">${ICONS.minus}</button>
            <button class="fp-mini-dot-btn" id="fp-btn-hide" title="Ocultar mascota">${ICONS.eyeOff}</button>
          </div>
        </div>

        <div class="fp-hud" id="fp-hud">
          <div class="fp-hud-top">
            <span class="fp-phase-pill" id="fp-phase-pill">Listo</span>
            <span class="fp-cycle-tag" id="fp-cycle-tag">1/4</span>
            <span class="fp-time-readout" id="fp-time-readout">25:00</span>
          </div>
          <div class="fp-hud-actions">
            <button class="fp-hud-btn is-primary" id="fp-btn-playpause" title="Iniciar / Pausar">${ICONS.play}</button>
            <button class="fp-hud-btn" id="fp-btn-skip" title="Saltar fase">${ICONS.skip}</button>
            <button class="fp-hud-btn" id="fp-btn-reset" title="Reiniciar">${ICONS.reset}</button>
            <button class="fp-hud-btn" id="fp-btn-session-pause" title="Pausa anti-distracciones">${ICONS.shield}</button>
            <button class="fp-hud-btn" id="fp-btn-mute" title="Silenciar audio">${ICONS.volOn}</button>
          </div>
        </div>
      </div>
    `;
    shadow.appendChild(layer);

    el = {
      widget: shadow.getElementById('fp-widget'),
      minChip: shadow.getElementById('fp-min-chip'),
      minAvatar: shadow.getElementById('fp-min-avatar'),
      minTime: shadow.getElementById('fp-min-time'),
      petWrap: shadow.getElementById('fp-pet-wrap'),
      petCanvas: shadow.getElementById('fp-pet-canvas'),
      hud: shadow.getElementById('fp-hud'),
      phasePill: shadow.getElementById('fp-phase-pill'),
      cycleTag: shadow.getElementById('fp-cycle-tag'),
      timeReadout: shadow.getElementById('fp-time-readout'),
      btnPlayPause: shadow.getElementById('fp-btn-playpause'),
      btnSkip: shadow.getElementById('fp-btn-skip'),
      btnReset: shadow.getElementById('fp-btn-reset'),
      btnSessionPause: shadow.getElementById('fp-btn-session-pause'),
      btnMute: shadow.getElementById('fp-btn-mute'),
      btnHudToggle: shadow.getElementById('fp-btn-hud-toggle'),
      btnMin: shadow.getElementById('fp-btn-min'),
      btnHide: shadow.getElementById('fp-btn-hide'),
      vignette: shadow.getElementById('fp-vignette'),
      expelBanner: shadow.getElementById('fp-expel-banner'),
      expelPet: shadow.getElementById('fp-expel-pet'),
      expelSec: shadow.getElementById('fp-expel-sec'),
      expelDesc: shadow.getElementById('fp-expel-desc'),
      expelBar: shadow.getElementById('fp-expel-bar'),
      expelPause: shadow.getElementById('fp-expel-pause'),
      expelAllow: shadow.getElementById('fp-expel-allow'),
      undoToast: shadow.getElementById('fp-undo-toast'),
      undoTitle: shadow.getElementById('fp-undo-title'),
      undoSub: shadow.getElementById('fp-undo-sub'),
      undoBtn: shadow.getElementById('fp-undo-btn'),
      undoClose: shadow.getElementById('fp-undo-close'),
      undoBar: shadow.getElementById('fp-undo-bar')
    };

    bindDomEvents();
    attachHostToDocument();
  }

  // ==================== UI RENDERING ====================

  function formatMs(ms) {
    const clamped = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function getRemainingMs(now) {
    if (!snapshot || !snapshot.timer) return 0;
    const t = snapshot.timer;
    if (t.status === 'running' && t.phaseEndsAt) {
      return Math.max(0, t.phaseEndsAt - now);
    }
    return Math.max(0, t.remainingMs || 0);
  }

  function applyPosition() {
    if (!el || !snapshot || !snapshot.settings) return;
    const pos = snapshot.settings.position || {};
    const rect = el.widget.getBoundingClientRect();
    const w = rect.width || 180;
    const h = rect.height || 170;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);

    let x = typeof pos.x === 'number' ? pos.x : window.innerWidth - w - 22;
    let y = typeof pos.y === 'number' ? pos.y : window.innerHeight - h - 22;

    x = Math.max(8, Math.min(maxX, x));
    y = Math.max(8, Math.min(maxY, y));

    el.widget.style.left = `${x}px`;
    el.widget.style.top = `${y}px`;
  }

  function renderUI() {
    if (tornDown) return;
    if (!isContextValid()) {
      teardown();
      return;
    }
    if (!snapshot) return;

    // Master power OFF -> remove overlay completely from DOM
    if (snapshot.settings && snapshot.settings.enabled === false) {
      teardown();
      return;
    }

    ensureMounted();
    if (!el) return;

    const now = Date.now();
    const { settings, timer, audio, pendingExpel, lastClosed } = snapshot;

    // Visibility (hidden only hides the floating pet widget; expel banner still warns!)
    if (settings.hidden && !pendingExpel) {
      el.widget.classList.add('fp-hidden');
    } else {
      el.widget.classList.remove('fp-hidden');
    }

    // Scale (50% - 200%)
    const scale = Math.max(0.5, Math.min(2.0, Number(settings.scale) || 1));
    const px = Math.round(96 * scale);
    el.petWrap.style.width = `${px}px`;
    el.petWrap.style.height = `${px}px`;

    // Defer heavy SVG re-render when hidden or minimized
    const baseState = previewState || R.derivePetState(snapshot, now);
    const isMin = Boolean(settings.minimized);
    el.minChip.classList.toggle('fp-hidden', !isMin);
    el.petWrap.classList.toggle('fp-hidden', isMin);
    el.hud.classList.toggle('fp-hidden', isMin || !settings.hudExpanded);

    if (!isMin && (!settings.hidden || pendingExpel)) {
      const typingFast = baseState === 'focus_typing' && typingFastUntil > now;
      const petKey = `${settings.petId}:${baseState}:${typingFast ? 1 : 0}`;
      if (petKey !== lastRenderedPetKey) {
        lastRenderedPetKey = petKey;
        el.petCanvas.innerHTML = R.renderPetSvg(settings.petId, baseState, { typingFast });
      }
    }

    if (isMin && !settings.hidden) {
      const minKey = `${settings.petId}:${baseState}`;
      if (minKey !== lastRenderedMinPetKey) {
        lastRenderedMinPetKey = minKey;
        el.minAvatar.innerHTML = R.renderPetSvg(settings.petId, baseState);
      }
    }

    // HUD labels & buttons
    el.cycleTag.textContent = `${timer.currentCycle || 1}/${timer.totalCycles || 4}`;
    el.phasePill.className = 'fp-phase-pill';
    if (pendingExpel) {
      el.phasePill.textContent = '¡Alerta!';
      el.phasePill.classList.add('is-angry');
    } else if (timer.sessionPaused) {
      el.phasePill.textContent = 'Sesión pausada';
      el.phasePill.classList.add('is-paused');
    } else if (timer.status === 'running') {
      if (timer.phase === 'break') {
        el.phasePill.textContent = 'Descanso';
        el.phasePill.classList.add('is-break');
      } else {
        el.phasePill.textContent = 'Enfoque';
      }
    } else if (timer.status === 'paused') {
      el.phasePill.textContent = 'Pausa';
      el.phasePill.classList.add('is-paused');
    } else if (timer.status === 'completed') {
      el.phasePill.textContent = 'Completado';
      el.phasePill.classList.add('is-break');
    } else {
      el.phasePill.textContent = 'Listo';
    }

    el.btnPlayPause.innerHTML = timer.status === 'running' ? ICONS.pause : ICONS.play;
    el.btnPlayPause.title = timer.status === 'running' ? 'Pausar' : 'Iniciar';

    el.btnSessionPause.innerHTML = timer.sessionPaused ? ICONS.shieldOff : ICONS.shield;
    el.btnSessionPause.classList.toggle('is-active-warn', Boolean(timer.sessionPaused));
    el.btnSessionPause.title = timer.sessionPaused
      ? 'Reanudar bloqueo anti-distracciones'
      : 'Pausar bloqueo (mantener timer)';

    el.btnMute.innerHTML = audio.globalMuted ? ICONS.volOff : ICONS.volOn;
    el.btnMute.classList.toggle('is-muted', Boolean(audio.globalMuted));
    el.btnMute.title = audio.globalMuted ? 'Activar audio' : 'Silenciar todo';

    // Expel Banner
    const showExpel = Boolean(pendingExpel && pendingExpel.expelAt > now - 1500);
    el.vignette.classList.toggle('fp-hidden', !showExpel);
    el.expelBanner.classList.toggle('fp-hidden', !showExpel);
    if (showExpel) {
      const expKey = `${settings.petId}:angry_expel`;
      if (expKey !== lastRenderedExpelPetKey) {
        lastRenderedExpelPetKey = expKey;
        el.expelPet.innerHTML = R.renderPetSvg(settings.petId, 'angry_expel');
      }
      el.expelDesc.textContent = `Se cerrará "${pendingExpel.host || 'pestaña'}" si no regresas a tu sesión.`;
      scheduleClientExpelFallback(pendingExpel);
    } else {
      clearClientExpelFallback();
    }

    // Undo Toast
    const showUndo = Boolean(lastClosed && lastClosed.expiresAt > now);
    el.undoToast.classList.toggle('fp-hidden', !showUndo);
    if (showUndo) {
      el.undoTitle.textContent = `Se cerró: ${lastClosed.host || 'pestaña'}`;
      el.undoSub.textContent = lastClosed.title || lastClosed.url;
    }

    applyPosition();
    startRafTick();
  }

  function scheduleClientExpelFallback(exp) {
    if (!exp || !exp.token) return;
    if (expelTriggeredToken === exp.token) return;
    if (expelClientTimeoutId) clearTimeout(expelClientTimeoutId);
    const delay = Math.max(0, exp.expelAt - Date.now());
    expelClientTimeoutId = setTimeout(() => {
      expelClientTimeoutId = null;
      triggerExpelExecute(exp);
    }, delay);
  }

  function triggerExpelExecute(exp) {
    if (tornDown || !exp || !exp.token || expelTriggeredToken === exp.token) return;
    expelTriggeredToken = exp.token;
    sendMsg({
      type: C.MSG.EXPEL_EXECUTE,
      token: exp.token,
      tabId: exp.tabId,
      url: location.href
    });
  }

  function startRafTick() {
    if (rafId || tornDown || !el) return;
    const step = () => {
      rafId = null;
      if (tornDown || !el || !snapshot) return;
      if (!isContextValid()) {
        teardown();
        return;
      }
      const now = Date.now();

      const rem = getRemainingMs(now);
      const formatted = formatMs(rem);
      el.timeReadout.textContent = formatted;
      el.minTime.textContent = formatted;

      let needMore = false;
      if (snapshot.timer && snapshot.timer.status === 'running') needMore = true;

      if (typingFastUntil > 0 && typingFastUntil <= now) {
        typingFastUntil = 0;
        renderUI();
      } else if (typingFastUntil > now) {
        needMore = true;
      }

      if (snapshot.pendingExpel) {
        const exp = snapshot.pendingExpel;
        const left = Math.max(0, exp.expelAt - now);
        const ratio = Math.max(0, Math.min(1, left / (exp.durationMs || 5000)));
        el.expelSec.textContent = `${(left / 1000).toFixed(1)}s`;
        el.expelBar.style.transform = `scaleX(${ratio})`;
        if (left > 0) {
          needMore = true;
        } else {
          triggerExpelExecute(exp);
        }
      }

      if (snapshot.lastClosed) {
        const lc = snapshot.lastClosed;
        const total = Math.max(1000, lc.expiresAt - lc.closedAt);
        const left = Math.max(0, lc.expiresAt - now);
        const ratio = Math.max(0, Math.min(1, left / total));
        el.undoBar.style.transform = `scaleX(${ratio})`;
        if (left <= 0) {
          el.undoToast.classList.add('fp-hidden');
        } else {
          needMore = true;
        }
      }

      if (needMore && !tornDown) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
  }

  // ======== DRAG & BUTTON EVENTS ========

  function onPointerDown(e) {
    if (!el || e.target.closest('button')) return;
    dragging = true;
    movedDistance = 0;
    const rect = el.widget.getBoundingClientRect();
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    widgetStartX = rect.left;
    widgetStartY = rect.top;
    el.widget.classList.add('fp-dragging');
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  }

  function onPointerMove(e) {
    if (!dragging || !el) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    movedDistance = Math.max(movedDistance, Math.hypot(dx, dy));
    const rect = el.widget.getBoundingClientRect();
    const maxX = Math.max(8, window.innerWidth - rect.width - 8);
    const maxY = Math.max(8, window.innerHeight - rect.height - 8);
    const nextX = Math.max(8, Math.min(maxX, widgetStartX + dx));
    const nextY = Math.max(8, Math.min(maxY, widgetStartY + dy));
    el.widget.style.left = `${nextX}px`;
    el.widget.style.top = `${nextY}px`;
  }

  function onPointerUp(e) {
    if (!dragging || !el) return;
    dragging = false;
    el.widget.classList.remove('fp-dragging');
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (movedDistance >= 4) {
      const rect = el.widget.getBoundingClientRect();
      sendMsg({
        type: C.MSG.SETTINGS_UPDATE,
        patch: { position: { x: Math.round(rect.left), y: Math.round(rect.top) } }
      });
    }
  }

  function bindDomEvents() {
    el.petWrap.addEventListener('pointerdown', onPointerDown);
    el.petWrap.addEventListener('pointermove', onPointerMove);
    el.petWrap.addEventListener('pointerup', onPointerUp);
    el.minChip.addEventListener('pointerdown', onPointerDown);
    el.minChip.addEventListener('pointermove', onPointerMove);
    el.minChip.addEventListener('pointerup', (e) => {
      const wasClick = movedDistance < 4;
      onPointerUp(e);
      if (wasClick) {
        sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { minimized: false } });
      }
    });

    el.btnPlayPause.addEventListener('click', () => {
      if (!snapshot) return;
      if (snapshot.timer.status === 'running') sendMsg({ type: C.MSG.TIMER_PAUSE });
      else if (snapshot.timer.status === 'paused') sendMsg({ type: C.MSG.TIMER_RESUME });
      else sendMsg({ type: C.MSG.TIMER_START });
    });

    el.btnSkip.addEventListener('click', () => sendMsg({ type: C.MSG.TIMER_SKIP }));
    el.btnReset.addEventListener('click', () => sendMsg({ type: C.MSG.TIMER_RESET }));
    el.btnSessionPause.addEventListener('click', () => sendMsg({ type: C.MSG.SESSION_TOGGLE_PAUSE }));
    el.btnMute.addEventListener('click', () => {
      if (!snapshot) return;
      sendMsg({ type: C.MSG.AUDIO_UPDATE, patch: { globalMuted: !snapshot.audio.globalMuted } });
    });
    el.btnHudToggle.addEventListener('click', () => {
      if (!snapshot) return;
      sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { hudExpanded: !snapshot.settings.hudExpanded } });
    });
    el.btnMin.addEventListener('click', () => {
      sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { minimized: true } });
    });
    el.btnHide.addEventListener('click', () => {
      sendMsg({ type: C.MSG.SETTINGS_UPDATE, patch: { hidden: true } });
    });

    el.expelPause.addEventListener('click', () => sendMsg({ type: C.MSG.EXPEL_FORCE_PAUSE }));
    el.expelAllow.addEventListener('click', () => {
      const tabId = snapshot && snapshot.pendingExpel ? snapshot.pendingExpel.tabId : undefined;
      sendMsg({ type: C.MSG.EXPEL_ALLOW_TAB, tabId });
    });

    el.undoBtn.addEventListener('click', () => sendMsg({ type: C.MSG.UNDO_CLOSE }));
    el.undoClose.addEventListener('click', () => sendMsg({ type: C.MSG.UNDO_DISMISS }));
  }

  // ======== GLOBAL LISTENERS (CLEANLY REMOVED IN teardown) ========

  function onGlobalKeyDown(e) {
    if (tornDown || !isContextValid()) {
      teardown();
      return;
    }
    if (!snapshot || !snapshot.timer || !snapshot.settings || snapshot.settings.enabled === false) return;
    if (snapshot.timer.status !== 'running' || snapshot.timer.phase !== 'focus') return;
    if (snapshot.timer.sessionPaused || snapshot.pendingExpel) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.length > 1 && e.key !== 'Backspace' && e.key !== 'Enter' && e.key !== 'Space') return;

    const now = Date.now();
    typingFastUntil = now + 1300;
    if (now - lastTypingSentAt >= 260) {
      lastTypingSentAt = now;
      sendMsg({ type: C.MSG.USER_TYPING });
    }
    renderUI();
  }

  function onWindowResize() {
    applyPosition();
  }

  function onRuntimeMessage(message, sender, sendResponse) {
    if (tornDown || !isContextValid()) {
      teardown();
      return;
    }
    if (!message || !message.type) return;
    if (message.type === 'FP_PING') {
      sendResponse({ ok: true });
      return;
    }
    if (message.type === C.MSG.OVERLAY_TEARDOWN) {
      teardown();
      return;
    }
    if (message.type === C.MSG.STATE_UPDATED && message.snapshot) {
      snapshot = message.snapshot;
      if (snapshot.settings && snapshot.settings.enabled === false) {
        teardown();
        return;
      }
      renderUI();
    } else if (message.type === 'FP_TYPING_PULSE') {
      typingFastUntil = message.until || Date.now() + 1400;
      renderUI();
    } else if (message.type === C.MSG.PET_PREVIEW_STATE) {
      previewState = message.state;
      clearTimeout(previewTimeout);
      previewTimeout = setTimeout(() => {
        previewState = null;
        renderUI();
      }, 3200);
      renderUI();
    }
  }

  window.addEventListener('keydown', onGlobalKeyDown, { passive: true, capture: true });
  window.addEventListener('resize', onWindowResize);
  chrome.runtime.onMessage.addListener(onRuntimeMessage);

  // Heartbeat detects invalidated extension context (after reload/uninstall) & keeps rAF running
  let heartbeatInterval = setInterval(() => {
    if (!isContextValid()) {
      teardown();
      return;
    }
    if (snapshot && snapshot.timer && snapshot.timer.status === 'running') {
      startRafTick();
    }
  }, 1000);

  // Initial hydrate (fast, zero blocking before response arrives)
  (async () => {
    const res = await sendMsg({ type: C.MSG.CONTENT_READY });
    if (tornDown || !isContextValid()) {
      teardown();
      return;
    }
    if (res && res.snapshot) {
      snapshot = res.snapshot;
      if (snapshot.settings && snapshot.settings.enabled === false) {
        teardown();
        return;
      }
      renderUI();
    }
  })();
})();
