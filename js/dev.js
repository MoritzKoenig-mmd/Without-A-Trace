"use strict";
// Dev mode: a panel to tune the dither filter while the game runs.
// Tab opens and closes it; index.html#dev opens it straight away (for phones).
// It only changes CONFIG.dither, which the filter reads on every frame.
(() => {
  if (!CONFIG.devMode) return;
  const D = CONFIG.dither;
  const KEY = "without-a-trace.dither";
  const DEFAULTS = JSON.stringify(D);

  // id, label, min, max, step, explanation (also used as comment in the copied settings)
  const SLIDERS = [
    ["cell", "Pixel size", 1, 10, 0.5, "size of one big pixel, in game pixels (the game is 720 wide)"],
    ["softness", "Softness", 0, 1, 0.05, "0 = flat colour bands, 1 = dithered all the way"],
    ["shade", "Dots on flat areas", 0, 2.5, 0.05, "light over the whole screen: higher = more dots on flat areas"],
    ["bias", "Dark / light", -1, 1, 0.05, "moves everything towards dark (-) or light (+)"],
    ["bleed", "Edge break-up", 0, 1, 0.02, "how much line and text edges break up into dots"],
    ["boil", "Jitter", 0, 8, 0.1, "hand-redrawn jitter of lines and pictures, 0 = still"],
    ["beatsPerSecond", "Jitter speed", 1, 15, 1, 'how often the drawing is "redrawn"'],
  ];
  const LIGHTS = ["plain", "lamp", "follow", "pulse"];
  const LIGHT_NOTE = 'light on the home and doodle screens: "plain", "lamp", "follow" (stylus, touch screen only) or "pulse"';
  const MATRIX_NOTE = "dot pattern: 2 = coarse checkerboard, 4 = classic, 8 = finest steps";
  const SCREENS = [["home", "home"], ["coco", "coco talks"], ["doodle", "doodle app"], ["lock", "padlock"], ["password", "password"],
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

  const sliders = SLIDERS.map(([id, name, min, max, step, title]) => {
    const value = el("output");
    const input = el("input", { type: "range", min, max, step });
    input.addEventListener("input", () => { D[id] = Number(input.value); update(); });
    refresh.push(() => { input.value = D[id]; value.textContent = D[id]; });
    return el("label", { className: "row", title }, el("span", { textContent: name }), value, input);
  });

  const choice = (id, title, options, name = String) => el("div", { className: "choice", title }, ...options.map((v) => {
    const b = el("button", { type: "button", textContent: name(v) });
    b.addEventListener("click", () => { D[id] = v; update(); });
    refresh.push(() => b.setAttribute("aria-pressed", D[id] === v));
    return b;
  }));
  const matrix = choice("matrix", MATRIX_NOTE, [2, 4, 8], (n) => `${n} x ${n}`);
  const light = choice("light", LIGHT_NOTE, LIGHTS);

  const colours = el("div", { className: "colours", title: "colours, dark to light" }, ...D.ramp.map((_, i) => {
    const c = el("input", { type: "color", ariaLabel: `Colour ${i + 1} of 5, dark to light` });
    c.addEventListener("input", () => { D.ramp[i] = c.value.toUpperCase(); update(); });
    refresh.push(() => { c.value = D.ramp[i]; });
    return c;
  }));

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
  reset.addEventListener("click", () => { Object.assign(D, JSON.parse(DEFAULTS)); update(); });

  function settings() {
    const lines = [["on", true, ""]];
    for (const [id, , , , , note] of SLIDERS) {
      lines.push([id, D[id], note]);
      if (id === "cell") lines.push(["matrix", D.matrix, MATRIX_NOTE]);
    }
    lines.push(["light", `"${D.light}"`, LIGHT_NOTE]);
    lines.push(["ramp", D.ramp, "colours, dark to light"]);
    return `  dither: {\n${lines.map(([k, v, note]) => `    ${k}: ${Array.isArray(v) ? `[${v.map((c) => `"${c}"`).join(", ")}]` : v},${note ? " // " + note : ""}`).join("\n")}\n  },`;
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
    el("div", { className: "row" }, el("span", { textContent: "Light (home and doodle)" }), light),
    ...sliders,
    el("div", { className: "row" }, el("span", { textContent: "Dot pattern" }), matrix),
    el("div", { className: "row" }, el("span", { textContent: "Colours" }), colours),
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
