"use strict";
// Dev mode: a panel to tune the dither filter while the game runs.
// Tab opens and closes it; index.html#dev opens it straight away (for phones).
// It only changes CONFIG.dither, which the filter reads on every frame.
(() => {
  if (!CONFIG.devMode) return;
  const D = CONFIG.dither;
  const KEY = "without-a-trace.dither";
  const DEFAULTS = JSON.stringify(D);

  // Every control: [id, label, explanation, then min, max, step for a slider or a list for buttons].
  // The explanation is also the comment in the copied settings.
  const GROUPS = {
    "Drawing light (upper screen)": [
      ["drawCorners", "Corner roundness", "corners of the light: 0 = square, 100 = oval", 0, 100, 5],
      ["drawColour", "Colour", '"yellow", "pink" or "grey" = fades in that one colour, "palette" = through all colours', ["yellow", "pink", "grey", "palette"]],
      ["drawStrength", "Brightness", "brightness in the middle", 0, 1.5, 0.05],
      ["drawStart", "Fade starts at %", "where the fade begins: 0 = middle, 100 = the paper's edge", 0, 150, 5],
      ["drawEnd", "Fade ends at %", "where the light is gone: 100 = the paper's edge", 50, 250, 5],
      ["drawCurve", "Fade curve", "shape of the fade: 1 = even, higher = drops quickly, lower = holds on longer", 0.2, 4, 0.05],
    ],
    "Size of the drawing light": [
      ["drawSize", "Whole light %", "size of the whole light, yellow and pink, in percent", 30, 400, 5],
      ["drawTop", "Reach up %", "how far it reaches up, in percent", 30, 400, 5],
      ["drawBottom", "Reach down %", "how far it reaches down, in percent", 30, 400, 5],
      ["drawLeft", "Reach left %", "how far it reaches left, in percent", 30, 400, 5],
      ["drawRight", "Reach right %", "how far it reaches right, in percent", 30, 400, 5],
    ],
    "Pink in the drawing light": [
      ["pinkStrength", "Brightness", "pink under the drawing's light, 0 = no pink", 0, 1.5, 0.05],
      ["pinkStart", "Fade starts at %", "where the pink begins to fade: 0 = middle, 100 = the paper's edge", 0, 150, 5],
      ["pinkEnd", "Fade ends at %", "where the pink is gone: 100 = the paper's edge", 50, 300, 5],
      ["pinkCurve", "Fade curve", "shape of the pink's fade: 1 = even, higher = drops quickly, lower = holds on longer", 0.2, 4, 0.05],
    ],
    "Lower screen light": [
      ["light", "Light", '"plain" = none, "lamp" = behind the tiles, "follow" = at the stylus, "pulse" = rings', ["plain", "lamp", "follow", "pulse"]],
      ["lightColour", "Colour", '"yellow", "pink" or "grey" = fades in that one colour, "palette" = through all colours', ["yellow", "pink", "grey", "palette"]],
      ["lightStrength", "Brightness", "brightness at its centre", 0, 1.5, 0.05],
      ["lightStart", "Fade starts at", "where the fade begins, in game pixels from its centre (lamp and follow)", 0, 400, 10],
      ["lightEnd", "Fade ends at", "where the light is gone, in game pixels from its centre (lamp and follow)", 100, 900, 10],
      ["lightCurve", "Fade curve", "shape of the fade: 1 = even, higher = drops quickly, lower = holds on longer", 0.2, 4, 0.05],
    ],
    "Glow around padlock and photos": [
      ["glow", "Strength", "0 = none", 0, 2, 0.05],
      ["glowSize", "Size", "how far it reaches", 10, 120, 5],
      ["glowColour", "Colour", '"own" = the picture\'s colours, or "yellow", "pink", "grey"', ["own", "yellow", "pink", "grey"]],
      ["glowMotion", "Movement (upper screen)", '"still", "breathe" or "flicker"', ["still", "breathe", "flicker"]],
    ],
    "Dithering": [
      ["cell", "Pixel size", "size of one big pixel, in game pixels (the game is 720 wide)", 1, 10, 0.5],
      ["matrix", "Dot pattern", "dot pattern: 2 = coarse checkerboard, 4 = classic, 8 = finest steps", [2, 4, 8], (n) => `${n} x ${n}`],
      ["softness", "Softness", "0 = flat colour bands, 1 = dithered all the way", 0, 1, 0.05],
      ["shade", "Dots on flat areas", "light over the whole screen: higher = more dots on flat areas", 0, 2.5, 0.05],
      ["bias", "Dark / light", "moves everything towards dark (-) or light (+)", -1, 1, 0.05],
      ["bleed", "Edge break-up", "how much line and text edges break up into dots", 0, 1, 0.02],
      ["boil", "Jitter", "hand-redrawn jitter of lines and pictures, 0 = still", 0, 8, 0.1],
      ["beatsPerSecond", "Jitter speed", 'how often the drawing is "redrawn"', 1, 15, 1],
    ],
  };
  const SCREENS = [["intro", "intro"], ["home", "home"], ["coco", "coco talks"], ["doodle", "doodle app"], ["files", "file list"], ["angle", "hint photo"], ["lock", "padlock"], ["password", "password"],
    ["gallery", "gallery"], ["bird", "bird photo"], ["glitch", "glitch"], ["case", "stickers"], ["end", "end"]];

  // Changes survive a reload, unless config.js itself was edited since: then the file wins.
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && saved.defaults === DEFAULTS) Object.assign(D, saved.values);
  } catch { /* storage blocked or empty: start from config.js */ }
  function store() {
    try { localStorage.setItem(KEY, JSON.stringify({ defaults: DEFAULTS, values: { ...D, on: true } })); } catch { /* not saved */ }
  }

  const el = (tag, props = {}, ...children) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...children);
    return e;
  };
  const refresh = []; // functions that bring the controls in line with CONFIG.dither
  const update = () => { refresh.forEach((f) => f()); store(); };

  function slider([id, name, title, min, max, step]) {
    const value = el("output");
    const input = el("input", { type: "range", min, max, step });
    input.addEventListener("input", () => { D[id] = Number(input.value); update(); });
    refresh.push(() => { input.value = D[id]; value.textContent = D[id]; });
    return el("label", { className: "row", title }, el("span", { textContent: name }), value, input);
  }
  function buttons([id, name, title, options, show = String]) {
    return el("div", { className: "row", title }, el("span", { textContent: name }), el("div", { className: "choice" }, ...options.map((v) => {
      const b = el("button", { type: "button", textContent: show(v) });
      b.addEventListener("click", () => { D[id] = v; update(); });
      refresh.push(() => b.setAttribute("aria-pressed", D[id] === v));
      return b;
    })));
  }
  const groups = Object.entries(GROUPS).flatMap(([title, controls]) =>
    [el("h2", { textContent: title }), ...controls.map((c) => Array.isArray(c[3]) ? buttons(c) : slider(c))]);

  const colourRow = (key, what) => el("div", { className: "colours", title: "colours, dark to light" }, ...D[key].map((_, i) => {
    const c = el("input", { type: "color", ariaLabel: `${what} colour ${i + 1} of 5, dark to light` });
    c.addEventListener("input", () => { D[key][i] = c.value.toUpperCase(); update(); });
    refresh.push(() => { c.value = D[key][i]; });
    return c;
  }));
  const colours = colourRow("ramp", "Screen");
  // The light around the home wallpaper: its dark edge takes the first colour, its bright middle the last.
  const wallColours = colourRow("wallRamp", "Wallpaper light");
  const sameAsScreen = el("button", { type: "button", textContent: "same as screen" });
  sameAsScreen.addEventListener("click", () => { D.wallRamp.splice(0, 5, ...D.ramp); update(); });
  const fromEdges = el("button", { type: "button", textContent: "from image edges", title: "the colours along the dithered wallpaper's edges, as shown on the home screen, dark to light" });
  fromEdges.addEventListener("click", async () => {
    const colours = await window.DevGame.ditheredEdgeColours();
    if (colours) { D.wallRamp.splice(0, 5, ...colours); update(); }
  });
  const wallRow = el("div", { className: "row", title: "the light gradient around the home wallpaper, dark to light; the photo keeps the screen's colours" },
    el("span", { textContent: "Light gradient colours" }), wallColours, el("div", { className: "choice" }, fromEdges, sameAsScreen));

  // Where "back" sits: not a dither setting, so it is saved and reset on its own.
  const BACK = "without-a-trace.back", BACK_DEFAULT = CONFIG.backButton;
  try {
    const saved = JSON.parse(localStorage.getItem(BACK));
    if (saved && saved.defaults === BACK_DEFAULT) CONFIG.backButton = saved.value;
  } catch { /* start from config.js */ }
  window.DevGame.relayout();
  const backRow = el("div", { className: "row", title: 'where "back" sits on the lower screen' }, el("span", { textContent: "Back button" }),
    el("div", { className: "choice" }, ...["top", "bottom"].map((v) => {
      const b = el("button", { type: "button", textContent: v });
      b.addEventListener("click", () => {
        CONFIG.backButton = v;
        window.DevGame.relayout();
        try { localStorage.setItem(BACK, JSON.stringify({ defaults: BACK_DEFAULT, value: v })); } catch { /* not saved */ }
        refresh.forEach((f) => f());
      });
      refresh.push(() => b.setAttribute("aria-pressed", CONFIG.backButton === v));
      return b;
    })));

  const jumps = el("div", { className: "jumps" }, ...SCREENS.map(([id, name]) => {
    const b = el("button", { type: "button", textContent: name });
    b.addEventListener("click", () => window.DevGame.jump(id));
    return b;
  }));

  const compare = el("button", { type: "button", textContent: "hold: no filter" });
  const hold = (off) => () => { D.on = !off; };
  compare.addEventListener("pointerdown", hold(true));
  for (const type of ["pointerup", "pointercancel", "pointerleave", "blur"]) compare.addEventListener(type, hold(false));

  const reset = el("button", { type: "button", textContent: "reset" });
  reset.addEventListener("click", () => {
    Object.assign(D, JSON.parse(DEFAULTS));
    CONFIG.backButton = BACK_DEFAULT;
    try { localStorage.removeItem(BACK); } catch { /* nothing saved */ }
    window.DevGame.relayout();
    update();
  });

  function settings() {
    const lines = [["on", true, ""]];
    for (const [id, , note] of Object.values(GROUPS).flat()) lines.push([id, typeof D[id] === "string" ? `"${D[id]}"` : D[id], note]);
    lines.push(["ramp", D.ramp, "colours, dark to light"]);
    lines.push(["wallRamp", D.wallRamp, "the light gradient around the home wallpaper, dark to light (the photo keeps \"ramp\")"]);
    return `  backButton: "${CONFIG.backButton}",\n\n  dither: {\n${lines.map(([k, v, note]) => `    ${k}: ${Array.isArray(v) ? `[${v.map((c) => `"${c}"`).join(", ")}]` : v},${note ? " // " + note : ""}`).join("\n")}\n  },`;
  }
  const out = el("textarea", { readOnly: true, rows: 6, hidden: true, ariaLabel: "Settings to copy" });
  const copy = el("button", { type: "button", className: "main", textContent: "copy settings" });
  copy.addEventListener("click", async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(settings()); } catch { ok = false; }
    out.hidden = ok;
    if (!ok) { out.value = settings(); out.select(); } // clipboard blocked: show the text to copy by hand
    copy.textContent = ok ? "copied" : "copy the text below";
    setTimeout(() => { copy.textContent = "copy settings"; }, 2000);
  });

  const fps = el("span", { className: "fps" });
  const close = el("button", { type: "button", textContent: "close" });
  const panel = el("aside", { id: "dev", hidden: true, ariaLabel: "Dither settings" },
    el("header", {}, el("strong", { textContent: "dither" }), fps, close),
    el("h2", { textContent: "Layout" }), backRow,
    ...groups,
    el("div", { className: "row" }, el("span", { textContent: "Colours" }), colours),
    el("h2", { textContent: "Wallpaper" }), wallRow,
    el("div", { className: "actions" }, compare, reset, copy), out,
    el("div", { className: "row" }, el("span", { textContent: "Go to screen" }), jumps));
  if (window.DevGame.calm) panel.append(el("p", { textContent: "Your system asks for reduced motion, so jitter is off." }));
  document.body.append(panel);
  refresh.forEach((f) => f());

  function toggle(show = panel.hidden) {
    panel.hidden = !show;
    D.on = true;
    if (!show && panel.contains(document.activeElement)) document.activeElement.blur();
  }
  close.addEventListener("click", () => toggle(false));
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && panel.contains(e.target)) toggle(false);
    if (e.key !== "Tab" || panel.contains(e.target)) return; // inside the panel Tab moves between controls
    e.preventDefault();
    toggle();
  });
  addEventListener("hashchange", () => toggle(location.hash === "#dev"));
  if (location.hash === "#dev") toggle(true);

  let frames = 0, since = performance.now();
  requestAnimationFrame(function count(t) {
    frames++;
    if (t - since > 1000) { fps.textContent = Math.round(frames * 1000 / (t - since)) + " fps"; frames = 0; since = t; }
    requestAnimationFrame(count);
  });
})();
