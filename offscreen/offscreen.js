(function () {
  'use strict';

  // Persistent MV3 Offscreen Web Audio API engine:
  // Only uses chrome.runtime messaging and standard Web Audio APIs.

  let ctx = null;
  let masterAmbientGain = null;
  let noiseBuffer = null;
  let brownBuffer = null;
  let pinkBuffer = null;

  const layers = {}; // id -> { gain, nodes, timers }
  let currentAudio = {
    globalMuted: false,
    autoMute: true,
    sfxEnabled: true,
    sfxVolume: 0.7,
    ducked: false,
    ambient: { rain: 0, forest: 0, cafe: 0, drone: 0, fireplace: 0 }
  };

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioCtx();
      masterAmbientGain = ctx.createGain();
      masterAmbientGain.gain.value = 1;
      masterAmbientGain.connect(ctx.destination);
      buildNoiseBuffers();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function buildNoiseBuffers() {
    const sampleRate = ctx.sampleRate;
    const len = sampleRate * 3; // 3s seamless loop buffers

    // White noise
    noiseBuffer = ctx.createBuffer(1, len, sampleRate);
    const wd = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;

    // Pink noise (Voss-McCartney approx)
    pinkBuffer = ctx.createBuffer(1, len, sampleRate);
    const pd = pinkBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.05;
      b6 = w * 0.115926;
    }

    // Brown noise
    brownBuffer = ctx.createBuffer(1, len, sampleRate);
    const bd = brownBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      bd[i] = (last + 0.02 * w) / 1.02;
      last = bd[i];
      bd[i] *= 0.25;
    }
  }

  function createLoopingNoise(buffer) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  function stopLayer(id) {
    const layer = layers[id];
    if (!layer) return;
    for (const t of layer.timers || []) clearInterval(t);
    for (const n of layer.nodes || []) {
      try {
        if (typeof n.stop === 'function') n.stop();
        n.disconnect();
      } catch {
        // Ignore already stopped nodes
      }
    }
    try {
      layer.gain.disconnect();
    } catch {
      // Ignore
    }
    delete layers[id];
  }

  function startLayer(id) {
    if (layers[id]) return layers[id];
    ensureContext();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(masterAmbientGain);
    const nodes = [];
    const timers = [];

    if (id === 'rain') {
      const src = createLoopingNoise(pinkBuffer);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 420;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3400;
      src.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      nodes.push(src, hp, lp);

      // Occasional soft droplet ping
      const dropletTimer = setInterval(() => {
        if (!layers.rain || currentAudio.globalMuted || currentAudio.ducked) return;
        const vol = (currentAudio.ambient.rain || 0) * 0.08;
        if (vol <= 0.002) return;
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'sine';
        const f = 900 + Math.random() * 1400;
        const t = ctx.currentTime;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.06);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(vol, t + 0.008);
        og.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
        osc.connect(og);
        og.connect(masterAmbientGain);
        osc.start(t);
        osc.stop(t + 0.08);
      }, 950);
      timers.push(dropletTimer);
    } else if (id === 'forest') {
      const src = createLoopingNoise(pinkBuffer);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 520;
      bp.Q.value = 0.7;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.12;
      lfoGain.gain.value = 210;
      lfo.connect(lfoGain);
      lfoGain.connect(bp.frequency);
      lfo.start();
      src.connect(bp);
      bp.connect(gain);
      nodes.push(src, bp, lfo, lfoGain);

      // Very gentle distant chirp
      const birdTimer = setInterval(() => {
        if (!layers.forest || currentAudio.globalMuted || currentAudio.ducked) return;
        if (Math.random() > 0.35) return;
        const vol = (currentAudio.ambient.forest || 0) * 0.04;
        if (vol <= 0.001) return;
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = 'sine';
        const t = ctx.currentTime;
        const base = 1850 + Math.random() * 650;
        osc.frequency.setValueAtTime(base, t);
        osc.frequency.linearRampToValueAtTime(base * 1.28, t + 0.09);
        osc.frequency.linearRampToValueAtTime(base * 1.05, t + 0.2);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(vol, t + 0.03);
        og.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        osc.connect(og);
        og.connect(masterAmbientGain);
        osc.start(t);
        osc.stop(t + 0.24);
      }, 3600);
      timers.push(birdTimer);
    } else if (id === 'cafe') {
      const src = createLoopingNoise(brownBuffer);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 680;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 110;
      src.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      nodes.push(src, hp, lp);
    } else if (id === 'drone') {
      // Warm soft alpha pad (A2 + E3 + A3 gentle detune)
      const freqs = [110, 164.81, 220];
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      lp.connect(gain);
      nodes.push(lp);

      for (const f of freqs) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = 0.085;
        osc.connect(og);
        og.connect(lp);
        osc.start();
        nodes.push(osc, og);
      }

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.08;
      lfoGain.gain.value = 110;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start();
      nodes.push(lfo, lfoGain);
    } else if (id === 'fireplace') {
      const src = createLoopingNoise(brownBuffer);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 340;
      src.connect(lp);
      lp.connect(gain);
      nodes.push(src, lp);

      // Gentle crackles
      const crackleTimer = setInterval(() => {
        if (!layers.fireplace || currentAudio.globalMuted || currentAudio.ducked) return;
        const vol = (currentAudio.ambient.fireplace || 0) * 0.14;
        if (vol <= 0.002 || Math.random() > 0.65) return;
        const click = createOneShotNoise(0.025);
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.value = 1400 + Math.random() * 2000;
        const cg = ctx.createGain();
        const t = ctx.currentTime;
        cg.gain.setValueAtTime(vol, t);
        cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
        click.connect(hp);
        hp.connect(cg);
        cg.connect(masterAmbientGain);
        click.start(t);
        click.stop(t + 0.03);
      }, 280);
      timers.push(crackleTimer);
    }

    layers[id] = { gain, nodes, timers };
    return layers[id];
  }

  function createOneShotNoise(durationSec) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = false;
    return src;
  }

  function applyAudioState(next) {
    if (!next) return;
    currentAudio = {
      ...currentAudio,
      ...next,
      ambient: { ...currentAudio.ambient, ...(next.ambient || {}) }
    };

    const anyActive = Object.values(currentAudio.ambient).some((v) => Number(v) > 0.005);
    if (!anyActive && !ctx) return;

    ensureContext();
    const now = ctx.currentTime;
    const isMuted = Boolean(currentAudio.globalMuted);
    const isDucked = Boolean(currentAudio.autoMute && currentAudio.ducked);
    const targetMaster = isMuted ? 0 : isDucked ? 0.06 : 1;
    masterAmbientGain.gain.cancelScheduledValues(now);
    masterAmbientGain.gain.setTargetAtTime(targetMaster, now, 0.18);

    const layerIds = ['rain', 'forest', 'cafe', 'drone', 'fireplace'];
    for (const id of layerIds) {
      const vol = Math.max(0, Math.min(1, Number(currentAudio.ambient[id] || 0)));
      if (vol <= 0.005) {
        if (layers[id]) {
          layers[id].gain.gain.setTargetAtTime(0, now, 0.08);
          setTimeout(() => {
            if ((currentAudio.ambient[id] || 0) <= 0.005) stopLayer(id);
          }, 260);
        }
      } else {
        const layer = startLayer(id);
        const scaled = id === 'rain' ? vol * 0.55 : id === 'cafe' ? vol * 0.65 : id === 'drone' ? vol * 0.5 : vol * 0.52;
        layer.gain.gain.cancelScheduledValues(now);
        layer.gain.gain.setTargetAtTime(scaled, now, 0.12);
      }
    }
  }

  function playTone(freq, startOffset, duration, type, volume, freqEnd) {
    const t = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  function playSfx(name) {
    if (currentAudio.globalMuted || !currentAudio.sfxEnabled) return;
    const v = Math.max(0.05, Math.min(1, Number(currentAudio.sfxVolume ?? 0.7)));
    ensureContext();
    const t = ctx.currentTime;

    switch (name) {
      case 'typing': {
        // Soft tactile mechanical key tick
        const click = createOneShotNoise(0.02);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1800 + Math.random() * 900;
        bp.Q.value = 2.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.09 * v, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
        click.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        click.start(t);
        click.stop(t + 0.026);
        break;
      }

      case 'coffee': {
        // Warm cozy sip + gentle ceramic clink
        playTone(320, 0, 0.14, 'sine', 0.09 * v, 620);
        playTone(1180, 0.18, 0.25, 'triangle', 0.08 * v, 1120);
        playTone(1760, 0.19, 0.22, 'sine', 0.05 * v);
        break;
      }

      case 'bell': {
        // Harmonic study bell chime
        playTone(587.33, 0, 1.1, 'sine', 0.16 * v);
        playTone(1174.66, 0, 0.8, 'sine', 0.09 * v);
        playTone(1760, 0.01, 0.5, 'triangle', 0.045 * v);
        playTone(880, 0.24, 1.1, 'sine', 0.12 * v);
        break;
      }

      case 'angry': {
        // Cartoon warning growl + alert chirp when forbidden tab detected
        playTone(190, 0, 0.22, 'sawtooth', 0.11 * v, 110);
        playTone(460, 0.08, 0.14, 'square', 0.06 * v, 310);
        playTone(460, 0.26, 0.14, 'square', 0.06 * v, 280);
        break;
      }

      case 'tick_warn': {
        // Subtle urgent countdown tick
        playTone(620, 0, 0.06, 'triangle', 0.075 * v, 480);
        break;
      }

      case 'expel': {
        // Whoosh + crisp pop on tab removal
        const src = createOneShotNoise(0.28);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1600, t);
        bp.frequency.exponentialRampToValueAtTime(220, t + 0.25);
        bp.Q.value = 1.6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.2 * v, t + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        src.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        src.start(t);
        src.stop(t + 0.29);
        playTone(300, 0.12, 0.14, 'sine', 0.12 * v, 120);
        break;
      }

      case 'celebrate': {
        // Bright ascending arpeggio
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, idx) => {
          playTone(n, idx * 0.09, 0.42, 'triangle', 0.12 * v);
        });
        break;
      }

      case 'undo': {
        // Soft rising blip when restoring closed tab
        playTone(420, 0, 0.12, 'sine', 0.11 * v, 760);
        playTone(640, 0.07, 0.16, 'triangle', 0.09 * v, 920);
        break;
      }

      default:
        break;
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !message.type) return;
    if (message.type === 'FP_OFFSCREEN_APPLY_AUDIO') {
      applyAudioState(message.audio);
      sendResponse({ ok: true });
      return true;
    }
    if (message.type === 'FP_OFFSCREEN_PLAY_SFX') {
      playSfx(message.sfx);
      sendResponse({ ok: true });
      return true;
    }
    if (message.type === 'FP_OFFSCREEN_PING') {
      sendResponse({ ok: true, state: ctx ? ctx.state : 'idle' });
      return true;
    }
  });
})();
