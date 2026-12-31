(function (root) {
  'use strict';

  function getAnimationCss() {
    return `
      .fp-pet-svg {
        display: block;
        width: 100%;
        height: 100%;
        overflow: visible;
        user-select: none;
        shape-rendering: geometricPrecision;
      }

      /* Origins for crisp articulated vector motion */
      .fp-root { transform-origin: 80px 134px; }
      .fp-head-grp { transform-origin: 80px 88px; }
      .fp-body-grp { transform-origin: 80px 128px; }
      .fp-tail-grp { transform-origin: 106px 116px; }
      .fp-ear-l { transform-origin: 54px 54px; }
      .fp-ear-r { transform-origin: 106px 54px; }
      .fp-wing-l { transform-origin: 50px 84px; }
      .fp-wing-r { transform-origin: 110px 84px; }
      .fp-eyes-grp { transform-origin: 80px 67px; }
      .fp-paw-l { transform-origin: 64px 124px; }
      .fp-paw-r { transform-origin: 96px 124px; }
      .fp-prop-steam path { transform-origin: center bottom; }
      .fp-aura { transform-origin: 80px 82px; }
      .fp-zzz text { transform-origin: center; }

      /* -------- IDLE -------- */
      .fp-state-idle .fp-root {
        animation: fp-idle-bob 3.2s ease-in-out infinite;
      }
      .fp-state-idle .fp-tail-grp {
        animation: fp-tail-sway 2.8s ease-in-out infinite;
      }
      .fp-state-idle .fp-eyes-open {
        animation: fp-blink 4.6s ease-in-out infinite;
        transform-origin: 80px 67px;
      }
      .fp-state-idle .fp-ear-l { animation: fp-ear-twitch-l 6s ease-in-out infinite; }
      .fp-state-idle .fp-ear-r { animation: fp-ear-twitch-r 7s ease-in-out infinite; }

      /* -------- FOCUS TYPING -------- */
      .fp-state-focus_typing .fp-root {
        animation: fp-focus-nod 0.55s ease-in-out infinite;
      }
      .fp-state-focus_typing .fp-head-grp {
        animation: fp-focus-scan 2.4s ease-in-out infinite;
      }
      .fp-state-focus_typing .fp-paw-l {
        animation: fp-type-l 0.24s steps(2, end) infinite;
      }
      .fp-state-focus_typing .fp-paw-r {
        animation: fp-type-r 0.24s steps(2, end) 0.12s infinite;
      }
      .fp-state-focus_typing .fp-laptop-glow {
        animation: fp-screen-pulse 1.6s ease-in-out infinite;
      }
      .fp-state-focus_typing .fp-tail-grp {
        animation: fp-tail-sway 1.7s ease-in-out infinite;
      }
      .fp-state-focus_typing .fp-type-spark {
        animation: fp-spark-pop 0.6s ease-out infinite;
      }

      /* Typing burst mode when user is actively typing */
      .fp-typing-fast .fp-paw-l { animation-duration: 0.13s !important; }
      .fp-typing-fast .fp-paw-r { animation-duration: 0.13s !important; }
      .fp-typing-fast .fp-root { animation-duration: 0.28s !important; }

      /* -------- COFFEE BREAK -------- */
      .fp-state-coffee_break .fp-root {
        animation: fp-chill-sway 3.6s ease-in-out infinite;
      }
      .fp-state-coffee_break .fp-mug-grp {
        animation: fp-mug-sip 3.6s ease-in-out infinite;
        transform-origin: 86px 112px;
      }
      .fp-state-coffee_break .fp-steam-1 { animation: fp-steam-rise 2.2s ease-out infinite; }
      .fp-state-coffee_break .fp-steam-2 { animation: fp-steam-rise 2.2s ease-out 0.7s infinite; }
      .fp-state-coffee_break .fp-steam-3 { animation: fp-steam-rise 2.2s ease-out 1.4s infinite; }

      /* -------- ANGRY EXPEL -------- */
      .fp-state-angry_expel .fp-root {
        animation: fp-angry-shake 0.18s linear infinite;
      }
      .fp-state-angry_expel .fp-head-grp {
        animation: fp-angry-throb 0.45s ease-in-out infinite;
      }
      .fp-state-angry_expel .fp-tail-grp {
        animation: fp-tail-angry 0.28s ease-in-out infinite;
      }
      .fp-state-angry_expel .fp-aura {
        animation: fp-aura-pulse 0.55s ease-in-out infinite;
      }
      .fp-state-angry_expel .fp-puff-l {
        animation: fp-puff-shoot-l 0.9s ease-out infinite;
      }
      .fp-state-angry_expel .fp-puff-r {
        animation: fp-puff-shoot-r 0.9s ease-out 0.45s infinite;
      }
      .fp-state-angry_expel .fp-expel-badge {
        animation: fp-badge-wave 0.36s ease-in-out infinite;
        transform-origin: 126px 40px;
      }
      .fp-state-angry_expel .fp-paw-l {
        animation: fp-angry-arm-l 0.28s ease-in-out infinite;
      }
      .fp-state-angry_expel .fp-paw-r {
        animation: fp-angry-arm-r 0.28s ease-in-out infinite;
      }

      /* -------- CELEBRATE -------- */
      .fp-state-celebrate .fp-root {
        animation: fp-celebrate-jump 0.62s cubic-bezier(0.36, 0.07, 0.19, 0.97) infinite;
      }
      .fp-state-celebrate .fp-tail-grp {
        animation: fp-tail-wag 0.26s ease-in-out infinite;
      }
      .fp-state-celebrate .fp-paw-l {
        animation: fp-cheer-arm-l 0.45s ease-in-out infinite;
      }
      .fp-state-celebrate .fp-paw-r {
        animation: fp-cheer-arm-r 0.45s ease-in-out infinite;
      }
      .fp-state-celebrate .fp-confetti-a { animation: fp-confetti-fall 1.6s ease-out infinite; }
      .fp-state-celebrate .fp-confetti-b { animation: fp-confetti-fall 1.8s ease-out 0.4s infinite; }
      .fp-state-celebrate .fp-confetti-c { animation: fp-confetti-fall 1.5s ease-out 0.8s infinite; }
      .fp-state-celebrate .fp-star-spin {
        animation: fp-star-twinkle 1s ease-in-out infinite;
        transform-origin: center;
      }

      /* -------- SLEEP -------- */
      .fp-state-sleep .fp-root {
        animation: fp-sleep-breathe 4.4s ease-in-out infinite;
      }
      .fp-state-sleep .fp-head-grp {
        transform: translateY(5px) rotate(6deg);
      }
      .fp-state-sleep .fp-z-1 { animation: fp-zzz-float 2.8s ease-out infinite; }
      .fp-state-sleep .fp-z-2 { animation: fp-zzz-float 2.8s ease-out 0.9s infinite; }
      .fp-state-sleep .fp-z-3 { animation: fp-zzz-float 2.8s ease-out 1.8s infinite; }

      /* -------- PAUSED -------- */
      .fp-state-paused .fp-root {
        filter: saturate(0.45) brightness(0.92);
        animation: fp-paused-float 4s ease-in-out infinite;
      }
      .fp-state-paused .fp-head-grp {
        transform: rotate(-5deg);
      }
      .fp-state-paused .fp-pause-badge {
        animation: fp-pause-pulse 2s ease-in-out infinite;
      }

      @keyframes fp-idle-bob {
        0%, 100% { transform: translateY(0) scaleY(1); }
        50% { transform: translateY(-2.5px) scaleY(1.025); }
      }
      @keyframes fp-tail-sway {
        0%, 100% { transform: rotate(-4deg); }
        50% { transform: rotate(9deg); }
      }
      @keyframes fp-tail-wag {
        0%, 100% { transform: rotate(-16deg); }
        50% { transform: rotate(18deg); }
      }
      @keyframes fp-tail-angry {
        0%, 100% { transform: rotate(-20deg); }
        50% { transform: rotate(22deg); }
      }
      @keyframes fp-blink {
        0%, 92%, 100% { transform: scaleY(1); }
        95% { transform: scaleY(0.1); }
      }
      @keyframes fp-ear-twitch-l {
        0%, 88%, 100% { transform: rotate(0deg); }
        91% { transform: rotate(-9deg); }
        94% { transform: rotate(3deg); }
      }
      @keyframes fp-ear-twitch-r {
        0%, 90%, 100% { transform: rotate(0deg); }
        93% { transform: rotate(10deg); }
        96% { transform: rotate(-2deg); }
      }
      @keyframes fp-focus-nod {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(2px) scaleY(0.985); }
      }
      @keyframes fp-focus-scan {
        0%, 100% { transform: translateY(2px) rotate(-1.5deg); }
        50% { transform: translateY(2.5px) rotate(1.5deg); }
      }
      @keyframes fp-type-l {
        0% { transform: translateY(-3px); }
        50% { transform: translateY(3px); }
      }
      @keyframes fp-type-r {
        0% { transform: translateY(3px); }
        50% { transform: translateY(-3px); }
      }
      @keyframes fp-screen-pulse {
        0%, 100% { opacity: 0.3; }
        50% { opacity: 0.65; }
      }
      @keyframes fp-spark-pop {
        0% { transform: translateY(0) scale(0.5); opacity: 0; }
        35% { opacity: 1; }
        100% { transform: translateY(-14px) scale(1.1); opacity: 0; }
      }
      @keyframes fp-chill-sway {
        0%, 100% { transform: rotate(-2deg) translateY(0); }
        50% { transform: rotate(2deg) translateY(-2px); }
      }
      @keyframes fp-mug-sip {
        0%, 60%, 100% { transform: translateY(0) rotate(0deg); }
        75%, 85% { transform: translateY(-9px) translateX(-4px) rotate(-12deg); }
      }
      @keyframes fp-steam-rise {
        0% { transform: translateY(0) scale(0.8); opacity: 0; }
        25% { opacity: 0.85; }
        100% { transform: translateY(-22px) translateX(3px) scale(1.25); opacity: 0; }
      }
      @keyframes fp-angry-shake {
        0% { transform: translate(-2.5px, 0) rotate(-1.8deg); }
        25% { transform: translate(2.5px, -1.5px) rotate(1.8deg); }
        50% { transform: translate(-2px, 1px) rotate(-1deg); }
        75% { transform: translate(2.5px, 0) rotate(1.5deg); }
        100% { transform: translate(-2.5px, 0) rotate(-1.8deg); }
      }
      @keyframes fp-angry-throb {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.06); }
      }
      @keyframes fp-aura-pulse {
        0%, 100% { transform: scale(0.95); opacity: 0.5; }
        50% { transform: scale(1.08); opacity: 0.9; }
      }
      @keyframes fp-puff-shoot-l {
        0% { transform: translate(0, 0) scale(0.5); opacity: 0.95; }
        100% { transform: translate(-20px, -18px) scale(1.3); opacity: 0; }
      }
      @keyframes fp-puff-shoot-r {
        0% { transform: translate(0, 0) scale(0.5); opacity: 0.95; }
        100% { transform: translate(20px, -18px) scale(1.3); opacity: 0; }
      }
      @keyframes fp-badge-wave {
        0%, 100% { transform: rotate(-10deg) scale(1); }
        50% { transform: rotate(10deg) scale(1.12); }
      }
      @keyframes fp-angry-arm-l {
        0%, 100% { transform: translateY(-6px) rotate(-25deg); }
        50% { transform: translateY(-14px) rotate(-40deg); }
      }
      @keyframes fp-angry-arm-r {
        0%, 100% { transform: translateY(-12px) rotate(35deg); }
        50% { transform: translateY(-4px) rotate(18deg); }
      }
      @keyframes fp-celebrate-jump {
        0%, 100% { transform: translateY(0) scaleY(0.95) scaleX(1.04); }
        45% { transform: translateY(-14px) scaleY(1.05) scaleX(0.96); }
        70% { transform: translateY(-2px) scaleY(0.99); }
      }
      @keyframes fp-cheer-arm-l {
        0%, 100% { transform: translateY(-8px) rotate(-25deg); }
        50% { transform: translateY(-16px) rotate(-45deg); }
      }
      @keyframes fp-cheer-arm-r {
        0%, 100% { transform: translateY(-16px) rotate(45deg); }
        50% { transform: translateY(-8px) rotate(25deg); }
      }
      @keyframes fp-confetti-fall {
        0% { transform: translateY(-12px) rotate(0deg); opacity: 0; }
        20% { opacity: 1; }
        100% { transform: translateY(34px) rotate(180deg); opacity: 0; }
      }
      @keyframes fp-star-twinkle {
        0%, 100% { transform: scale(0.8); opacity: 0.7; }
        50% { transform: scale(1.22); opacity: 1; }
      }
      @keyframes fp-sleep-breathe {
        0%, 100% { transform: translateY(2px) scale(1, 0.96); }
        50% { transform: translateY(0px) scale(1.03, 1.01); }
      }
      @keyframes fp-zzz-float {
        0% { transform: translate(0, 8px) scale(0.7); opacity: 0; }
        30% { opacity: 0.95; }
        100% { transform: translate(12px, -24px) scale(1.2); opacity: 0; }
      }
      @keyframes fp-paused-float {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(-2px); }
      }
      @keyframes fp-pause-pulse {
        0%, 100% { opacity: 0.85; transform: scale(1); }
        50% { opacity: 1; transform: scale(1.07); }
      }
      @media (prefers-reduced-motion: reduce) {
        .fp-pet-svg * { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; }
      }
    `;
  }

  function renderEyes(petId, state) {
    const isOwl = petId === 'owl';
    const isCapy = petId === 'capybara';
    const lx = isOwl ? 64 : isCapy ? 59 : 64;
    const rx = isOwl ? 96 : isCapy ? 97 : 96;
    const ey = isOwl ? 64 : isCapy ? 62 : 67;
    const r = isOwl ? 7 : petId === 'axolotl' ? 5.6 : 6.2;

    if (state === 'sleep') {
      return `
        <path d="M${lx - 6} ${ey} Q${lx} ${ey + 6} ${lx + 6} ${ey}" fill="none" stroke="#1e1b4b" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M${rx - 6} ${ey} Q${rx} ${ey + 6} ${rx + 6} ${ey}" fill="none" stroke="#1e1b4b" stroke-width="2.8" stroke-linecap="round"/>
      `;
    }

    if (state === 'celebrate') {
      return `
        <path d="M${lx - 6} ${ey + 2} Q${lx} ${ey - 7} ${lx + 6} ${ey + 2}" fill="none" stroke="#1e1b4b" stroke-width="3" stroke-linecap="round"/>
        <path d="M${rx - 6} ${ey + 2} Q${rx} ${ey - 7} ${rx + 6} ${ey + 2}" fill="none" stroke="#1e1b4b" stroke-width="3" stroke-linecap="round"/>
      `;
    }

    if (state === 'coffee_break') {
      return `
        <path d="M${lx - 6} ${ey + 1} Q${lx} ${ey - 4} ${lx + 6} ${ey + 1}" fill="none" stroke="#1e1b4b" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M${rx - 6} ${ey + 1} Q${rx} ${ey - 4} ${rx + 6} ${ey + 1}" fill="none" stroke="#1e1b4b" stroke-width="2.8" stroke-linecap="round"/>
      `;
    }

    if (state === 'angry_expel') {
      return `
        <circle cx="${lx}" cy="${ey + 1}" r="${r - 0.5}" fill="#1e1b4b"/>
        <circle cx="${rx}" cy="${ey + 1}" r="${r - 0.5}" fill="#1e1b4b"/>
        <circle cx="${lx}" cy="${ey + 1}" r="2.1" fill="#f87171"/>
        <circle cx="${rx}" cy="${ey + 1}" r="2.1" fill="#f87171"/>
        <path d="M${lx - 9} ${ey - 10} L${lx + 7} ${ey - 3}" stroke="#7f1d1d" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M${rx + 9} ${ey - 10} L${rx - 7} ${ey - 3}" stroke="#7f1d1d" stroke-width="3.6" stroke-linecap="round"/>
      `;
    }

    if (state === 'focus_typing') {
      return `
        <g class="fp-eyes-open">
          <circle cx="${lx}" cy="${ey + 2}" r="${r - 0.5}" fill="#1e1b4b"/>
          <circle cx="${rx}" cy="${ey + 2}" r="${r - 0.5}" fill="#1e1b4b"/>
          <circle cx="${lx - 2}" cy="${ey}" r="2.1" fill="#fff"/>
          <circle cx="${rx - 2}" cy="${ey}" r="2.1" fill="#fff"/>
        </g>
        <path d="M${lx - 7} ${ey - 7} L${lx + 6} ${ey - 4}" stroke="#1e1b4b" stroke-width="2.4" stroke-linecap="round" opacity="0.85"/>
        <path d="M${rx + 7} ${ey - 7} L${rx - 6} ${ey - 4}" stroke="#1e1b4b" stroke-width="2.4" stroke-linecap="round" opacity="0.85"/>
      `;
    }

    if (state === 'paused') {
      return `
        <circle cx="${lx}" cy="${ey}" r="${r - 0.8}" fill="#334155"/>
        <circle cx="${rx}" cy="${ey}" r="${r - 0.8}" fill="#334155"/>
        <circle cx="${lx - 1.5}" cy="${ey - 1.8}" r="1.8" fill="#e2e8f0"/>
        <circle cx="${rx - 1.5}" cy="${ey - 1.8}" r="1.8" fill="#e2e8f0"/>
      `;
    }

    // Idle default
    if (isCapy) {
      return `
        <g class="fp-eyes-open">
          <path d="M${lx - 5.5} ${ey} Q${lx} ${ey - 3.5} ${lx + 5.5} ${ey}" fill="none" stroke="#2c1810" stroke-width="3" stroke-linecap="round"/>
          <path d="M${rx - 5.5} ${ey} Q${rx} ${ey - 3.5} ${rx + 5.5} ${ey}" fill="none" stroke="#2c1810" stroke-width="3" stroke-linecap="round"/>
        </g>
      `;
    }
    return `
      <g class="fp-eyes-open">
        <circle cx="${lx}" cy="${ey}" r="${r}" fill="#1e1b4b"/>
        <circle cx="${rx}" cy="${ey}" r="${r}" fill="#1e1b4b"/>
        <circle cx="${lx - 2}" cy="${ey - 2.2}" r="2.2" fill="#fff"/>
        <circle cx="${rx - 2}" cy="${ey - 2.2}" r="2.2" fill="#fff"/>
      </g>
    `;
  }

  function renderMouthOverride(petId, state) {
    if (petId === 'owl') {
      return `<path d="M74 72 L86 72 L80 83 Z" fill="#f59e0b" stroke="#b45309" stroke-width="2" stroke-linejoin="round"/>`;
    }
    const y = petId === 'capybara' ? 82 : 80;
    const stroke = petId === 'axolotl' ? '#9d174d' : petId === 'capybara' ? '#2c1810' : '#334155';

    if (state === 'angry_expel') {
      return `<path d="M70 ${y + 3} Q80 ${y - 6} 90 ${y + 3} Z" fill="#7f1d1d" stroke="#450a0a" stroke-width="2" stroke-linejoin="round"/>
              <path d="M75 ${y + 1} L78 ${y - 1} L81 ${y + 1} L84 ${y - 1}" stroke="#fff" stroke-width="1.4" fill="none"/>`;
    }
    if (state === 'celebrate') {
      return `<path d="M71 ${y - 1} Q80 ${y + 12} 89 ${y - 1} Z" fill="#fb7185" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/>`;
    }
    if (state === 'sleep') {
      return `<ellipse cx="80" cy="${y + 2}" rx="4" ry="2.8" fill="#fb7185" opacity="0.65"/>`;
    }
    if (petId === 'axolotl') {
      return `<path d="M67 ${y - 1} Q78 ${y + 8} 89 ${y - 1}" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round"/>`;
    }
    if (petId === 'dog') {
      return `
        <ellipse cx="80" cy="75" rx="5.5" ry="3.8" fill="#1c1917"/>
        ${state !== 'focus_typing' ? `<path d="M77 83 Q80 91 83 83 Z" fill="#fb7185" stroke="#be123c" stroke-width="1.5"/>` : ''}
        <path d="M72 81 Q80 86 80 79 Q80 86 88 81" fill="none" stroke="#78350f" stroke-width="2.2" stroke-linecap="round"/>
      `;
    }
    if (petId === 'capybara') {
      return `
        <ellipse cx="70" cy="74" rx="3" ry="2.2" fill="#2c1810"/>
        <ellipse cx="86" cy="74" rx="3" ry="2.2" fill="#2c1810"/>
        <path d="M71 83 Q78 88 85 83" fill="none" stroke="#2c1810" stroke-width="2.2" stroke-linecap="round"/>
      `;
    }
    if (petId === 'raccoon') {
      return `
        <ellipse cx="80" cy="76" rx="5" ry="3.5" fill="#0f172a"/>
        <path d="M74 83 Q80 87 80 80 Q80 87 86 83" fill="none" stroke="#1e293b" stroke-width="2.2" stroke-linecap="round"/>
      `;
    }
    // cat
    return `
      <path d="M76 74 L84 74 L80 79 Z" fill="#fb7185"/>
      <path d="M73 81 Q80 86 80 79 Q80 86 87 81" fill="none" stroke="#4c1d95" stroke-width="2.2" stroke-linecap="round"/>
    `;
  }

  function renderPetBody(petId, state) {
    const eyes = renderEyes(petId, state);
    const mouth = renderMouthOverride(petId, state);

    switch (petId) {
      case 'owl':
        return `
          <g class="fp-body-grp">
            <path d="M64 134 L59 141 M68 135 L68 142 M72 134 L76 141" stroke="#f59e0b" stroke-width="3.4" stroke-linecap="round"/>
            <path d="M88 134 L84 141 M92 135 L92 142 M96 134 L101 141" stroke="#f59e0b" stroke-width="3.4" stroke-linecap="round"/>
            <path class="fp-paw-l fp-wing-l" d="M47 78 Q30 96 42 122 Q54 114 54 90 Z" fill="#475569" stroke="#1e293b" stroke-width="3" stroke-linejoin="round"/>
            <path class="fp-paw-r fp-wing-r" d="M113 78 Q130 96 118 122 Q106 114 106 90 Z" fill="#475569" stroke="#1e293b" stroke-width="3" stroke-linejoin="round"/>
            <ellipse cx="80" cy="92" rx="35" ry="44" fill="#64748b" stroke="#1e293b" stroke-width="3"/>
            <ellipse cx="80" cy="110" rx="22" ry="20" fill="#f1f5f9"/>
            <path d="M68 102 Q73 107 78 102 M82 102 Q87 107 92 102 M65 112 Q72 117 79 112 M81 112 Q88 117 95 112" fill="none" stroke="#94a3b8" stroke-width="2.1" stroke-linecap="round"/>
          </g>
          <g class="fp-head-grp">
            <path class="fp-ear-l" d="M46 47 L41 22 L64 38 Z" fill="#475569" stroke="#1e293b" stroke-width="3" stroke-linejoin="round"/>
            <path class="fp-ear-r" d="M114 47 L119 22 L96 38 Z" fill="#475569" stroke="#1e293b" stroke-width="3" stroke-linejoin="round"/>
            <ellipse cx="80" cy="66" rx="35" ry="29" fill="#64748b" stroke="#1e293b" stroke-width="3"/>
            <circle cx="64" cy="64" r="16.5" fill="#f8fafc" stroke="#334155" stroke-width="2.2"/>
            <circle cx="96" cy="64" r="16.5" fill="#f8fafc" stroke="#334155" stroke-width="2.2"/>
            <circle cx="64" cy="64" r="12.6" fill="none" stroke="#fbbf24" stroke-width="2.5"/>
            <circle cx="96" cy="64" r="12.6" fill="none" stroke="#fbbf24" stroke-width="2.5"/>
            <line x1="76.6" y1="64" x2="83.4" y2="64" stroke="#fbbf24" stroke-width="2.5"/>
            ${eyes}
            ${mouth}
          </g>
        `;

      case 'axolotl':
        return `
          <g class="fp-tail-grp">
            <path d="M108 118 Q138 116 142 96 Q128 96 106 104 Z" fill="#f9a8d4" stroke="#be185d" stroke-width="2.8" stroke-linejoin="round"/>
            <path d="M108 118 Q138 116 142 96 Q138 122 108 126 Z" fill="#f472b6" opacity="0.6"/>
          </g>
          <g class="fp-body-grp">
            <ellipse cx="78" cy="112" rx="31" ry="24" fill="#fbcfe8" stroke="#be185d" stroke-width="3"/>
            <ellipse cx="78" cy="116" rx="20" ry="15" fill="#fdf2f8"/>
            <ellipse class="fp-paw-l" cx="59" cy="131" rx="8.5" ry="5.5" fill="#f9a8d4" stroke="#be185d" stroke-width="2.5"/>
            <ellipse class="fp-paw-r" cx="96" cy="131" rx="8.5" ry="5.5" fill="#f9a8d4" stroke="#be185d" stroke-width="2.5"/>
          </g>
          <g class="fp-head-grp">
            <g class="fp-ear-l" stroke="#be185d" stroke-width="2.3" stroke-linecap="round">
              <path d="M44 58 Q25 46 21 53 Q27 64 43 66" fill="#fb7185"/>
              <path d="M41 69 Q19 67 18 76 Q25 82 42 78" fill="#f43f5e"/>
              <path d="M46 80 Q27 89 29 97 Q38 96 49 87" fill="#fb7185"/>
            </g>
            <g class="fp-ear-r" stroke="#be185d" stroke-width="2.3" stroke-linecap="round">
              <path d="M112 58 Q131 46 135 53 Q129 64 113 66" fill="#fb7185"/>
              <path d="M115 69 Q137 67 138 76 Q131 82 114 78" fill="#f43f5e"/>
              <path d="M110 80 Q129 89 127 97 Q118 96 107 87" fill="#fb7185"/>
            </g>
            <ellipse cx="78" cy="70" rx="38" ry="29" fill="#fbcfe8" stroke="#be185d" stroke-width="3"/>
            <ellipse cx="52" cy="76" rx="5.5" ry="3.2" fill="#f43f5e" opacity="0.45"/>
            <ellipse cx="104" cy="76" rx="5.5" ry="3.2" fill="#f43f5e" opacity="0.45"/>
            ${eyes}
            ${mouth}
          </g>
        `;

      case 'capybara':
        return `
          <g class="fp-body-grp">
            <ellipse cx="82" cy="112" rx="37" ry="25" fill="#b07d52" stroke="#5c3a21" stroke-width="3"/>
            <ellipse cx="82" cy="118" rx="23" ry="15" fill="#c99c72"/>
            <ellipse class="fp-paw-l" cx="61" cy="132" rx="9" ry="5.5" fill="#8b5e3c" stroke="#5c3a21" stroke-width="2.5"/>
            <ellipse class="fp-paw-r" cx="101" cy="132" rx="9" ry="5.5" fill="#8b5e3c" stroke="#5c3a21" stroke-width="2.5"/>
          </g>
          <g class="fp-head-grp">
            <ellipse class="fp-ear-l" cx="52" cy="46" rx="8" ry="9" fill="#8b5e3c" stroke="#5c3a21" stroke-width="2.8"/>
            <ellipse class="fp-ear-r" cx="104" cy="46" rx="8" ry="9" fill="#8b5e3c" stroke="#5c3a21" stroke-width="2.8"/>
            <rect x="40" y="42" width="76" height="54" rx="24" fill="#b07d52" stroke="#5c3a21" stroke-width="3"/>
            <ellipse cx="78" cy="79" rx="23" ry="15" fill="#8b5e3c" stroke="#5c3a21" stroke-width="2.2"/>
            <circle cx="78" cy="34" r="10.5" fill="#fb923c" stroke="#9a3412" stroke-width="2.3"/>
            <path d="M78 23.5 Q86 17 89 24 Q84 28 78 23.5 Z" fill="#22c55e" stroke="#166534" stroke-width="1.8"/>
            <ellipse cx="52" cy="74" rx="5" ry="2.8" fill="#fb7185" opacity="0.38"/>
            <ellipse cx="104" cy="74" rx="5" ry="2.8" fill="#fb7185" opacity="0.38"/>
            ${eyes}
            ${mouth}
          </g>
        `;

      case 'raccoon':
        return `
          <g class="fp-tail-grp">
            <path d="M106 118 Q138 112 138 82 Q138 68 126 70 Q114 72 114 90 Q114 102 100 108 Z" fill="#94a3b8" stroke="#1e293b" stroke-width="3" stroke-linejoin="round"/>
            <path d="M116 86 Q128 84 136 86" fill="none" stroke="#1e293b" stroke-width="6" stroke-linecap="round"/>
            <path d="M112 100 Q124 98 134 100" fill="none" stroke="#1e293b" stroke-width="6" stroke-linecap="round"/>
          </g>
          <g class="fp-body-grp">
            <ellipse cx="80" cy="112" rx="32" ry="25" fill="#94a3b8" stroke="#1e293b" stroke-width="3"/>
            <ellipse cx="80" cy="116" rx="19" ry="15" fill="#e2e8f0"/>
            <ellipse class="fp-paw-l" cx="63" cy="132" rx="8.5" ry="5.5" fill="#334155" stroke="#0f172a" stroke-width="2.5"/>
            <ellipse class="fp-paw-r" cx="97" cy="132" rx="8.5" ry="5.5" fill="#334155" stroke="#0f172a" stroke-width="2.5"/>
          </g>
          <g class="fp-head-grp">
            <g class="fp-ear-l">
              <path d="M46 56 L42 29 L67 44 Z" fill="#94a3b8" stroke="#1e293b" stroke-width="3" stroke-linejoin="round"/>
              <path d="M49 51 L47 36 L61 45 Z" fill="#f1f5f9"/>
            </g>
            <g class="fp-ear-r">
              <path d="M114 56 L118 29 L93 44 Z" fill="#94a3b8" stroke="#1e293b" stroke-width="3" stroke-linejoin="round"/>
              <path d="M111 51 L113 36 L99 45 Z" fill="#f1f5f9"/>
            </g>
            <ellipse cx="80" cy="68" rx="38" ry="29" fill="#cbd5e1" stroke="#1e293b" stroke-width="3"/>
            <path d="M46 66 Q58 52 74 62 Q80 65 86 62 Q102 52 114 66 Q109 80 94 78 Q84 76 80 71 Q76 76 66 78 Q51 80 46 66 Z" fill="#334155"/>
            <ellipse cx="80" cy="81" rx="16" ry="11" fill="#f8fafc"/>
            ${eyes}
            ${mouth}
          </g>
        `;

      case 'dog':
        return `
          <g class="fp-tail-grp">
            <path d="M107 115 Q134 110 130 88 Q126 78 118 82 Q115 86 119 94 Q118 103 103 106 Z" fill="#f59e0b" stroke="#78350f" stroke-width="3" stroke-linejoin="round"/>
          </g>
          <g class="fp-body-grp">
            <ellipse cx="80" cy="112" rx="31" ry="25" fill="#fbbf24" stroke="#78350f" stroke-width="3"/>
            <ellipse cx="80" cy="116" rx="19" ry="15" fill="#fef3c7"/>
            <path d="M52 94 Q80 105 108 94 L106 102 Q80 112 54 102 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="2.2"/>
            <circle cx="80" cy="107" r="4.8" fill="#fde047" stroke="#854d0e" stroke-width="1.8"/>
            <ellipse class="fp-paw-l" cx="64" cy="132" rx="9" ry="5.5" fill="#fef3c7" stroke="#78350f" stroke-width="2.5"/>
            <ellipse class="fp-paw-r" cx="96" cy="132" rx="9" ry="5.5" fill="#fef3c7" stroke="#78350f" stroke-width="2.5"/>
          </g>
          <g class="fp-head-grp">
            <g class="fp-ear-l">
              <path d="M48 56 L38 27 L67 44 Z" fill="#f59e0b" stroke="#78350f" stroke-width="3" stroke-linejoin="round"/>
              <path d="M49 51 L43 34 L61 45 Z" fill="#fde68a"/>
            </g>
            <g class="fp-ear-r">
              <path d="M112 56 L122 27 L93 44 Z" fill="#f59e0b" stroke="#78350f" stroke-width="3" stroke-linejoin="round"/>
              <path d="M111 51 L117 34 L99 45 Z" fill="#fde68a"/>
            </g>
            <ellipse cx="80" cy="68" rx="36" ry="30" fill="#fbbf24" stroke="#78350f" stroke-width="3"/>
            <path d="M49 74 Q64 70 80 78 Q96 70 111 74 Q108 96 80 96 Q52 96 49 74 Z" fill="#fef3c7"/>
            <ellipse cx="64" cy="53" rx="4" ry="2.5" fill="#fef3c7"/>
            <ellipse cx="96" cy="53" rx="4" ry="2.5" fill="#fef3c7"/>
            ${eyes}
            ${mouth}
          </g>
        `;

      case 'cat':
      default:
        return `
          <g class="fp-tail-grp">
            <path d="M108 118 Q138 114 134 86 Q131 74 123 78 Q119 80 122 89 Q124 102 104 106 Z" fill="#a78bfa" stroke="#4c1d95" stroke-width="3" stroke-linejoin="round"/>
          </g>
          <g class="fp-body-grp">
            <ellipse cx="80" cy="112" rx="32" ry="26" fill="#c4b5fd" stroke="#4c1d95" stroke-width="3"/>
            <ellipse cx="80" cy="116" rx="19" ry="16" fill="#ede9fe"/>
            <path d="M52 94 Q80 105 108 94 L106 103 Q80 113 54 103 Z" fill="#2dd4bf" stroke="#115e59" stroke-width="2.4" stroke-linejoin="round"/>
            <path d="M92 101 L100 116 L90 118 L85 103 Z" fill="#14b8a6" stroke="#115e59" stroke-width="2" stroke-linejoin="round"/>
            <ellipse class="fp-paw-l" cx="64" cy="132" rx="9" ry="5.5" fill="#ede9fe" stroke="#4c1d95" stroke-width="2.5"/>
            <ellipse class="fp-paw-r" cx="96" cy="132" rx="9" ry="5.5" fill="#ede9fe" stroke="#4c1d95" stroke-width="2.5"/>
          </g>
          <g class="fp-head-grp">
            <g class="fp-ear-l">
              <path d="M47 60 L40 26 L66 44 Z" fill="#c4b5fd" stroke="#4c1d95" stroke-width="3" stroke-linejoin="round"/>
              <path d="M49 52 L45 34 L60 45 Z" fill="#f9a8d4"/>
            </g>
            <g class="fp-ear-r">
              <path d="M113 60 L120 26 L94 44 Z" fill="#c4b5fd" stroke="#4c1d95" stroke-width="3" stroke-linejoin="round"/>
              <path d="M111 52 L115 34 L100 45 Z" fill="#f9a8d4"/>
            </g>
            <ellipse cx="80" cy="68" rx="36" ry="30" fill="#c4b5fd" stroke="#4c1d95" stroke-width="3"/>
            <path d="M72 40 Q80 46 88 40" fill="none" stroke="#7c3aed" stroke-width="3" stroke-linecap="round"/>
            <path d="M75 47 Q80 51 85 47" fill="none" stroke="#7c3aed" stroke-width="2.6" stroke-linecap="round"/>
            <ellipse cx="56" cy="77" rx="5.5" ry="3" fill="#f472b6" opacity="0.5"/>
            <ellipse cx="104" cy="77" rx="5.5" ry="3" fill="#f472b6" opacity="0.5"/>
            <path d="M40 72 L53 74 M38 79 L52 79 M120 72 L107 74 M122 79 L108 79" stroke="#4c1d95" stroke-width="1.9" stroke-linecap="round" opacity="0.65"/>
            ${eyes}
            ${mouth}
          </g>
        `;
    }
  }

  function renderStateProps(state) {
    switch (state) {
      case 'focus_typing':
        return `
          <g class="fp-laptop">
            <rect x="44" y="106" width="72" height="34" rx="5" fill="#1e293b" stroke="#6366f1" stroke-width="2.2"/>
            <rect class="fp-laptop-glow" x="49" y="110" width="62" height="22" rx="3" fill="#818cf8" opacity="0.35"/>
            <rect x="34" y="136" width="92" height="7" rx="3.5" fill="#475569" stroke="#0f172a" stroke-width="2"/>
            <circle cx="80" cy="122" r="4" fill="#2dd4bf"/>
            <circle class="fp-type-spark" cx="32" cy="108" r="2.6" fill="#2dd4bf"/>
            <circle class="fp-type-spark" cx="128" cy="102" r="2.3" fill="#a78bfa" style="animation-delay:0.3s"/>
          </g>
        `;

      case 'coffee_break':
        return `
          <g class="fp-mug-grp">
            <path d="M108 112 Q122 112 122 121 Q122 130 108 130" fill="none" stroke="#e2e8f0" stroke-width="3.6" stroke-linecap="round"/>
            <rect x="82" y="108" width="28" height="28" rx="6" fill="#f8fafc" stroke="#334155" stroke-width="2.5"/>
            <ellipse cx="96" cy="111" rx="11" ry="3.5" fill="#78350f"/>
            <path d="M88 122 Q96 126 104 122" fill="none" stroke="#2dd4bf" stroke-width="2.4" stroke-linecap="round"/>
            <g class="fp-prop-steam" fill="none" stroke="#e2e8f0" stroke-width="2.5" stroke-linecap="round" opacity="0.8">
              <path class="fp-steam-1" d="M89 102 Q85 95 90 89"/>
              <path class="fp-steam-2" d="M96 101 Q100 94 96 87"/>
              <path class="fp-steam-3" d="M103 102 Q107 95 102 89"/>
            </g>
          </g>
        `;

      case 'angry_expel':
        return `
          <g class="fp-aura-layer">
            <circle class="fp-puff-l" cx="34" cy="48" r="8" fill="#fca5a5"/>
            <circle class="fp-puff-r" cx="126" cy="48" r="8" fill="#fca5a5"/>
            <g class="fp-expel-badge">
              <circle cx="128" cy="36" r="15" fill="#ef4444" stroke="#7f1d1d" stroke-width="2.6"/>
              <path d="M122 30 L134 42 M134 30 L122 42" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/>
            </g>
          </g>
        `;

      case 'celebrate':
        return `
          <g class="fp-celebrate-fx">
            <rect class="fp-confetti-a" x="24" y="28" width="7" height="7" rx="1.5" fill="#fbbf24"/>
            <circle class="fp-confetti-b" cx="136" cy="30" r="4.5" fill="#2dd4bf"/>
            <rect class="fp-confetti-c" x="48" y="18" width="6" height="9" rx="1.5" fill="#f472b6"/>
            <circle class="fp-confetti-a" cx="114" cy="20" r="4" fill="#818cf8"/>
            <path class="fp-star-spin" d="M28 56 L31 62 L38 63 L33 67 L34 74 L28 70.5 L22 74 L23 67 L18 63 L25 62 Z" fill="#fde047"/>
            <path class="fp-star-spin" d="M132 54 L134.5 59 L140 59.5 L136 63 L137 68.5 L132 65.5 L127 68.5 L128 63 L124 59.5 L129.5 59 Z" fill="#34d399" style="animation-delay:0.4s"/>
          </g>
        `;

      case 'sleep':
        return `
          <g class="fp-zzz" font-family="system-ui, -apple-system, sans-serif" font-weight="800" fill="#a5b4fc">
            <text class="fp-z-1" x="108" y="54" font-size="14">z</text>
            <text class="fp-z-2" x="120" y="42" font-size="18">Z</text>
            <text class="fp-z-3" x="132" y="28" font-size="22">Z</text>
          </g>
        `;

      case 'paused':
        return `
          <g class="fp-pause-badge">
            <circle cx="128" cy="36" r="14" fill="#1e293b" stroke="#94a3b8" stroke-width="2.5"/>
            <rect x="122" y="29" width="4.2" height="14" rx="1.6" fill="#e2e8f0"/>
            <rect x="129.8" y="29" width="4.2" height="14" rx="1.6" fill="#e2e8f0"/>
          </g>
        `;

      case 'idle':
      default:
        return '';
    }
  }

  function renderBackdropAura(state) {
    if (state === 'angry_expel') {
      return `<circle class="fp-aura" cx="80" cy="84" r="64" fill="#ef4444" opacity="0.24"/>`;
    }
    if (state === 'celebrate') {
      return `<circle class="fp-aura" cx="80" cy="82" r="62" fill="#2dd4bf" opacity="0.16"/>`;
    }
    if (state === 'focus_typing') {
      return `<circle cx="80" cy="88" r="56" fill="#6366f1" opacity="0.13"/>`;
    }
    return '';
  }

  function renderPetSvg(petId, state, options) {
    const opts = options || {};
    const safePet = ['cat', 'owl', 'axolotl', 'capybara', 'raccoon', 'dog'].includes(petId)
      ? petId
      : 'cat';
    const safeState = [
      'idle',
      'focus_typing',
      'coffee_break',
      'angry_expel',
      'celebrate',
      'sleep',
      'paused'
    ].includes(state)
      ? state
      : 'idle';

    const fastClass = opts.typingFast ? 'fp-typing-fast' : '';
    const extraClass = opts.className || '';

    return `
      <svg class="fp-pet-svg fp-state-${safeState} ${fastClass} ${extraClass}"
           xmlns="http://www.w3.org/2000/svg"
           viewBox="0 0 160 160"
           role="img"
           aria-label="FocusPet ${safePet} ${safeState}">
        ${renderBackdropAura(safeState)}
        <ellipse cx="80" cy="141" rx="38" ry="8" fill="#0f172a" opacity="0.32"/>
        <g class="fp-root">
          ${renderPetBody(safePet, safeState)}
          ${renderStateProps(safeState)}
        </g>
      </svg>
    `.trim();
  }

  function derivePetState(snapshot, nowMs) {
    const now = nowMs || Date.now();
    if (!snapshot) return 'idle';
    if (snapshot.pendingExpel && snapshot.pendingExpel.expelAt > now - 1000) {
      return 'angry_expel';
    }
    const timer = snapshot.timer || {};
    if (timer.celebrateUntil && timer.celebrateUntil > now) {
      return 'celebrate';
    }
    if (timer.sessionPaused || timer.status === 'paused') {
      return 'paused';
    }
    if (timer.status === 'completed') {
      return 'celebrate';
    }
    if (timer.status === 'running') {
      return timer.phase === 'break' ? 'coffee_break' : 'focus_typing';
    }
    if (snapshot.settings && snapshot.settings.minimized) {
      return 'sleep';
    }
    return 'idle';
  }

  root.FocusPetRenderer = {
    getAnimationCss,
    renderPetSvg,
    derivePetState
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
