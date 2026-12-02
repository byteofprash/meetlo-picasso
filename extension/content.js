// Meetlo Picasso - drawing overlay (content script, injected on demand).
(() => {
  'use strict';

  const alive = () => {
    try {
      return !!chrome.runtime.id;
    } catch (_) {
      return false;
    }
  };
  // Already injected and still connected to the extension? Nothing to do.
  if (window.__pageInk && window.__pageInk.alive()) return;
  window.__pageInk = { alive };
  const stale = document.getElementById('page-ink-host');
  if (stale) stale.remove();

  // ---------------------------------------------------------------- config
  const COLORS = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#0a84ff', '#ffffff', '#111111'];
  const FADE_HOLD_MS = 1400; // how long fading ink stays fully visible after release
  const FADE_OUT_MS = 900; // how long the fade itself takes
  const HI_ALPHA = 0.35;
  // Six thickness steps (1 = thinnest). The first one is much finer than the rest.
  const STEPS = 6;
  const WIDTHS = [1.5, 3, 4, 5, 7, 10]; // pen, fading ink, rectangle, circle, arrow (px)
  const HI_WIDTHS = [8, 12, 15, 18, 24, 32]; // highlighter (px)
  const ERASER_R = [6, 8, 10, 13, 18, 24]; // eraser radius (px)
  const TEXT_PX = [14, 16, 18, 22, 28, 36]; // text font size (px)
  const sizeFor = (tool, step) =>
    tool === 'highlighter' ? HI_WIDTHS[step] : tool === 'text' ? TEXT_PX[step] : WIDTHS[step];
  const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  const HISTORY_MAX = 200;

  // ----------------------------------------------------------------- state
  const state = { active: false, tool: 'pen', interact: false, shuffle: false, autoFade: false, autoSecs: 5 };
  const AUTO_SECS = [1, 2, 5, 10];
  const toolColor = {
    pen: '#ff3b30',
    highlighter: '#ffcc00',
    fade: '#ff3b30',
    rect: '#ff3b30',
    ellipse: '#ff3b30',
    arrow: '#ff3b30',
    text: '#ff3b30',
  };
  // Thickness is stored per tool as a step index, 0 (thinnest) to STEPS - 1.
  // Defaults: 4 px pen/shapes, 15 px highlighter, 18 px text, 13 px eraser radius.
  const toolSize = { pen: 2, highlighter: 2, fade: 2, eraser: 3, rect: 2, ellipse: 2, arrow: 2, text: 2 };
  const SHAPES = ['rect', 'ellipse', 'arrow'];
  const isShape = (t) => SHAPES.includes(t);
  let tempInteract = false; // Space held
  let barHidden = false;
  let barPos = null;

  let strokes = []; // persistent strokes
  let fading = []; // fading-ink strokes (not part of undo history)
  let undoStack = [];
  let redoStack = [];
  let current = null; // stroke being drawn
  let eraseOp = null; // erase action being recorded
  let hover = null;
  let editing = false; // text box open
  // Lets shortcut.js (same isolated world) know when the shortcut should be left alone.
  window.__pageInk.isActive = () => state.active;
  window.__pageInk.isTyping = () => editing;
  let textPos = null;
  let textGrad = null; // gradient for the text box being edited (shuffle mode)
  let W = 0;
  let H = 0;
  let dpr = 1;
  let raf = 0;

  // ------------------------------------------------------------------- DOM
  const CSS = `
    canvas:focus { outline: none; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: crosshair; pointer-events: auto; }
    canvas.pass { pointer-events: none; }
    #bar { position: absolute; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 4px; width: max-content; max-width: calc(100vw - 16px); padding: 6px 8px; box-sizing: border-box; background: rgba(28,28,30,.94); color: #f2f2f7; border-radius: 14px; box-shadow: 0 8px 30px rgba(0,0,0,.35), 0 0 0 1px rgba(255,255,255,.08); font: 500 12px/1 system-ui, -apple-system, "Segoe UI", sans-serif; pointer-events: auto; user-select: none; -webkit-user-select: none; }
    #bar.hidden { display: none; }
    #grip { cursor: grab; padding: 4px 4px; opacity: .55; letter-spacing: -2px; font-size: 14px; }
    #grip:active { cursor: grabbing; }
    button { all: unset; box-sizing: border-box; cursor: pointer; padding: 7px 7px; border-radius: 8px; color: inherit; white-space: nowrap; }
    button:hover { background: rgba(255,255,255,.12); }
    button.on { background: #0a84ff; color: #fff; }
    button:disabled { opacity: .35; cursor: default; background: none; }
    .sep { width: 1px; height: 20px; background: rgba(255,255,255,.18); margin: 0 2px; }
    .sw { width: 18px; height: 18px; padding: 0; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(255,255,255,.35); }
    .sw.on { box-shadow: 0 0 0 2px #1c1c1e, 0 0 0 4px #fff; background-clip: padding-box; }
    #swatches { display: flex; gap: 7px; align-items: center; padding: 0 2px; }
    .ic { position: relative; }
    .menu { position: relative; display: inline-flex; }
    .trigger::after { content: ''; position: absolute; right: 3px; bottom: 3px; width: 0; height: 0; border-left: 4px solid transparent; border-bottom: 4px solid currentColor; opacity: .55; }
    .cdot { display: block; width: 16px; height: 16px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.45); }
    .sdot { display: block; border-radius: 50%; background: currentColor; }
    .pop { position: absolute; bottom: calc(100% + 10px); left: 50%; transform: translateX(-50%); display: none; align-items: center; gap: 8px; padding: 8px 10px; background: rgba(28,28,30,.97); border-radius: 12px; box-shadow: 0 8px 30px rgba(0,0,0,.35), 0 0 0 1px rgba(255,255,255,.08); z-index: 2; }
    .pop::before { content: ''; position: absolute; left: 0; right: 0; bottom: -12px; height: 12px; }
    .menu.down .pop { bottom: auto; top: calc(100% + 10px); }
    .menu.down .pop::before { bottom: auto; top: -12px; }
    .menu.open .pop { display: flex; }
    .ic { display: inline-flex; width: 30px; height: 30px; padding: 0; align-items: center; justify-content: center; }
    .ic svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
    #shuffle.on { background: linear-gradient(135deg, #a855f7, #ec4899, #f59e0b); color: #fff; }
    .sec { height: 26px; padding: 0 9px; display: inline-flex; align-items: center; font: 600 12px system-ui, sans-serif; }
    #hourglass.on { background: #ff9500; color: #fff; }
    #steps { display: flex; gap: 2px; align-items: center; }
    .st { width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; padding: 0; border-radius: 50%; }
    .st i { display: block; border-radius: 50%; background: currentColor; }
    #te { position: absolute; display: none; min-width: 2px; white-space: pre; padding: 0; margin: 0; font-family: ${FONT_FAMILY}; font-weight: 600; line-height: 1.25; outline: 2px dashed #0a84ff; outline-offset: 3px; cursor: text; pointer-events: auto; }
  `;

  // Toolbar icons (24x24, drawn with currentColor strokes).
  const ICON = {
    pen: '<path d="M4 20l1-4L16 5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14 7l3 3"/>',
    highlighter: '<path d="M15 4l5 5-8 8-5-5z"/><path d="M7 12l-3 4 1 3 3 1 4-3"/><path d="M14 21h7" stroke-width="3" opacity=".45"/>',
    fade: '<path d="M3 15q3-8 6-4"/><path d="M9 11q3 4 6-1" opacity=".6"/><path d="M15 10q3-3 6 3" opacity=".3"/>',
    eraser: '<path d="M4 15l9-9a2 2 0 0 1 3 0l3 3a2 2 0 0 1 0 3l-8 8H8z"/><path d="M9 11l5 5"/><path d="M13 20h7"/>',
    rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
    ellipse: '<circle cx="12" cy="12" r="8"/>',
    arrow: '<path d="M5 19L19 5"/><path d="M9 5h10v10"/>',
    text: '<path d="M6 6h12"/><path d="M12 6v13"/><path d="M9 19h6"/>',
    hourglass: '<path d="M6 3h12M6 21h12"/><path d="M7 3v3a5 5 0 0 0 2 4l3 2-3 2a5 5 0 0 0-2 4v3"/><path d="M17 3v3a5 5 0 0 1-2 4l-3 2 3 2a5 5 0 0 1 2 4v3"/>',
    shuffle: '<path d="M4 20 20 4M16 4h4v4M4 4l5 5M15 15l5 5M16 20h4v-4"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    clear: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
    interact: '<path d="M5 3l14 7-6 2-2 6z"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    hide: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
  };
  const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

  // The mouse pointer over the drawing area: a crosshair (hot spot at its centre) with a small
  // badge of the selected tool at its lower right, so you can see what you are about to draw.
  const CURSORS = {};
  function cursorFor(tool) {
    if (CURSORS[tool]) return CURSORS[tool];
    const icon = ICON[tool] || ICON.pen;
    const image =
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">' +
      '<g stroke-linecap="round"><path d="M10 2.5v15M2.5 10h15" stroke="#fff" stroke-width="3.6"/>' +
      '<path d="M10 3v14M3 10h14" stroke="#111" stroke-width="1.4"/></g>' +
      '<rect x="15.5" y="15.5" width="16" height="16" rx="4" fill="#1c1c1e" stroke="#fff" stroke-width="1"/>' +
      '<g transform="translate(17.5 17.5) scale(.5)" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' +
      icon +
      '</g></svg>';
    CURSORS[tool] = `url("data:image/svg+xml,${encodeURIComponent(image)}") 10 10, crosshair`;
    return CURSORS[tool];
  }

  const host = document.createElement('div');
  host.id = 'page-ink-host';
  host.style.cssText =
    'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; display: none;';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>${CSS}</style>
    <canvas id="c" tabindex="-1"></canvas>
    <div id="te" contenteditable="plaintext-only" spellcheck="false"></div>
    <div id="bar">
      <div id="grip" title="Drag to move">&#8942;&#8942;</div>
      <button class="ic" data-tool="pen" tabindex="-1" title="Pen (1)">${svg('pen')}</button>
      <button class="ic" data-tool="highlighter" tabindex="-1" title="Highlighter (2)">${svg('highlighter')}</button>
      <button class="ic" data-tool="fade" tabindex="-1" title="Fading ink (3)">${svg('fade')}</button>
      <button class="ic" data-tool="eraser" tabindex="-1" title="Eraser (4)">${svg('eraser')}</button>
      <span class="sep"></span>
      <button class="ic" data-tool="rect" tabindex="-1" title="Rectangle (R). Hold Shift for a square.">${svg('rect')}</button>
      <button class="ic" data-tool="ellipse" tabindex="-1" title="Circle / oval (C). Hold Shift for a circle.">${svg('ellipse')}</button>
      <button class="ic" data-tool="arrow" tabindex="-1" title="Arrow (A). Hold Shift to snap to 45 degrees.">${svg('arrow')}</button>
      <button class="ic" data-tool="text" tabindex="-1" title="Text (T). Click, type, Enter to place. Shift+Enter for a new line.">${svg('text')}</button>
      <span class="sep"></span>
      <span class="menu" id="colorMenu">
        <button class="ic trigger" id="colorBtn" tabindex="-1" title="Color (hover for the palette)"><span class="cdot" id="colorDot"></span></button>
        <span class="pop" id="colorPop">
          <span id="swatches"></span>
          <span class="sep"></span>
          <button class="ic" id="shuffle" tabindex="-1" title="Shuffle colors (S): every new stroke, shape or text gets its own random gradient">${svg('shuffle')}</button>
        </span>
      </span>
      <span class="menu" id="sizeMenu">
        <button class="ic trigger" id="sizeBtn" tabindex="-1" title="Thickness (hover for the sizes)"><i class="sdot" id="sizeDot"></i></button>
        <span class="pop" id="sizePop"><span id="steps"></span></span>
      </span>
      <span class="menu" id="fadeMenu">
        <button class="ic trigger" id="hourglass" tabindex="-1" title="Disappearing ink: everything you draw fades away on its own (hover to pick 1, 2, 5 or 10 seconds)">${svg('hourglass')}</button>
        <span class="pop" id="fadePop">
          <button class="sec" data-secs="1" tabindex="-1" title="Disappear after 1 second">1s</button>
          <button class="sec" data-secs="2" tabindex="-1" title="Disappear after 2 seconds">2s</button>
          <button class="sec" data-secs="5" tabindex="-1" title="Disappear after 5 seconds">5s</button>
          <button class="sec" data-secs="10" tabindex="-1" title="Disappear after 10 seconds">10s</button>
        </span>
      </span>
      <span class="sep"></span>
      <button class="ic" id="undo" tabindex="-1" title="Undo (Ctrl/Cmd+Z)">${svg('undo')}</button>
      <button class="ic" id="redo" tabindex="-1" title="Redo (Ctrl/Cmd+Shift+Z)">${svg('redo')}</button>
      <button class="ic" id="clear" tabindex="-1" title="Clear all drawings">${svg('clear')}</button>
      <span class="sep"></span>
      <button class="ic" id="interact" tabindex="-1" title="Interact (I): let clicks, keys and scrolling through to the page. Hold Space for a temporary pass-through. Scrolling is off while drawing so your marks stay put.">${svg('interact')}</button>
      <button class="ic" id="settings" tabindex="-1" title="Settings (change the shortcut)">${svg('settings')}</button>
      <button class="ic" id="hide" tabindex="-1" title="Hide toolbar (H toggles it back)">${svg('hide')}</button>
      <button class="ic" id="close" tabindex="-1" title="Exit drawing mode and erase everything (Esc)">${svg('close')}</button>
    </div>`;
  document.documentElement.appendChild(host);

  const canvas = shadow.getElementById('c');
  const ctx = canvas.getContext('2d');
  const bar = shadow.getElementById('bar');
  const grip = shadow.getElementById('grip');
  const stepsEl = shadow.getElementById('steps');
  for (const b of bar.querySelectorAll('button[title]')) b.setAttribute('aria-label', b.title.replace(/\s*\(.*$/, '').replace(/[:.].*$/, ''));
  const te = shadow.getElementById('te');
  const swatches = shadow.getElementById('swatches');
  const btn = (id) => shadow.getElementById(id);

  for (const c of COLORS) {
    const b = document.createElement('button');
    b.className = 'sw';
    b.tabIndex = -1;
    b.dataset.color = c;
    b.title = c;
    b.setAttribute('aria-label', 'Color ' + c);
    b.style.background = c;
    swatches.appendChild(b);
  }

  const DOT = [3, 5, 7, 9, 12, 16]; // preview dot diameters for the six steps
  for (let i = 0; i < STEPS; i++) {
    const b = document.createElement('button');
    b.className = 'st';
    b.tabIndex = -1;
    b.dataset.step = String(i);
    b.title = `Thickness ${i + 1} of ${STEPS} ( [ and ] )`;
    b.setAttribute('aria-label', `Thickness ${i + 1} of ${STEPS}`);
    const dot = document.createElement('i');
    dot.style.width = dot.style.height = DOT[i] + 'px';
    b.appendChild(dot);
    stepsEl.appendChild(b);
  }

  // ------------------------------------------------------------ hover menus
  // Color and thickness live in small popovers that open on hover (or on click/tap).
  const menus = [btn('colorMenu'), btn('sizeMenu'), btn('fadeMenu')];
  const closeTimers = new Map();

  function placeMenu(m) {
    const pop = m.querySelector('.pop');
    pop.style.marginLeft = '0px';
    // Open upward when the toolbar sits in the lower half of the screen, downward otherwise.
    m.classList.toggle('down', bar.getBoundingClientRect().top < host.clientHeight / 2);
    const r = pop.getBoundingClientRect();
    const vw = host.clientWidth;
    let dx = 0;
    if (r.left < 8) dx = 8 - r.left;
    else if (r.right > vw - 8) dx = vw - 8 - r.right;
    pop.style.marginLeft = dx + 'px';
  }

  function openMenu(m) {
    clearTimeout(closeTimers.get(m));
    for (const o of menus) if (o !== m) o.classList.remove('open');
    if (!m.classList.contains('open')) {
      m.classList.add('open');
      placeMenu(m);
    }
  }

  function closeMenu(m, delay) {
    clearTimeout(closeTimers.get(m));
    if (!delay) return m.classList.remove('open');
    closeTimers.set(m, setTimeout(() => m.classList.remove('open'), delay));
  }

  function closeMenus() {
    for (const m of menus) closeMenu(m, 0);
  }

  for (const m of menus) {
    m.addEventListener('mouseenter', () => {
      if (!current && !eraseOp) openMenu(m);
    });
    m.addEventListener('mouseleave', () => closeMenu(m, 250));
  }

  // The toolbar buttons that preview the current color and thickness.
  function syncTriggers() {
    const dot = btn('colorDot');
    dot.style.background = state.shuffle ? 'linear-gradient(135deg, #a855f7, #ec4899, #f59e0b)' : color();
    btn('colorBtn').style.opacity = state.tool === 'eraser' ? '.45' : '1';
    const d = DOT[toolSize[state.tool]] || DOT[0];
    const sd = btn('sizeDot');
    sd.style.width = sd.style.height = d + 'px';
  }

  // --------------------------------------------------------------- helpers
  const strokeWidth = (s) => (s.tool === 'text' ? 0 : s.size);
  const eraserRadius = () => ERASER_R[toolSize.eraser];
  const color = () => toolColor[state.tool] || toolColor.pen;
  const passThrough = () => state.interact || tempInteract;

  function isEditable(el) {
    if (!el || !el.tagName) return false;
    const t = el.tagName;
    return el.isContentEditable || t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT';
  }

  function save() {
    try {
      chrome.storage.local.set({
        pageInk: {
          v: 3, // 3 = six thickness steps; older saved step numbers mean something else, so they are dropped
          shuffle: state.shuffle,
          autoFade: state.autoFade,
          autoSecs: state.autoSecs,
          tool: state.tool === 'eraser' ? 'pen' : state.tool,
          toolColor,
          toolSize,
          barPos,
          barHidden,
        },
      });
    } catch (_) {
      /* extension was reloaded; ignore */
    }
  }

  // Reads the saved settings (tool, colors, sizes, toolbar position, toolbar hidden).
  // Always resolves, so opening drawing mode never waits on a storage error.
  function load() {
    try {
      return chrome.storage.local
        .get('pageInk')
        .then((r) => {
          const s = r && r.pageInk;
          if (!s) return;
          if (s.tool && toolColor[s.tool]) state.tool = s.tool;
          if (typeof s.shuffle === 'boolean') state.shuffle = s.shuffle;
          if (typeof s.autoFade === 'boolean') state.autoFade = s.autoFade;
          if (AUTO_SECS.includes(s.autoSecs)) state.autoSecs = s.autoSecs;
          Object.assign(toolColor, s.toolColor || {});
          if (s.v === 3 && s.toolSize) {
            for (const k of Object.keys(toolSize)) {
              const n = Math.round(Number(s.toolSize[k]));
              if (Number.isFinite(n)) toolSize[k] = Math.max(0, Math.min(STEPS - 1, n));
            }
          }
          if (s.barPos) barPos = s.barPos;
          if (typeof s.barHidden === 'boolean') barHidden = s.barHidden;
          syncUI();
        })
        .catch(() => {});
    } catch (_) {
      return Promise.resolve(); // extension was reloaded; ignore
    }
  }

  // ---------------------------------------------------------------- shapes
  // ---------------------------------------------------------------- shuffle
  // Shuffle mode: every new stroke, shape or text gets its own random gradient.
  function randomGradient() {
    const n = Math.random() < 0.5 ? 2 : 3;
    let hue = Math.random() * 360;
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push(`hsl(${Math.round(hue)} 90% 58%)`);
      hue = (hue + 70 + Math.random() * 110) % 360; // jump 70-180 degrees so stops differ clearly
    }
    return out;
  }

  function gradientFor(s) {
    const g = s.grad;
    let x0;
    let y0;
    let x1;
    let y1;
    if (s.tool === 'text') {
      textMetrics(s); // sets ctx.font
      let w = 0;
      for (const line of s.text.split('\n')) w = Math.max(w, ctx.measureText(line).width);
      x0 = s.points[0].x;
      y0 = s.points[0].y;
      x1 = x0 + w;
      y1 = y0;
    } else if (s.tool === 'arrow' && s.points[1]) {
      x0 = s.points[0].x;
      y0 = s.points[0].y;
      x1 = s.points[1].x;
      y1 = s.points[1].y;
    } else {
      x0 = Infinity;
      y0 = Infinity;
      x1 = -Infinity;
      y1 = -Infinity;
      for (const p of s.points) {
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
    }
    if (Math.hypot(x1 - x0, y1 - y0) < 2) return g[0]; // a dot has no direction to blend along
    const lg = ctx.createLinearGradient(x0, y0, x1, y1);
    g.forEach((c, i) => lg.addColorStop(i / (g.length - 1), c));
    return lg;
  }

  function arrowHead(a, b, w) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const L = Math.min(len * 0.9, w * 3.5 + 10);
    const hx = b.x - ux * L;
    const hy = b.y - uy * L;
    const half = L * 0.45;
    return {
      base: { x: b.x - ux * L * 0.7, y: b.y - uy * L * 0.7 },
      p1: { x: hx - uy * half, y: hy + ux * half },
      p2: { x: hx + uy * half, y: hy - ux * half },
    };
  }

  // Second point for a shape; Shift gives a square/circle, or a 45-degree arrow.
  function constrain(tool, a, q, shift) {
    if (!shift) return q;
    const dx = q.x - a.x;
    const dy = q.y - a.y;
    if (tool === 'arrow') {
      const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const len = Math.hypot(dx, dy);
      return { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len };
    }
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: a.x + (dx < 0 ? -m : m), y: a.y + (dy < 0 ? -m : m) };
  }

  function drawShape(s, w) {
    const [a, b] = s.points;
    if (!b) return;
    ctx.beginPath();
    if (s.tool === 'rect') {
      ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.stroke();
    } else if (s.tool === 'ellipse') {
      const rx = Math.max(Math.abs(b.x - a.x) / 2, 0.5);
      const ry = Math.max(Math.abs(b.y - a.y) / 2, 0.5);
      ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const h = arrowHead(a, b, w);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(h.base.x, h.base.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(h.p1.x, h.p1.y);
      ctx.lineTo(h.p2.x, h.p2.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Text is drawn on the canvas so it lines up exactly with the editing box
  // (same font, same CSS line box).
  function textMetrics(s) {
    ctx.font = `600 ${s.size}px ${FONT_FAMILY}`;
    const m = ctx.measureText('Mg');
    const A = m.fontBoundingBoxAscent || s.size * 0.95;
    const D = m.fontBoundingBoxDescent || s.size * 0.25;
    const lh = s.size * 1.25;
    return { lh, off: (lh - (A + D)) / 2 + A };
  }

  function drawText(s) {
    const t = textMetrics(s);
    ctx.fillStyle = s.grad ? gradientFor(s) : s.color;
    ctx.textBaseline = 'alphabetic';
    s.text.split('\n').forEach((line, i) => {
      ctx.fillText(line, s.points[0].x, s.points[0].y + i * t.lh + t.off);
    });
  }

  // Outline of a stroke as a polyline, used for eraser hit-testing.
  function pathPoints(s) {
    if (!isShape(s.tool)) return s.points;
    const [a, b] = s.points;
    if (!b) return [a];
    if (s.tool === 'rect') return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }, a];
    if (s.tool === 'ellipse') {
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const rx = Math.abs(b.x - a.x) / 2;
      const ry = Math.abs(b.y - a.y) / 2;
      const out = [];
      for (let i = 0; i <= 64; i++) {
        const t = (i / 64) * Math.PI * 2;
        out.push({ x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) });
      }
      return out;
    }
    const h = arrowHead(a, b, strokeWidth(s));
    return [a, b, h.p1, b, h.p2];
  }

  // ------------------------------------------------------------- rendering
  function drawStroke(s, alphaMul) {
    const pts = s.points;
    if (!pts.length) return;
    const w = strokeWidth(s);
    ctx.save();
    ctx.globalAlpha = (s.tool === 'highlighter' ? HI_ALPHA : 1) * alphaMul;
    const paint = s.grad && s.tool !== 'text' ? gradientFor(s) : s.color;
    ctx.strokeStyle = paint;
    ctx.fillStyle = paint;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = w;
    if (s.tool === 'text') {
      drawText(s);
      ctx.restore();
      return;
    }
    if (isShape(s.tool)) {
      drawShape(s, w);
      ctx.restore();
      return;
    }
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, w / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const l = pts[pts.length - 1];
      ctx.lineTo(l.x, l.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Strokes made in disappearing-ink mode carry their own hold time; fading ink uses the default.
  const holdOf = (s) => (s.holdMs != null ? s.holdMs : FADE_HOLD_MS);

  function frame(now) {
    raf = 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (const s of strokes) drawStroke(s, 1);

    for (let i = fading.length - 1; i >= 0; i--) {
      const age = now - fading[i].endedAt;
      if (age >= holdOf(fading[i]) + FADE_OUT_MS) fading.splice(i, 1);
    }
    for (const s of fading) {
      const age = now - s.endedAt;
      const hold = holdOf(s);
      const a = age <= hold ? 1 : 1 - (age - hold) / FADE_OUT_MS;
      drawStroke(s, Math.max(0, a));
    }

    if (current) drawStroke(current, 1);

    if (state.active && state.tool === 'eraser' && hover && !passThrough()) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, eraserRadius(), 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,.55)';
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.restore();
    }

    if (fading.length) scheduleRender();
  }

  function scheduleRender() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function resize() {
    if (!state.active) return;
    const r = host.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    clampBar();
    scheduleRender();
  }

  // ----------------------------------------------------------- undo / redo
  function record(action) {
    undoStack.push(action);
    if (undoStack.length > HISTORY_MAX) undoStack.shift();
    redoStack = [];
    syncUI();
  }

  function revert(a) {
    if (a.type === 'add') {
      const i = strokes.indexOf(a.stroke);
      if (i >= 0) strokes.splice(i, 1);
    } else if (a.type === 'erase') {
      for (let k = a.ops.length - 1; k >= 0; k--) strokes.splice(a.ops[k].index, 0, a.ops[k].stroke);
    } else if (a.type === 'clear') {
      strokes = a.strokes.slice();
    }
  }

  function apply(a) {
    if (a.type === 'add') {
      strokes.push(a.stroke);
    } else if (a.type === 'erase') {
      for (const op of a.ops) {
        const i = strokes.indexOf(op.stroke);
        if (i >= 0) strokes.splice(i, 1);
      }
    } else if (a.type === 'clear') {
      strokes = [];
    }
  }

  function undo() {
    const a = undoStack.pop();
    if (!a) return;
    revert(a);
    redoStack.push(a);
    syncUI();
    scheduleRender();
  }

  function redo() {
    const a = redoStack.pop();
    if (!a) return;
    apply(a);
    undoStack.push(a);
    syncUI();
    scheduleRender();
  }

  function clearAll() {
    fading = [];
    if (strokes.length) {
      const old = strokes;
      strokes = [];
      record({ type: 'clear', strokes: old });
    }
    scheduleRender();
  }

  // ---------------------------------------------------------------- eraser
  function distSeg(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  function hits(s, p, r) {
    if (s.tool === 'text') {
      const t = textMetrics(s);
      const lines = s.text.split('\n');
      let w = 0;
      for (const line of lines) w = Math.max(w, ctx.measureText(line).width);
      const x = s.points[0].x;
      const y = s.points[0].y;
      return p.x >= x - r && p.x <= x + w + r && p.y >= y - r && p.y <= y + lines.length * t.lh + r;
    }
    const pts = pathPoints(s);
    if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= r;
    for (let i = 1; i < pts.length; i++) if (distSeg(p, pts[i - 1], pts[i]) <= r) return true;
    return false;
  }

  function eraseAt(p) {
    const r = eraserRadius();
    for (let i = strokes.length - 1; i >= 0; i--) {
      const s = strokes[i];
      if (hits(s, p, r + strokeWidth(s) / 2)) {
        eraseOp.ops.push({ stroke: s, index: i });
        strokes.splice(i, 1);
      }
    }
  }

  // --------------------------------------------------------------- pointer
  // ------------------------------------------------------------------ text
  function applyTextStyle() {
    te.style.fontSize = TEXT_PX[toolSize.text] + 'px';
    if (state.shuffle) {
      if (!textGrad) textGrad = randomGradient();
      te.style.color = textGrad[0];
      te.style.caretColor = textGrad[0];
      te.style.backgroundImage = `linear-gradient(90deg, ${textGrad.join(', ')})`;
      te.style.backgroundClip = 'text';
      te.style.webkitBackgroundClip = 'text';
      te.style.webkitTextFillColor = 'transparent';
    } else {
      textGrad = null;
      te.style.color = toolColor.text;
      te.style.caretColor = '';
      te.style.backgroundImage = 'none';
      te.style.backgroundClip = '';
      te.style.webkitBackgroundClip = '';
      te.style.webkitTextFillColor = '';
    }
  }

  function startText(p) {
    commitText();
    textPos = p;
    textGrad = null; // a fresh random gradient for every new text box
    te.textContent = '';
    te.style.left = p.x + 'px';
    te.style.top = p.y + 'px';
    applyTextStyle();
    te.style.display = 'block';
    editing = true;
    te.focus();
    setTimeout(() => {
      if (editing) te.focus();
    }, 0);
  }

  function commitText() {
    if (!editing) return;
    editing = false;
    const txt = te.innerText.replace(/\s+$/, '');
    te.style.display = 'none';
    te.textContent = '';
    te.blur(); // drop focus now, so the very next key press is not mistaken for typing
    if (!txt.trim()) return;
    const s = {
      tool: 'text',
      color: toolColor.text,
      size: TEXT_PX[toolSize.text],
      text: txt,
      points: [textPos],
      grad: state.shuffle ? textGrad : null,
    };
    if (state.autoFade) {
      s.endedAt = performance.now();
      s.holdMs = state.autoSecs * 1000;
      fading.push(s);
    } else {
      strokes.push(s);
      record({ type: 'add', stroke: s });
    }
    scheduleRender();
  }

  // Keep typed keys away from the page's own shortcuts, and finish on blur.
  for (const type of ['keydown', 'keyup', 'keypress']) te.addEventListener(type, (ev) => ev.stopPropagation());
  te.addEventListener('blur', () => commitText());

  const pt = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function endStroke() {
    if (current && isShape(current.tool)) {
      const [a, b] = current.points;
      if (!b || Math.hypot(b.x - a.x, b.y - a.y) < 3) current = null; // a plain click is not a shape
    }
    if (current) {
      if (current.tool === 'fade') {
        current.endedAt = performance.now();
        fading.push(current);
      } else if (state.autoFade) {
        current.endedAt = performance.now();
        current.holdMs = state.autoSecs * 1000;
        fading.push(current);
      } else {
        strokes.push(current);
        record({ type: 'add', stroke: current });
      }
      current = null;
    }
    if (eraseOp) {
      if (eraseOp.ops.length) record(eraseOp);
      eraseOp = null;
    }
    scheduleRender();
  }

  // Pointer events on our overlay are composed, so they bubble out of the shadow DOM
  // to the page (retargeted to the host). Pages treat that as an "outside click" and
  // close dropdowns, popovers and menus. Stop them at the host so the page never sees
  // them. (Pass-through mode bypasses the canvas entirely, so the page still gets clicks.)
  for (const type of [
    'pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'mousemove',
    'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchend', 'touchmove',
  ]) {
    host.addEventListener(type, (ev) => ev.stopPropagation());
  }

  // Do not let a press on the canvas pull focus away from the page's focused element
  // (that blur also closes many dropdowns). The text box and toolbar are unaffected.
  canvas.addEventListener('mousedown', (e) => e.preventDefault());

  const onPointerDown = (e) => {
    if (!state.active || e.button !== 0) return;
    closeMenus();
    reclaimKeys();
    const p = pt(e);
    hover = p;
    if (state.tool === 'text') {
      e.preventDefault(); // keep focus for the text box
      startText(p);
      return;
    }
    commitText();
    canvas.setPointerCapture(e.pointerId);
    if (state.tool === 'eraser') {
      eraseOp = { type: 'erase', ops: [] };
      eraseAt(p);
    } else {
      current = {
        tool: state.tool,
        color: color(),
        size: sizeFor(state.tool, toolSize[state.tool]),
        points: [p],
        grad: state.shuffle ? randomGradient() : null,
      };
    }
    scheduleRender();
  };

  const onPointerMove = (e) => {
    hover = pt(e);
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    if (eraseOp) {
      for (const ev of evs) eraseAt(pt(ev));
    } else if (current && isShape(current.tool)) {
      const a = current.points[0];
      current.points = [a, constrain(current.tool, a, pt(e), e.shiftKey)];
    } else if (current) {
      if (e.shiftKey) {
        // Hold Shift for a straight line (snaps flat when nearly horizontal).
        const a = current.points[0];
        let q = pt(e);
        if (Math.abs(q.y - a.y) < 10) q = { x: q.x, y: a.y };
        current.points = [a, q];
      } else {
        for (const ev of evs) {
          const p = pt(ev);
          const l = current.points[current.points.length - 1];
          if (Math.hypot(p.x - l.x, p.y - l.y) >= 1.5) current.points.push(p);
        }
      }
    }
    scheduleRender();
  };

  // Drive drawing from a window-level CAPTURE listener. Capture runs window -> document -> target,
  // so this fires before any document-level listener the page has (menus and popovers commonly
  // close on a capture-phase pointerdown at the document). We handle the event, then stop it so
  // the page never sees it. Only events that actually hit our canvas are touched.
  const fromCanvas = (e) => e.composedPath && e.composedPath()[0] === canvas;
  const drawHandlers = {
    pointerdown: onPointerDown,
    pointermove: onPointerMove,
    pointerup: endStroke,
    pointercancel: endStroke,
  };
  for (const type of Object.keys(drawHandlers)) {
    window.addEventListener(
      type,
      (e) => {
        if (!fromCanvas(e)) return;
        drawHandlers[type](e);
        e.stopPropagation();
      },
      true
    );
  }
  for (const type of ['mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchend', 'touchmove']) {
    window.addEventListener(
      type,
      (e) => {
        if (!fromCanvas(e)) return;
        if (type === 'mousedown') e.preventDefault(); // keep focus where the page had it
        e.stopPropagation();
      },
      true
    );
  }
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    scheduleRender();
  });

  // Drawings live in viewport coordinates, so scrolling the page underneath would leave them
  // behind. While drawing, swallow the wheel. Interact mode (I) or holding Space lets it through.
  const blockWheel = (e) => {
    if (e.ctrlKey) return; // let browser zoom through
    e.preventDefault();
  };
  canvas.addEventListener('wheel', blockWheel, { passive: false });
  bar.addEventListener('wheel', blockWheel, { passive: false });

  // --------------------------------------------------------------- toolbar
  // Apps like Google Docs and Slides keep keyboard focus inside a hidden iframe, so key presses
  // never reach this page and the app handles them first (A opens presenter view, and so on).
  // Pull focus onto our canvas so shortcuts reach us. Only do it when focus is on nothing in
  // particular or inside an iframe, so we never steal it from a menu or input the user opened.
  function reclaimKeys() {
    if (!state.active || passThrough() || editing) return;
    const a = document.activeElement;
    if (!a || a === document.body || a === document.documentElement || a.tagName === 'IFRAME') {
      try {
        canvas.focus({ preventScroll: true });
      } catch (_) {
        /* ignore */
      }
    }
  }

  function updateMode() {
    canvas.classList.toggle('pass', passThrough());
    reclaimKeys();
    syncUI();
    scheduleRender();
  }

  function syncUI() {
    for (const b of bar.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === state.tool);
    for (const b of swatches.children) {
      b.classList.toggle('on', state.tool !== 'eraser' && !state.shuffle && b.dataset.color === color());
    }
    btn('shuffle').classList.toggle('on', state.shuffle);
    btn('hourglass').classList.toggle('on', state.autoFade);
    btn('hourglass').title = state.autoFade
      ? `Disappearing ink is ON (${state.autoSecs}s). Click to turn off, hover to change the time.`
      : 'Disappearing ink: everything you draw fades away on its own (hover to pick 1, 2, 5 or 10 seconds)';
    for (const b of btn('fadePop').children) b.classList.toggle('on', state.autoFade && +b.dataset.secs === state.autoSecs);
    syncTriggers();
    swatches.style.opacity = state.tool === 'eraser' ? '.3' : '1';
    for (const b of stepsEl.children) b.classList.toggle('on', +b.dataset.step === toolSize[state.tool]);
    canvas.style.cursor = cursorFor(state.tool);
    btn('undo').disabled = !undoStack.length;
    btn('redo').disabled = !redoStack.length;
    btn('interact').classList.toggle('on', passThrough());
    bar.classList.toggle('hidden', barHidden);
  }

  function setTool(t) {
    commitText();
    state.tool = t;
    syncUI();
    save();
    scheduleRender();
  }

  function setColor(c) {
    if (state.tool === 'eraser') state.tool = 'pen';
    state.shuffle = false; // picking a solid color leaves shuffle mode
    toolColor[state.tool] = c;
    applyTextStyle();
    syncUI();
    save();
  }

  function setSize(n) {
    toolSize[state.tool] = Math.max(0, Math.min(STEPS - 1, n));
    applyTextStyle();
    syncUI();
    save();
    scheduleRender();
  }

  bar.addEventListener('mousedown', (e) => {
    // Keep focus on the page so Space/Enter never re-trigger a toolbar button.
    if (e.target.closest && e.target.closest('button')) e.preventDefault();
  });

  bar.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('button');
    if (!b) return;
    if (b.dataset.tool) return setTool(b.dataset.tool);
    if (b.dataset.color) return setColor(b.dataset.color);
    if (b.dataset.step) return setSize(+b.dataset.step);
    if (b.dataset.secs) {
      state.autoSecs = +b.dataset.secs;
      state.autoFade = true; // picking a time turns the mode on
      syncUI();
      return save();
    }
    switch (b.id) {
      case 'colorBtn':
        return openMenu(btn('colorMenu'));
      case 'sizeBtn':
        return openMenu(btn('sizeMenu'));
      case 'hourglass':
        state.autoFade = !state.autoFade;
        syncUI();
        save();
        return state.autoFade ? openMenu(btn('fadeMenu')) : undefined;
      case 'undo':
        return undo();
      case 'redo':
        return redo();
      case 'clear':
        return clearAll();
      case 'shuffle':
        state.shuffle = !state.shuffle;
        applyTextStyle();
        syncUI();
        return save();
      case 'interact':
        state.interact = !state.interact;
        return updateMode();
      case 'settings':
        try {
          chrome.runtime.sendMessage({ type: 'page-ink:options' });
        } catch (_) {
          /* extension was reloaded */
        }
        return;
      case 'hide':
        closeMenus();
        barHidden = true;
        syncUI();
        return save();
      case 'close':
        return deactivate();
    }
  });

  // Draggable toolbar
  function placeBar(x, y) {
    const r = bar.getBoundingClientRect();
    x = Math.max(0, Math.min(x, W - r.width));
    y = Math.max(0, Math.min(y, H - r.height));
    barPos = { x, y };
    bar.style.left = x + 'px';
    bar.style.top = y + 'px';
    bar.style.bottom = 'auto';
    bar.style.transform = 'none';
  }

  function clampBar() {
    if (barPos && !barHidden) placeBar(barPos.x, barPos.y);
  }

  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    closeMenus();
    const r = bar.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    grip.setPointerCapture(e.pointerId);
    const move = (ev) => placeBar(ev.clientX - dx, ev.clientY - dy);
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      save();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });

  // -------------------------------------------------------------- keyboard
  function onKey(e) {
    if (!state.active) return;
    const target = (e.composedPath && e.composedPath()[0]) || e.target;
    const consume = () => {
      e.preventDefault();
      e.stopPropagation();
    };

    // While typing text, Enter or Esc places it (Shift+Enter adds a line).
    if (editing && (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !e.isComposing))) {
      consume();
      return commitText();
    }
    if (e.key === 'Escape') {
      consume();
      return deactivate();
    }
    if (isEditable(target) || e.altKey) return;

    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;

    // While "Interact" is on, leave nearly every key to the page.
    if (state.interact && !(k === 'i' || k === 'h') && !(mod && (k === 'z' || k === 'y'))) return;

    if (mod) {
      if (k === 'z') {
        consume();
        return e.shiftKey ? redo() : undo();
      }
      if (k === 'y') {
        consume();
        return redo();
      }
      return;
    }

    switch (k) {
      case '1': setTool('pen'); break;
      case '2': setTool('highlighter'); break;
      case '3': setTool('fade'); break;
      case '4': setTool('eraser'); break;
      case 'r': setTool('rect'); break;
      case 'c': setTool('ellipse'); break;
      case 'a': setTool('arrow'); break;
      case 't': setTool('text'); break;
      case '[': setSize(toolSize[state.tool] - 1); break;
      case ']': setSize(toolSize[state.tool] + 1); break;
      case 'i':
        state.interact = !state.interact;
        updateMode();
        break;
      case 's':
        state.shuffle = !state.shuffle;
        applyTextStyle();
        syncUI();
        save();
        break;
      case 'h':
        closeMenus();
        barHidden = !barHidden;
        syncUI();
        clampBar();
        save();
        break;
      case ' ':
        if (!tempInteract) {
          tempInteract = true;
          updateMode();
        }
        break;
      default:
        return;
    }
    consume();
  }

  function onKeyUp(e) {
    if (e.key === ' ' && tempInteract) {
      tempInteract = false;
      updateMode();
    }
  }

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', () => {
    if (tempInteract) {
      tempInteract = false;
      updateMode();
    }
  });
  window.addEventListener('resize', resize);

  // Keep the overlay visible when an element (e.g. a video player div) goes fullscreen.
  document.addEventListener('fullscreenchange', () => {
    try {
      const fs = document.fullscreenElement;
      const ok = fs && fs.tagName !== 'VIDEO' && fs.tagName !== 'IFRAME';
      (ok ? fs : document.documentElement).appendChild(host);
    } catch (_) {
      /* ignore */
    }
    requestAnimationFrame(resize);
  });

  // ------------------------------------------------------------ activation
  function activate() {
    state.active = true;
    host.style.display = 'block';
    resize();
    updateMode();
  }

  function deactivate() {
    closeMenus();
    commitText();
    endStroke();
    // Closing wipes the canvas: nothing drawn carries over to the next time.
    strokes = [];
    fading = [];
    undoStack = [];
    redoStack = [];
    current = null;
    eraseOp = null;
    state.active = false;
    tempInteract = false;
    hover = null;
    host.style.display = 'none';
  }

  function showBar() {
    barHidden = false;
    syncUI();
    clampBar();
    save();
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!alive()) return;
    if (msg && msg.type === 'page-ink:toggle') {
      if (state.active && barHidden) {
        showBar(); // hidden toolbar: the shortcut reveals it first
      } else if (state.active) {
        deactivate();
      } else {
        // Pick up settings saved from other tabs (toolbar hidden or shown) before opening.
        load().then(activate, activate);
      }
      sendResponse({ ok: true });
    }
  });

  syncUI();
  // First injection happens because the user asked for drawing mode, so open right away,
  // once the saved settings (including "toolbar hidden") have been read.
  load().then(activate, activate);
})();
