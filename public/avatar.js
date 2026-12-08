'use strict';
/* SamAI avatars and 3D scene. Pure SVG + CSS 3D transforms, no libraries and no network.
   Everything here is built from static markup or from small integers, never from user text. */
const SamUI = (() => {
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COUNT = 20;
  const svg = str => { const d = new DOMParser().parseFromString(str, 'image/svg+xml'); return document.importNode(d.documentElement, true); };
  const el = (tag, cls, kids) => { const e = document.createElement(tag); if (cls) e.className = cls; (kids || []).forEach(k => e.append(k)); return e; };

  /* ---- shared gradients, defined once and referenced by every avatar ---- */
  function ensureDefs() {
    if (document.getElementById('sg-defs')) return;
    const d = svg(`<svg xmlns="http://www.w3.org/2000/svg" id="sg-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
      <radialGradient id="sg-head" cx=".34" cy=".26" r=".9"><stop offset="0" style="stop-color:var(--s1,#9ff5e8)"/><stop offset=".42" style="stop-color:var(--s2,#27b3a5)"/><stop offset="1" style="stop-color:var(--s3,#0a524c)"/></radialGradient>
      <radialGradient id="sg-ear" cx=".35" cy=".3" r=".9"><stop offset="0" style="stop-color:var(--s1,#7ee8da)"/><stop offset="1" style="stop-color:var(--s3,#0b5d56)"/></radialGradient>
      <radialGradient id="sg-hand" cx=".35" cy=".25" r=".95"><stop offset="0" stop-color="#fff"/><stop offset=".6" style="stop-color:var(--s1,#8fe3d6)"/><stop offset="1" style="stop-color:var(--s2,#2a9d90)"/></radialGradient>
      <linearGradient id="sg-visor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22384a"/><stop offset="1" stop-color="#070d14"/></linearGradient>
      <linearGradient id="sg-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <radialGradient id="sg-bulb" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="#ffcf7a"/><stop offset="1" stop-color="#f08c2e"/></radialGradient>
      <radialGradient id="sg-shade" cx=".3" cy=".22" r=".95"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></radialGradient>
      <radialGradient id="sg-face" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></radialGradient>
      <filter id="sg-glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <clipPath id="sg-clip"><circle cx="50" cy="50" r="50"/></clipPath>
    </defs></svg>`);
    document.body.prepend(d);
  }

  /* ---- pointer tracking: avatars look at the cursor, scenes parallax ---- */
  const tracked = new Set(); let mx = null, my = null, raf = 0, t0 = performance.now();
  addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; }, { passive: true });
  addEventListener('pointerleave', () => { mx = my = null; });
  function loop(now) {
    raf = 0;
    if (!tracked.size) return;
    if (!document.hidden) {
      for (const n of tracked) {
        if (!n.isConnected) { tracked.delete(n); continue; }
        const r = n.getBoundingClientRect(); if (!r.width) continue;
        let tx, ty;
        if (mx == null) { const t = (now - t0) / 1000; tx = Math.sin(t * .6) * .35; ty = Math.cos(t * .45) * .2; }
        else { tx = Math.max(-1, Math.min(1, (mx - (r.left + r.width / 2)) / (innerWidth * .45))); ty = Math.max(-1, Math.min(1, (my - (r.top + r.height / 2)) / (innerHeight * .45))); }
        const c = n._p || (n._p = { x: 0, y: 0 });
        c.x += (tx - c.x) * .1; c.y += (ty - c.y) * .1;
        n.style.setProperty('--px', c.x.toFixed(3)); n.style.setProperty('--py', c.y.toFixed(3));
      }
    }
    raf = requestAnimationFrame(loop);
  }
  function track(n) { if (reduce) return; tracked.add(n); if (!raf) raf = requestAnimationFrame(loop); }

  /* ---- Sam, the assistant: a 3D layered avatar ---- */
  const live = new Set();
  const BACK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" class="sl back" aria-hidden="true">
    <circle class="s-wave" cx="100" cy="108" r="78" fill="none" stroke="#5ff3e0" stroke-width="3"/><circle class="s-wave w2" cx="100" cy="108" r="78" fill="none" stroke="#5ff3e0" stroke-width="3"/>
    <g class="s-ant"><line x1="100" y1="42" x2="100" y2="20" stroke="#8fe3d6" stroke-width="5" stroke-linecap="round"/><circle class="s-bulb" cx="100" cy="15" r="8" fill="url(#sg-bulb)" filter="url(#sg-glow)"/></g>
    <circle cx="27" cy="108" r="15" fill="url(#sg-ear)"/><circle cx="173" cy="108" r="15" fill="url(#sg-ear)"/>
    <circle class="s-earglow" cx="27" cy="108" r="6" fill="#5ff3e0"/><circle class="s-earglow" cx="173" cy="108" r="6" fill="#5ff3e0"/></svg>`;
  const HEAD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" class="sl head" aria-hidden="true">
    <circle cx="100" cy="106" r="74" fill="url(#sg-head)"/><circle cx="100" cy="106" r="73" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="2"/>
    <ellipse cx="68" cy="56" rx="30" ry="13" transform="rotate(-28 68 56)" fill="url(#sg-gloss)"/></svg>`;
  const FACE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" class="sl face" aria-hidden="true">
    <rect x="38" y="80" width="124" height="68" rx="34" fill="url(#sg-visor)" stroke="#fff" stroke-opacity=".14" stroke-width="1.5"/>
    <path d="M52 92 Q100 74 148 92 Q100 84 52 92Z" fill="#fff" fill-opacity=".16"/>
    <g class="s-look">
      <g class="s-eyes"><g class="s-eye" filter="url(#sg-glow)"><ellipse cx="76" cy="108" rx="11" ry="14" fill="#5ff3e0"/><circle cx="72" cy="102" r="3.4" fill="#fff"/></g>
        <g class="s-eye" filter="url(#sg-glow)"><ellipse cx="124" cy="108" rx="11" ry="14" fill="#5ff3e0"/><circle cx="120" cy="102" r="3.4" fill="#fff"/></g></g>
      <g class="s-happy" filter="url(#sg-glow)" fill="none" stroke="#5ff3e0" stroke-width="5" stroke-linecap="round"><path d="M64 112 Q76 98 88 112"/><path d="M112 112 Q124 98 136 112"/></g>
    </g>
    <path class="s-smile" d="M88 132 Q100 141 112 132" stroke="#5ff3e0" stroke-width="4.5" stroke-linecap="round" fill="none"/>
    <line class="s-flat" x1="91" y1="134" x2="109" y2="134" stroke="#5ff3e0" stroke-width="4.5" stroke-linecap="round"/>
    <ellipse class="s-talk" cx="100" cy="134" rx="9" ry="6" fill="#5ff3e0"/>
    <circle class="s-cheek" cx="52" cy="128" r="7" fill="#ff8fb0"/><circle class="s-cheek" cx="148" cy="128" r="7" fill="#ff8fb0"/>
    <g class="s-dots" fill="#fff"><circle cx="146" cy="46" r="4"/><circle cx="158" cy="36" r="5"/><circle cx="173" cy="24" r="6.5"/></g></svg>`;
  const HAND = `<g class="s-hand"><ellipse cx="0" cy="0" rx="31" ry="25" fill="url(#sg-hand)"/><g fill="url(#sg-hand)" stroke="#2a9d90" stroke-opacity=".45" stroke-width="1.2"><rect x="-26" y="-44" width="13" height="30" rx="6.5"/><rect x="-10" y="-50" width="13" height="34" rx="6.5"/><rect x="6" y="-48" width="13" height="32" rx="6.5"/><rect x="21" y="-40" width="12" height="26" rx="6"/></g></g>`;
  const HANDS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" class="sl hands" aria-hidden="true"><g transform="translate(70 270)">${HAND}</g><g transform="translate(130 270) scale(-1 1)">${HAND}</g></svg>`;
  const MINI = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" aria-hidden="true">
    <circle cx="27" cy="108" r="15" fill="url(#sg-ear)"/><circle cx="173" cy="108" r="15" fill="url(#sg-ear)"/>
    <line x1="100" y1="42" x2="100" y2="22" stroke="#8fe3d6" stroke-width="7" stroke-linecap="round"/><circle cx="100" cy="16" r="10" fill="url(#sg-bulb)"/>
    <circle cx="100" cy="106" r="74" fill="url(#sg-head)"/><ellipse cx="68" cy="56" rx="30" ry="13" transform="rotate(-28 68 56)" fill="url(#sg-gloss)"/>
    <rect x="38" y="80" width="124" height="68" rx="34" fill="url(#sg-visor)"/>
    <ellipse cx="76" cy="108" rx="11" ry="14" fill="#5ff3e0"/><ellipse cx="124" cy="108" rx="11" ry="14" fill="#5ff3e0"/>
    <path d="M88 132 Q100 141 112 132" stroke="#5ff3e0" stroke-width="5" stroke-linecap="round" fill="none"/></svg>`;

  /** Full 3D Sam. size in px. Returns an element with .setState(name). Registered so samState() reaches it. */
  function sam(size = 160) {
    ensureDefs();
    const root = el('div', 'sam3d', [
      el('div', 'gnd'),
      el('div', 'tilt', [el('div', 'float', [svg(BACK), svg(HEAD), svg(FACE), svg(HANDS)])]),
    ]);
    root.style.setProperty('--s', size + 'px'); root.dataset.state = 'idle'; root.setAttribute('role', 'img'); root.setAttribute('aria-label', 'Sam, your assistant');
    let timer = 0;
    root.setState = (s, ms) => { clearTimeout(timer); root.dataset.state = s; if (ms) timer = setTimeout(() => { root.dataset.state = 'idle'; }, ms); };
    live.add(root); track(root);
    return root;
  }
  /** Small flat Sam for chat bubbles. */
  function samMini(size = 34) { ensureDefs(); const e = el('span', 'sam-mini'); e.style.setProperty('--s', size + 'px'); e.append(svg(MINI)); return e; }
  /** Set the state of every live Sam on screen: idle | thinking | speaking | listening | happy | no | hide */
  function samState(s, ms) { for (const n of live) { if (!n.isConnected) { live.delete(n); continue; } n.setState(s, ms); } }

  /* ---- user avatars: 12 presets, drawn procedurally with soft 3D shading ---- */
  const P = [
    ['#7ee0d3', '#f1c7a0', '#3b2a20', 'short', '#2f6f68', ''], ['#ffd29a', '#8d5a3b', '#161212', 'curly', '#c4561c', 'glasses'],
    ['#c3b6ff', '#f6d6b8', '#d9a441', 'long', '#5a46c8', ''], ['#ffb3c7', '#5e3a26', '#0f0c0c', 'bun', '#b8326a', ''],
    ['#a8d8ff', '#e8b890', '#7a3b1d', 'short', '#2d6cb8', 'phones'], ['#d6f5a3', '#c68a5d', '#2a2a2a', 'buzz', '#4c8a22', 'glasses'],
    ['#ffe08a', '#f4cfae', '#b3401f', 'long', '#c89200', ''], ['#9ad9c1', '#a06a45', '#1b1410', 'curly', '#1f7a5a', 'phones'],
    ['#f5b8f0', '#fbdcc2', '#6b3fa0', 'bun', '#a64ca0', ''], ['#b0c4ff', '#d9a077', '#3a2d25', 'short', '#3f51b5', 'glasses'],
    ['#ffc9a8', '#7a4a30', '#0d0d0d', 'buzz', '#d1623a', ''], ['#c6e8ff', '#f0c3a0', '#e8e2d6', 'long', '#3b8fb8', 'phones'],
  ];
  const FRONT = {
    short: h => `<path d="M26 47 Q24 20 50 19 Q76 20 74 47 Q67 33 50 32 Q33 33 26 47Z" fill="${h}"/>`,
    long: h => `<path d="M26 50 Q24 20 50 19 Q76 20 74 50 Q68 33 50 32 Q32 33 26 50Z" fill="${h}"/>`,
    bun: h => `<path d="M27 46 Q26 22 50 21 Q74 22 73 46 Q66 34 50 33 Q34 34 27 46Z" fill="${h}"/>`,
    buzz: h => `<path d="M28 42 Q30 24 50 23 Q70 24 72 42 Q60 33 50 33 Q40 33 28 42Z" fill="${h}" fill-opacity=".82"/>`,
    curly: h => `<g fill="${h}"><circle cx="31" cy="34" r="10"/><circle cx="42" cy="26" r="11"/><circle cx="55" cy="25" r="11"/><circle cx="67" cy="32" r="10"/><circle cx="72" cy="43" r="7"/><circle cx="28" cy="44" r="7"/></g>`,
  };
  const BACKH = {
    long: h => `<path d="M23 54 Q20 20 50 18 Q80 20 77 54 L82 90 Q50 98 18 90Z" fill="${h}"/>`,
    bun: h => `<circle cx="50" cy="14" r="11" fill="${h}"/>`,
  };
  function avatarSvg(i, shell) {
    const [bg, skin, hair, style, shirt, acc] = P[((i % COUNT) + COUNT) % COUNT];
    const acs = acc === 'glasses'
      ? `<g fill="#fff" fill-opacity=".14" stroke="#1d1d1d" stroke-width="1.7"><circle cx="41" cy="50" r="7.5"/><circle cx="59" cy="50" r="7.5"/></g><path d="M48.5 50 H51.5" stroke="#1d1d1d" stroke-width="1.7"/>`
      : acc === 'phones'
        ? `<path d="M26 50 Q25 21 50 21 Q75 21 74 50" fill="none" stroke="#2b2f36" stroke-width="4.5" stroke-linecap="round"/><rect x="20" y="45" width="9" height="16" rx="4" fill="#2b2f36"/><rect x="71" y="45" width="9" height="16" rx="4" fill="#2b2f36"/><rect x="22" y="48" width="3" height="10" rx="1.5" fill="#5ff3e0"/><rect x="75" y="48" width="3" height="10" rx="1.5" fill="#5ff3e0"/>`
        : '';
    return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" class="${shell}" aria-hidden="true"><g clip-path="url(#sg-clip)">
      <rect width="100" height="100" fill="${bg}"/>
      ${BACKH[style] ? BACKH[style](hair) : ''}
      <path d="M10 104 Q12 74 50 72 Q88 74 90 104Z" fill="${shirt}"/><path d="M38 73 Q50 84 62 73" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="2"/>
      <rect x="43" y="60" width="14" height="17" rx="6" fill="${skin}"/><ellipse cx="50" cy="68" rx="9" ry="4" fill="#000" fill-opacity=".14"/>
      <circle cx="27" cy="53" r="5" fill="${skin}"/><circle cx="73" cy="53" r="5" fill="${skin}"/>
      <ellipse cx="50" cy="48" rx="23" ry="26" fill="${skin}"/><ellipse cx="50" cy="48" rx="23" ry="26" fill="url(#sg-face)"/>
      ${FRONT[style](hair)}
      <path d="M36 43 Q41 41 46 43 M54 43 Q59 41 64 43" stroke="${hair}" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <circle cx="41" cy="50" r="2.7" fill="#1b1b1b"/><circle cx="59" cy="50" r="2.7" fill="#1b1b1b"/><circle cx="42" cy="49" r=".9" fill="#fff"/><circle cx="60" cy="49" r=".9" fill="#fff"/>
      <path d="M50 52 Q53 57 49 58" stroke="#000" stroke-opacity=".25" stroke-width="1.4" fill="none" stroke-linecap="round"/>
      <path d="M43 63 Q50 69 57 63" stroke="#8a3b3b" stroke-width="2.1" fill="none" stroke-linecap="round"/>
      <circle cx="35" cy="60" r="4.2" fill="#ff6b6b" fill-opacity=".16"/><circle cx="65" cy="60" r="4.2" fill="#ff6b6b" fill-opacity=".16"/>
      ${acs}
      <rect width="100" height="100" fill="url(#sg-shade)"/></g></svg>`);
  }

  /* ---- creature avatars (indexes 12-19) ---- */
  const eyes2 = (y = 54, dx = 13, r = 3.3) => `<g><circle cx="${50 - dx}" cy="${y}" r="${r}" fill="#231815"/><circle cx="${50 + dx}" cy="${y}" r="${r}" fill="#231815"/><circle cx="${50 - dx + 1.1}" cy="${y - 1.1}" r="1" fill="#fff"/><circle cx="${50 + dx + 1.1}" cy="${y - 1.1}" r="1" fill="#fff"/></g>`;
  const CREATURES = [
    ['#ffe2c2', `<path d="M20 40 L27 8 L47 28Z" fill="#e8742a"/><path d="M80 40 L73 8 L53 28Z" fill="#e8742a"/><path d="M27 32 L29 17 L40 28Z" fill="#3b2418"/><path d="M73 32 L71 17 L60 28Z" fill="#3b2418"/>
      <path d="M12 48 Q50 14 88 48 Q82 88 50 93 Q18 88 12 48Z" fill="#ef8a3a"/><path d="M12 50 Q30 58 50 80 Q30 88 22 72Z" fill="#fff7ee"/><path d="M88 50 Q70 58 50 80 Q70 88 78 72Z" fill="#fff7ee"/>${eyes2(56, 14)}<ellipse cx="50" cy="78" rx="5.5" ry="4" fill="#2a1a14"/><path d="M45 85 Q50 89 55 85" stroke="#2a1a14" stroke-width="1.8" fill="none" stroke-linecap="round"/>`],
    ['#cfd8ff', `<path d="M19 42 L22 10 L45 27Z" fill="#8b95a3"/><path d="M81 42 L78 10 L55 27Z" fill="#8b95a3"/><path d="M24 34 L25 19 L37 28Z" fill="#f4a6b9"/><path d="M76 34 L75 19 L63 28Z" fill="#f4a6b9"/>
      <ellipse cx="50" cy="58" rx="35" ry="31" fill="#a5afbc"/><path d="M42 28 L44 38 M50 26 L50 38 M58 28 L56 38" stroke="#6d7684" stroke-width="3" stroke-linecap="round"/><ellipse cx="50" cy="68" rx="14" ry="10" fill="#e9edf2"/>
      <ellipse cx="36" cy="54" rx="5" ry="6" fill="#c6e86a"/><ellipse cx="64" cy="54" rx="5" ry="6" fill="#c6e86a"/><ellipse cx="36" cy="54" rx="1.5" ry="5" fill="#231815"/><ellipse cx="64" cy="54" rx="1.5" ry="5" fill="#231815"/>
      <path d="M47 64 L53 64 L50 68Z" fill="#f08aa6"/><path d="M50 68 Q46 73 42 70 M50 68 Q54 73 58 70" stroke="#6d7684" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M30 66 L12 62 M30 70 L12 72 M70 66 L88 62 M70 70 L88 72" stroke="#fff" stroke-opacity=".8" stroke-width="1.2"/>`],
    ['#c9f0d8', `<circle cx="20" cy="28" r="12" fill="#222"/><circle cx="80" cy="28" r="12" fill="#222"/><ellipse cx="50" cy="56" rx="35" ry="32" fill="#fbfbfb"/>
      <ellipse cx="35" cy="52" rx="8.5" ry="11" transform="rotate(20 35 52)" fill="#222"/><ellipse cx="65" cy="52" rx="8.5" ry="11" transform="rotate(-20 65 52)" fill="#222"/>
      <circle cx="36" cy="52" r="3.2" fill="#fff"/><circle cx="64" cy="52" r="3.2" fill="#fff"/><circle cx="36.8" cy="52.4" r="1.6" fill="#222"/><circle cx="63.2" cy="52.4" r="1.6" fill="#222"/>
      <ellipse cx="50" cy="66" rx="5" ry="3.6" fill="#222"/><path d="M44 72 Q50 78 56 72" stroke="#222" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="28" cy="68" r="4.5" fill="#ff9bb0" fill-opacity=".5"/><circle cx="72" cy="68" r="4.5" fill="#ff9bb0" fill-opacity=".5"/>`],
    ['#e6d5ff', `<path d="M18 44 L14 14 L38 26Z" fill="#6f4e37"/><path d="M82 44 L86 14 L62 26Z" fill="#6f4e37"/><path d="M16 38 Q18 14 50 18 Q82 14 84 38 L86 76 Q50 98 14 76Z" fill="#8d6a4a"/>
      <ellipse cx="50" cy="72" rx="20" ry="16" fill="#d9bf9a"/><path d="M42 68 q4 4 8 0 M50 68 q4 4 8 0 M46 76 q4 4 8 0" stroke="#a98a62" stroke-width="1.6" fill="none"/>
      <circle cx="33" cy="46" r="15" fill="#fff6e0"/><circle cx="67" cy="46" r="15" fill="#fff6e0"/><circle cx="33" cy="46" r="8.5" fill="#f5b524"/><circle cx="67" cy="46" r="8.5" fill="#f5b524"/><circle cx="34" cy="46" r="4.4" fill="#231815"/><circle cx="66" cy="46" r="4.4" fill="#231815"/><circle cx="35.6" cy="44.4" r="1.4" fill="#fff"/><circle cx="67.6" cy="44.4" r="1.4" fill="#fff"/>
      <path d="M50 52 L44 60 L50 68 L56 60Z" fill="#f08c2e"/>`],
    ['#bff0e8', `<path d="M50 6 Q64 2 66 14" stroke="#4aa86a" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="66" cy="14" r="4.5" fill="#ffd24a"/><path d="M50 14 Q92 18 84 58 Q76 90 50 93 Q24 90 16 58 Q8 18 50 14Z" fill="#7ed67a"/>
      <ellipse cx="34" cy="52" rx="12" ry="16" transform="rotate(-24 34 52)" fill="#14201a"/><ellipse cx="66" cy="52" rx="12" ry="16" transform="rotate(24 66 52)" fill="#14201a"/><ellipse cx="31" cy="46" rx="3.6" ry="5" transform="rotate(-24 31 46)" fill="#fff" fill-opacity=".85"/><ellipse cx="69" cy="46" rx="3.6" ry="5" transform="rotate(24 69 46)" fill="#fff" fill-opacity=".85"/>
      <circle cx="47" cy="72" r="1.2" fill="#2c6b3d"/><circle cx="53" cy="72" r="1.2" fill="#2c6b3d"/><path d="M42 80 Q50 85 58 80" stroke="#2c6b3d" stroke-width="2" fill="none" stroke-linecap="round"/>`],
    ['#ffe3ec', `<ellipse cx="36" cy="22" rx="9" ry="24" transform="rotate(-8 36 22)" fill="#f7f1ea"/><ellipse cx="64" cy="22" rx="9" ry="24" transform="rotate(8 64 22)" fill="#f7f1ea"/><ellipse cx="36" cy="24" rx="4.4" ry="17" transform="rotate(-8 36 24)" fill="#f7b2c6"/><ellipse cx="64" cy="24" rx="4.4" ry="17" transform="rotate(8 64 24)" fill="#f7b2c6"/>
      <ellipse cx="50" cy="64" rx="30" ry="28" fill="#f7f1ea"/>${eyes2(60, 12, 3.4)}<path d="M47 68 L53 68 L50 72Z" fill="#f08aa6"/><path d="M50 72 L50 75 M50 75 Q46 79 43 76 M50 75 Q54 79 57 76" stroke="#b9a99a" stroke-width="1.6" fill="none" stroke-linecap="round"/><rect x="47" y="76" width="6" height="7" rx="1.5" fill="#fff" stroke="#d9cfc4" stroke-width=".8"/><circle cx="31" cy="70" r="4.6" fill="#ff9bb0" fill-opacity=".45"/><circle cx="69" cy="70" r="4.6" fill="#ff9bb0" fill-opacity=".45"/>`],
    ['#fff1b8', `<path d="M30 28 L36 12 L42 26Z M44 24 L50 8 L56 24Z M58 26 L64 12 L70 28Z" fill="#f08c2e"/><ellipse cx="50" cy="58" rx="36" ry="32" fill="#69c27a"/><ellipse cx="50" cy="74" rx="24" ry="14" fill="#a8e2a8"/>
      <circle cx="35" cy="50" r="7" fill="#fff6c8"/><circle cx="65" cy="50" r="7" fill="#fff6c8"/><circle cx="36" cy="50.5" r="3.6" fill="#231815"/><circle cx="64" cy="50.5" r="3.6" fill="#231815"/><circle cx="37.2" cy="49" r="1.1" fill="#fff"/><circle cx="65.2" cy="49" r="1.1" fill="#fff"/>
      <circle cx="43" cy="68" r="1.8" fill="#3f8a50"/><circle cx="57" cy="68" r="1.8" fill="#3f8a50"/><path d="M36 78 Q50 88 64 78" stroke="#3f8a50" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M42 82 l2 4 2-3 M54 83 l2 3 2-4" fill="#fff" stroke="#fff"/>`],
    ['#d4f4ff', `<ellipse cx="50" cy="62" rx="38" ry="28" fill="#79c95f"/><circle cx="30" cy="34" r="15" fill="#79c95f"/><circle cx="70" cy="34" r="15" fill="#79c95f"/><circle cx="30" cy="34" r="10.5" fill="#fff"/><circle cx="70" cy="34" r="10.5" fill="#fff"/><circle cx="31" cy="35" r="5.4" fill="#231815"/><circle cx="69" cy="35" r="5.4" fill="#231815"/><circle cx="32.6" cy="33" r="1.7" fill="#fff"/><circle cx="70.6" cy="33" r="1.7" fill="#fff"/>
      <circle cx="44" cy="58" r="1.6" fill="#3d7a2b"/><circle cx="56" cy="58" r="1.6" fill="#3d7a2b"/><path d="M24 68 Q50 90 76 68" stroke="#3d7a2b" stroke-width="2.6" fill="none" stroke-linecap="round"/><circle cx="22" cy="70" r="5" fill="#ff9bb0" fill-opacity=".5"/><circle cx="78" cy="70" r="5" fill="#ff9bb0" fill-opacity=".5"/>`],
  ];
  function creatureSvg(i, shell) {
    const [bg, art] = CREATURES[i - 12];
    return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" class="${shell}" aria-hidden="true"><g clip-path="url(#sg-clip)"><rect width="100" height="100" fill="${bg}"/>${art}<rect width="100" height="100" fill="url(#sg-shade)"/></g></svg>`);
  }
  /** User avatar element at size px; idx is a preset number. */
  function user(idx, size = 36) { ensureDefs(); const e = el('span', 'uav'); e.style.setProperty('--s', size + 'px'); e.append(idx >= 12 ? creatureSvg(idx, 'uav-svg') : avatarSvg(idx, 'uav-svg')); return e; }
  /** Stable default avatar for a person who has not picked one. */
  function defaultIdx(seed) { let hsh = 7; for (const c of String(seed || 'x')) hsh = (hsh * 31 + c.charCodeAt(0)) >>> 0; return hsh % COUNT; }
  const idxOf = u => (u && Number.isInteger(u.avatar) && u.avatar >= 0 && u.avatar < COUNT) ? u.avatar : defaultIdx(u && (u.name || u.email));

  /** A row of selectable avatars. onPick(idx) fires on choice. */
  function picker(selected, onPick, size = 44) {
    ensureDefs();
    const wrap = el('div', 'avpick'); wrap.setAttribute('role', 'radiogroup'); wrap.setAttribute('aria-label', 'Choose an avatar');
    const btns = [];
    for (let i = 0; i < COUNT; i++) {
      const b = el('button', 'avbtn'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', 'Avatar ' + (i + 1)); b.append(user(i, size));
      b.addEventListener('click', () => { btns.forEach((x, j) => x.setAttribute('aria-checked', j === i ? 'true' : 'false')); onPick(i); });
      b.setAttribute('aria-checked', i === selected ? 'true' : 'false'); btns.push(b); wrap.append(b);
    }
    return wrap;
  }

  /* ---- the sign-in scene: Sam in the middle of floating glass cards ---- */
  function scene(samEl, copy) {
    ensureDefs();
    const card = (cls, title, lines) => el('div', 'sc-pos ' + cls, [el('div', 'sc-card', [el('b', '', [title]), ...lines.map(l => { const p = el('span', ''); p.textContent = l; return p; })])]);
    const orb = (cls, idx) => el('div', 'sc-pos ' + cls, [el('div', 'sc-orb', [user(idx, 54)])]);
    const world = el('div', 'sc-world', [
      el('div', 'sc-pos sc-sam', [samEl]),
      card('c1', 'Today', ['✓  Call the dentist', '○  Send the Q3 report', '○  Book flights']),
      card('c2', 'Reminder', ['6:00 PM · Call mom']),
      card('c3', 'Draft ready', ['To Priya · Q3 report']),
      card('c4', 'Calendar', ['Team sync · 3:00 PM']),
      orb('o1', 3), orb('o2', 8), orb('o3', 1),
    ]);
    const root = el('section', 'brand scene', [el('div', 'sc-glow g1'), el('div', 'sc-glow g2'), el('div', 'sc-floor'), world, copy]);
    track(root);
    return root;
  }


  /* ---- Sam's colour looks ---- */
  const LOOKS = [
    { name: 'Teal', s: ['#9ff5e8', '#27b3a5', '#0a524c'], glow: '#5ff3e0' }, { name: 'Violet', s: ['#d8cdff', '#7a63e8', '#2f2182'], glow: '#c9bdff' },
    { name: 'Sunset', s: ['#ffdcae', '#f08c47', '#8a3412'], glow: '#ffe08a' }, { name: 'Rose', s: ['#ffcade', '#e8588a', '#7a1d46'], glow: '#ffd3e5' },
    { name: 'Ocean', s: ['#b9deff', '#3d8be0', '#123e7c'], glow: '#8fe3ff' }, { name: 'Lime', s: ['#e6fab0', '#8cc63f', '#35591a'], glow: '#f4ffb0' },
  ];
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
  let look = Math.max(0, Math.min(LOOKS.length - 1, parseInt(store.get('samai.look'), 10) || 0));
  function setLook(i) {
    look = Math.max(0, Math.min(LOOKS.length - 1, i | 0)); const L = LOOKS[look], r = document.documentElement.style;
    r.setProperty('--s1', L.s[0]); r.setProperty('--s2', L.s[1]); r.setProperty('--s3', L.s[2]); r.setProperty('--sglow', L.glow); store.set('samai.look', String(look));
  }
  setLook(look);

  /* ---- theme: light / dark / auto, plus an accent colour ---- */
  const ACCENTS = {
    teal: { l: ['#0f6e66', '#dcefeb', '#ffffff'], d: ['#4cc2b5', '#17353a', '#06211e'] }, violet: { l: ['#5b45c9', '#e6e1fa', '#ffffff'], d: ['#a597ff', '#27214a', '#150f3a'] },
    rose: { l: ['#b8326a', '#f9dfe9', '#ffffff'], d: ['#ff8fb8', '#43202f', '#3a0f22'] }, amber: { l: ['#b4531a', '#f9e6d7', '#ffffff'], d: ['#f0a468', '#3a2b1d', '#33190a'] },
    blue: { l: ['#1f64c8', '#dde9fb', '#ffffff'], d: ['#86b8ff', '#1b2c47', '#0b1e3d'] },
  };
  const theme = { mode: ['auto', 'light', 'dark'].includes(store.get('samai.mode')) ? store.get('samai.mode') : 'auto', accent: ACCENTS[store.get('samai.accent')] ? store.get('samai.accent') : 'teal' };
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: false };
  function applyTheme() {
    const dark = theme.mode === 'dark' || (theme.mode === 'auto' && mq.matches), r = document.documentElement, a = ACCENTS[theme.accent][dark ? 'd' : 'l'];
    r.dataset.theme = dark ? 'dark' : 'light'; r.style.setProperty('--accent', a[0]); r.style.setProperty('--accent-soft', a[1]); r.style.setProperty('--accent-ink', a[2]);
  }
  function setTheme(patch) { Object.assign(theme, patch); store.set('samai.mode', theme.mode); store.set('samai.accent', theme.accent); applyTheme(); }
  if (mq.addEventListener) mq.addEventListener('change', () => { if (theme.mode === 'auto') applyTheme(); });
  applyTheme();

  /* ---- ambient particles behind the app (accent coloured, pauses when hidden) ---- */
  function fx() {
    if (reduce || document.getElementById('fx')) return;
    const c = el('canvas'); c.id = 'fx'; c.setAttribute('aria-hidden', 'true'); document.body.prepend(c);
    const g = c.getContext('2d'); let W = 0, H = 0, dpr = 1, pts = [], color = '15,110,102', tick = 0;
    const size = () => { dpr = Math.min(1.5, devicePixelRatio || 1); W = innerWidth; H = innerHeight; c.width = W * dpr; c.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); const n = Math.round(Math.min(46, W * H / 32000)); pts = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 1.4 + Math.random() * 3, vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25 })); };
    const hex = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h.trim()); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).join(',') : '15,110,102'; };
    addEventListener('resize', size); size();
    (function frame() {
      requestAnimationFrame(frame);
      if (document.hidden || !document.body.classList.contains('inapp')) return;
      if (!(tick++ % 90)) color = hex(getComputedStyle(document.documentElement).getPropertyValue('--accent'));
      g.clearRect(0, 0, W, H);
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy;
        if (mx != null) { const dx = p.x - mx, dy = p.y - my, d = Math.hypot(dx, dy); if (d < 120 && d > 0) { p.x += dx / d * 1.1; p.y += dy / d * 1.1; } }
        if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10; if (p.y < -10) p.y = H + 10; if (p.y > H + 10) p.y = -10;
      }
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]; g.fillStyle = `rgba(${color},.2)`; g.beginPath(); g.arc(a.x, a.y, a.r, 0, 6.2832); g.fill();
        for (let j = i + 1; j < pts.length; j++) { const b = pts[j], d = Math.hypot(a.x - b.x, a.y - b.y); if (d < 130) { g.strokeStyle = `rgba(${color},${(1 - d / 130) * .1})`; g.lineWidth = 1; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); } }
      }
    })();
  }

  /* ---- confetti burst from an element ---- */
  function confetti(from) {
    if (reduce) return;
    const r = from && from.getBoundingClientRect ? from.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
    const c = el('canvas'); c.className = 'confetti'; c.width = innerWidth; c.height = innerHeight; document.body.append(c);
    const g = c.getContext('2d'), cols = [getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#0f6e66', '#f5b524', '#ff7aa8', '#5aa9ff', '#7ed67a'];
    const ox = r.left + r.width / 2, oy = r.top + r.height / 2;
    const ps = Array.from({ length: 46 }, () => { const a = Math.random() * 6.2832, v = 3 + Math.random() * 6; return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, w: 4 + Math.random() * 5, h: 3 + Math.random() * 4, rot: Math.random() * 6, vr: (Math.random() - .5) * .4, col: cols[(Math.random() * cols.length) | 0] }; });
    let t = 0;
    (function f() { g.clearRect(0, 0, c.width, c.height); t++; for (const p of ps) { p.vy += .26; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.rot += p.vr; g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = Math.max(0, 1 - t / 70); g.fillStyle = p.col; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore(); } if (t < 70) requestAnimationFrame(f); else c.remove(); })();
  }

  /* ---- empty-state illustrations ---- */
  const ILLUS = {
    tasks: '<rect x="34" y="14" width="62" height="80" rx="9" fill="currentColor" fill-opacity=".12" stroke="currentColor" stroke-width="3"/><rect x="50" y="8" width="30" height="14" rx="6" fill="currentColor"/><path d="M45 44 l6 6 11-12" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M70 46 h18" stroke="currentColor" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"/><path d="M45 68 l6 6 11-12" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M70 70 h14" stroke="currentColor" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"/>',
    calendar: '<rect x="20" y="22" width="90" height="74" rx="10" fill="currentColor" fill-opacity=".12" stroke="currentColor" stroke-width="3"/><path d="M20 44 h90" stroke="currentColor" stroke-width="3"/><rect x="38" y="12" width="7" height="18" rx="3.5" fill="currentColor"/><rect x="85" y="12" width="7" height="18" rx="3.5" fill="currentColor"/><g fill="currentColor" fill-opacity=".55"><circle cx="40" cy="60" r="4"/><circle cx="58" cy="60" r="4"/><circle cx="76" cy="60" r="4"/><circle cx="94" cy="60" r="4"/><circle cx="40" cy="78" r="4"/><circle cx="58" cy="78" r="4"/></g><circle cx="76" cy="78" r="7" fill="currentColor"/>',
    mail: '<rect x="16" y="28" width="98" height="64" rx="10" fill="currentColor" fill-opacity=".12" stroke="currentColor" stroke-width="3"/><path d="M18 34 L65 68 L112 34" stroke="currentColor" stroke-width="3" fill="none" stroke-linejoin="round"/><circle cx="106" cy="30" r="9" fill="currentColor"/>',
    spark: '<path d="M65 10 L74 44 L108 53 L74 62 L65 96 L56 62 L22 53 L56 44Z" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><circle cx="104" cy="22" r="6" fill="currentColor"/><circle cx="24" cy="84" r="5" fill="currentColor" fill-opacity=".6"/><path d="M100 78 l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="currentColor" fill-opacity=".7"/>',
  };
  function illus(kind = 'spark') { const e = el('div', 'illus'); e.append(svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 104" aria-hidden="true">${ILLUS[kind] || ILLUS.spark}</svg>`)); return e; }

  /* ---- time-of-day sky for the Today header ---- */
  function sky(date = new Date()) {
    const hr = date.getHours() + date.getMinutes() / 60;
    const phase = hr < 5 || hr >= 20 ? 'night' : hr < 8 ? 'dawn' : hr < 17 ? 'day' : 'dusk';
    const root = el('div', 'sky sky-' + phase); root.setAttribute('aria-hidden', 'true');
    const t = phase === 'night' ? ((hr + 4) % 24) / 9 : Math.min(1, Math.max(0, (hr - 5.5) / 14)); // 0..1 across the arc
    const orb = el('div', phase === 'night' ? 'orb moon' : 'orb sun');
    orb.style.left = (8 + 76 * Math.min(1, t)).toFixed(1) + '%'; orb.style.top = (66 - Math.sin(Math.PI * Math.min(1, t)) * 48).toFixed(1) + '%';
    root.append(orb);
    if (phase !== 'day') for (let i = 0; i < 22; i++) { const st = el('i', 'star'); st.style.left = ((i * 37) % 97 + 1) + '%'; st.style.top = ((i * 23) % 58 + 3) + '%'; st.style.animationDelay = ((i % 7) * .45) + 's'; st.style.opacity = phase === 'night' ? 1 : .55; root.append(st); }
    for (let i = 0; i < 3; i++) { const cl = el('div', 'cloud c' + i); root.append(cl); }
    root.append(svg('<svg xmlns="http://www.w3.org/2000/svg" class="hills" viewBox="0 0 400 80" preserveAspectRatio="none"><path class="h1" d="M0 50 Q70 10 150 44 T300 38 T400 30 V80 H0Z"/><path class="h2" d="M0 66 Q90 34 180 62 T400 52 V80 H0Z"/></svg>'));
    return root;
  }

  return { sam, samMini, samState, user, picker, scene, idxOf, defaultIdx, COUNT, reduce, looks: LOOKS, getLook: () => look, setLook, accents: Object.keys(ACCENTS), accentColor: n => ACCENTS[n].l[0], theme, setTheme, fx, confetti, illus, sky };
})();
