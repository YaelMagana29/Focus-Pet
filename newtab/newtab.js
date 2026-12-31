(function () {
  'use strict';

  const C = globalThis.FocusPetConstants;
  const R = globalThis.FocusPetRenderer;
  const U = globalThis.FocusPetUrlRules;

  const animStyle = document.createElement('style');
  animStyle.textContent = R.getAnimationCss();
  document.head.appendChild(animStyle);

  const $ = (id) => document.getElementById(id);
  let snapshot = null;
  let lastPetKey = '';

  function sendMsg(payload) {
    return chrome.runtime.sendMessage(payload).catch(() => null);
  }

  function formatMs(ms) {
    const clamped = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function escapeText(str) {
    return String(str || '').slice(0, 60);
  }

  function render() {
    if (!snapshot) return;
    const { settings, timer, tabRules } = snapshot;
    const isOff = settings.enabled === false;
    const state = isOff ? 'sleep' : R.derivePetState(snapshot, Date.now());
    const petKey = `${settings.petId}:${state}`;
    if (petKey !== lastPetKey) {
      lastPetKey = petKey;
      $('nt-pet').innerHTML = R.renderPetSvg(settings.petId, state);
    }

    const phaseEl = $('nt-phase');
    phaseEl.className = 'nt-phase';
    if (isOff) {
      phaseEl.textContent = 'Apagada';
      phaseEl.classList.add('is-off');
      $('nt-sub').textContent = 'Activa FocusPet desde el icono de la barra';
    } else if (timer.status === 'running') {
      phaseEl.textContent = timer.phase === 'break' ? 'Descanso' : 'Enfoque';
      if (timer.phase === 'break') phaseEl.classList.add('is-break');
      $('nt-sub').textContent = `Ciclo ${timer.currentCycle}/${timer.totalCycles}`;
    } else if (timer.status === 'paused') {
      phaseEl.textContent = 'Pausa';
      $('nt-sub').textContent = 'Temporizador en pausa';
    } else {
      phaseEl.textContent = 'Listo';
      $('nt-sub').textContent = 'Elige tus pestañas y enfócate';
    }

    const rem = timer.status === 'running' && timer.phaseEndsAt
      ? Math.max(0, timer.phaseEndsAt - Date.now())
      : Math.max(0, timer.remainingMs || 0);
    $('nt-timer').textContent = formatMs(rem);

    $('nt-play').textContent = timer.status === 'running' ? 'Pausar' : timer.status === 'paused' ? 'Reanudar' : 'Iniciar';
    $('nt-pause-session').textContent = timer.sessionPaused ? 'Reanudar bloqueo' : 'Pausar sesión';

    const wrap = $('nt-links-wrap');
    const links = $('nt-links');
    const entries = (tabRules && tabRules.allowedEntries) || [];
    if (tabRules && tabRules.active && entries.length > 0) {
      wrap.classList.remove('hidden');
      links.innerHTML = '';
      for (const entry of entries.slice(0, 8)) {
        if (!entry.url || !U.canInjectContentScript(entry.url)) continue;
        const a = document.createElement('a');
        a.className = 'nt-link';
        a.href = entry.url;
        a.textContent = escapeText(entry.host || entry.title);
        links.appendChild(a);
      }
    } else {
      wrap.classList.add('hidden');
    }
  }

  $('nt-play').addEventListener('click', () => {
    if (!snapshot) return;
    if (snapshot.settings.enabled === false) return;
    if (snapshot.timer.status === 'running') sendMsg({ type: C.MSG.TIMER_PAUSE });
    else if (snapshot.timer.status === 'paused') sendMsg({ type: C.MSG.TIMER_RESUME });
    else sendMsg({ type: C.MSG.TIMER_START });
  });
  $('nt-skip').addEventListener('click', () => sendMsg({ type: C.MSG.TIMER_SKIP }));
  $('nt-pause-session').addEventListener('click', () => sendMsg({ type: C.MSG.SESSION_TOGGLE_PAUSE }));

  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === C.MSG.STATE_UPDATED && message.snapshot) {
      snapshot = message.snapshot;
      render();
    }
  });

  setInterval(() => {
    if (snapshot && snapshot.timer.status === 'running') {
      const rem = snapshot.timer.phaseEndsAt ? Math.max(0, snapshot.timer.phaseEndsAt - Date.now()) : snapshot.timer.remainingMs;
      $('nt-timer').textContent = formatMs(rem || 0);
    }
  }, 500);

  (async () => {
    const res = await sendMsg({ type: C.MSG.GET_SNAPSHOT });
    if (res && res.snapshot) {
      snapshot = res.snapshot;
      render();
    }
  })();
})();
