"use strict";
(() => {
  // The game is 720 wide. Its height follows the screen: positions in this file are written
  // for the shortest version (1280), and arrange() moves them down on taller screens.
  const W = 720, BASE_H = 1280, FULL_H = Math.round(W * CONFIG.screen.height / CONFIG.screen.width);
  let H = FULL_H;
  const DARK = "#2B262B", SHADE = "#383438", GREY = "#675D69", YELLOW = "#FAEFA8", LILAC = "#F190FC";
  const BOTTOM = { x: 11, y: 640, w: 699, h: 630 }; // the touch screen; y and h are set by arrange()
  const down = { status: 0, picture: 0, hinge: 0, tiles: 0, middle: 0 }; // how far each part moves down

  const view = document.getElementById("game"); // what the player sees
  const layer = () => {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    return [c, c.getContext("2d")];
  };
  // Both layers go through the dither filter; ink is separate so text can hold still.
  const [canvas, ctx] = layer();    // picture: photos, gradients, stylus
  const [inkCanvas, ink] = layer(); // ink: lines, text, keyboard
  const filter = Dither.create(view, canvas, inkCanvas, CONFIG.dither);
  const plain = filter ? null : view.getContext("2d"); // no WebGL: show the smooth picture
  const place = { x: 0, y: 0, unit: 1, ratio: 1, width: 0, height: 0 }; // picture inside the window, in screen pixels
  const spoken = document.getElementById("spoken");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const T = CONFIG.time;
  const PASSWORD = CONFIG.catName.trim().toLowerCase();

  // ---------------------------------------------------------------- assets
  const img = {};
  const load = (n) => new Promise((ok, fail) => {
    const i = new Image();
    i.onload = () => { img[n] = i; ok(); };
    i.onerror = () => fail(new Error("Could not load image " + n));
    i.src = ASSETS[n];
  });

  const buffer = (w, h) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    return [c, g];
  };

  // ---------------------------------------------------------------- pixel font
  const GAP = 1, SPACE = 5, ROWS = 18;
  const textWidth = (s, k) => {
    let w = 0;
    for (const c of s) w += c === " " ? SPACE : FONT[c] ? FONT[c][0] + GAP : 0;
    return Math.max(0, w - GAP) * k;
  };
  function text(g, s, x, y, k, color) {
    g.fillStyle = color;
    for (const c of s) {
      if (c === " ") { x += SPACE * k; continue; }
      const f = FONT[c];
      if (!f) continue;
      f[1].split("/").forEach((hex, row) => {
        const bits = parseInt(hex, 16);
        for (let i = 0; i < f[0]; i++) if (bits >> (f[0] - 1 - i) & 1) g.fillRect(x + i * k, y + row * k, k, k);
      });
      x += (f[0] + GAP) * k;
    }
  }
  function wrap(s, k, max) {
    const lines = [];
    let line = "";
    for (const w of s.split(" ")) {
      const next = line ? line + " " + w : w;
      if (textWidth(next, k) > max && line) { lines.push(line); line = w; } else line = next;
    }
    return lines.concat(line);
  }

  // ---------------------------------------------------------------- tones
  // Plain transparency: the dither filter turns every in-between tone into dots.
  function faded(amount, paint) {
    ctx.globalAlpha = Math.max(0, Math.min(1, amount));
    paint();
    ctx.globalAlpha = 1;
  }

  // The light a picture throws around itself: a very blurred copy, by default in its own colours.
  const TINTS = { yellow: YELLOW, pink: LILAC, grey: GREY };
  const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const brightness = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  const glows = {}; // one per picture, made again when its settings change
  function glowOf(name, w, h) {
    const { glowSize: size, glowColour: colour } = CONFIG.dither, made = size + colour;
    if (glows[name] && glows[name].made === made) return glows[name];
    const step = Math.max(4, size / 5), reach = size * 4; // small copy: one pixel stands for `step`
    const cols = Math.ceil((w + reach * 2) / step), rows = Math.ceil((h + reach * 2) / step);
    const [c, g] = buffer(cols, rows);
    g.imageSmoothingEnabled = true;
    g.fillStyle = DARK;
    g.fillRect(0, 0, cols, rows);
    g.drawImage(img[name], reach / step, reach / step, w / step, h / step);
    const data = g.getImageData(0, 0, cols, rows), px = data.data;
    const sigma = size / step, R = Math.ceil(sigma * 2.4);
    const weights = Array.from({ length: R * 2 + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sigma * sigma))), total = weights.reduce((a, b) => a + b);
    for (const [next, length, lines, jump] of [[4, cols, rows, cols * 4], [cols * 4, rows, cols, 4]]) { // sideways, then up and down
      const from = Float32Array.from(px);
      for (let l = 0; l < lines; l++) for (let i = 0; i < length; i++) for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        for (let k = -R; k <= R; k++) sum += weights[k + R] * from[l * jump + Math.max(0, Math.min(length - 1, i + k)) * next + ch];
        px[l * jump + i * next + ch] = sum / total;
      }
    }
    if (TINTS[colour]) { // keep the brightness, replace the colour
      const dark = channels(DARK), tint = channels(TINTS[colour]), lo = brightness(...dark), hi = brightness(...channels(YELLOW));
      for (let i = 0; i < px.length; i += 4) {
        const t = Math.min(1, 1.6 * Math.max(0, brightness(px[i], px[i + 1], px[i + 2]) - lo) / (hi - lo));
        for (let ch = 0; ch < 3; ch++) px[i + ch] = dark[ch] + (tint[ch] - dark[ch]) * t;
      }
    }
    g.putImageData(data, 0, 0);
    return (glows[name] = { made, c, reach });
  }
  function wobble() { // movement of the upper screen's light, around 1
    const motion = CONFIG.dither.glowMotion, t = Math.floor(now / 100) * 100; // in steps, like the drawings
    if (calm || motion === "still") return 1;
    if (motion === "breathe") return 0.8 + 0.2 * Math.sin(t / 700);
    return 0.82 + 0.1 * Math.sin(t / 190) + 0.08 * Math.sin(t / 83 + 2); // flicker: uneven but mild, no flashing
  }
  function drawGlow(name, x, y, w, h) {
    const strength = CONFIG.dither.glow * wobble();
    if (strength <= 0) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, BOTTOM.y - 5); ctx.clip(); // the touch screen has its own light
    ctx.globalCompositeOperation = "lighten";
    ctx.globalAlpha = Math.min(1, strength);
    const { c, reach } = glowOf(name, w, h), draw = () => ctx.drawImage(c, x - reach, y - reach, w + reach * 2, h + reach * 2);
    draw();
    if (strength > 1) { ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = Math.min(1, (strength - 1) * 0.6); draw(); }
    ctx.restore();
  }
  // One falloff for every light: full until `start`, gone at `end`; `curve` bends the way down.
  const falloff = (d, start, end, curve) => d <= start ? 1 : d >= end ? 0 : Math.pow(1 - (d - start) / (end - start), curve);
  const ONE_COLOUR = { grey: 2, pink: 3, yellow: 4 }; // places in the palette, for the filter
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const PAPER = { x: 57, y: 128 };
  const showsDrawing = (screen) => screen === "home" || screen === "doodle";

  // The drawing: a pool of light with the pencil lines on top. Painted small and enlarged, which keeps it smooth.
  const [pool, poolg] = buffer(90, 102);
  let pencil = null;
  function pencilOnly() { // paper.png as a filter: paper = white, pencil = black
    if (pencil) return pencil;
    const { width: w, height: h } = img.paper, [c, g] = buffer(w, h);
    const full = brightness(...channels(YELLOW)), line = brightness(...channels(GREY));
    g.drawImage(img.paper, 0, 0);
    const data = g.getImageData(0, 0, w, h), px = data.data;
    for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 255 * (brightness(px[i], px[i + 1], px[i + 2]) - line) / (full - line);
    g.putImageData(data, 0, 0);
    return (pencil = c);
  }
  // Returns a function that tells how much main light and pink there is at a point of the upper screen.
  function drawingLight() {
    const D = CONFIG.dither, { width: w, height: h } = img.paper, x = PAPER.x + w / 2, y = PAPER.y + down.picture + h / 2;
    const up = wobble() * Math.min(1, (now - s.litAt) / 500); // comes up like a lamp
    const power = 2 + 18 * (1 - D.drawCorners / 100) ** 3; // 2 = oval, 20 = nearly square
    const half = (length, reach) => length / 2 * reach / 100 * D.drawSize / 100;
    const left = half(w, D.drawLeft), right = half(w, D.drawRight), top = half(h, D.drawTop), bottom = half(h, D.drawBottom);
    return (px, py) => {
      const nx = Math.abs(px - x) / (px < x ? left : right), ny = Math.abs(py - y) / (py < y ? top : bottom);
      const r = 100 * Math.pow(nx ** power + ny ** power, 1 / power); // 0 in the middle, 100 at the edge
      return [
        Math.min(1, up * D.drawStrength * falloff(r, D.drawStart, D.drawEnd, D.drawCurve)),
        Math.min(1, up * D.pinkStrength * falloff(r, D.pinkStart, D.pinkEnd, D.pinkCurve)),
      ];
    };
  }
  function drawPaper() {
    const D = CONFIG.dither, lightAt = drawingLight();
    const amounts = filter && ONE_COLOUR[D.drawColour]; // the filter makes the colours: red = main light, green = pink
    const dark = channels(DARK), colour = channels(TINTS[D.drawColour] || YELLOW);
    const CELL = 8, data = poolg.createImageData(pool.width, pool.height), px = data.data;
    for (let j = 0; j < pool.height; j++) for (let i = 0; i < pool.width; i++) {
      const [main, pink] = lightAt((i + 0.5) * CELL, (j + 0.5) * CELL);
      px.set([...(amounts ? [255 * main, 255 * pink, 0] : mix(dark, colour, main)), 255], (j * pool.width + i) * 4);
    }
    poolg.putImageData(data, 0, 0);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, BOTTOM.y - 5); ctx.clip(); // the touch screen has its own light
    ctx.drawImage(pool, 0, 0, pool.width * CELL, pool.height * CELL);
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(pencilOnly(), PAPER.x, PAPER.y + down.picture);
    ctx.restore();
  }

  // Hand-drawn frame in 3px cells, like the app tiles
  const frames = {};
  function handFrame(w, h) {
    const id = w + "x" + h;
    if (frames[id]) return frames[id];
    const [c, g] = buffer(w, h), P = 3, r = 24;
    const inset = (x, y) => 8 + 3 * Math.sin(x / 61 + y / 47) + 2 * Math.sin(x / 23 - y / 31);
    const pts = [];
    for (let x = r; x <= w - r; x += P) pts.push([x, inset(x, 0)]);
    for (let a = -90; a <= 0; a += 4) pts.push([w - r - 6 + r * Math.cos(a * Math.PI / 180), r + 6 + r * Math.sin(a * Math.PI / 180)]);
    for (let y = r; y <= h - r; y += P) pts.push([w - inset(w, y), y]);
    for (let a = 0; a <= 90; a += 4) pts.push([w - r - 6 + r * Math.cos(a * Math.PI / 180), h - r - 6 + r * Math.sin(a * Math.PI / 180)]);
    for (let x = w - r; x >= r; x -= P) pts.push([x, h - inset(x, h)]);
    for (let a = 90; a <= 180; a += 4) pts.push([r + 6 + r * Math.cos(a * Math.PI / 180), h - r - 6 + r * Math.sin(a * Math.PI / 180)]);
    for (let y = h - r; y >= r; y -= P) pts.push([inset(0, y), y]);
    for (let a = 180; a <= 270; a += 4) pts.push([r + 6 + r * Math.cos(a * Math.PI / 180), r + 6 + r * Math.sin(a * Math.PI / 180)]);
    const trace = () => { g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); };
    g.fillStyle = DARK;
    trace();
    g.fill();
    const snap = (v) => Math.round(v / P) * P;
    g.fillStyle = YELLOW;
    pts.forEach(([x, y]) => g.fillRect(snap(x) - 1, snap(y) - 1, P + 2, P + 2));
    return (frames[id] = c);
  }

  // ---------------------------------------------------------------- state
  const ORDER = ["home", "doodle", "files", "lock", "password", "gallery"];
  const INTERACTIVE = new Set(ORDER);
  let s, now = performance.now();

  function reset() {
    s = {
      screen: "home", since: now,
      seen: new Set(["home"]), // each new screen uses up one battery mark
      typed: "", typedAt: 0, wrong: 0, shakeAt: -1e9,
      pressed: null, held: false, repeatAt: 0, layer: "letters", shift: false,
      file: null, // the picture opened from the file list
      photo: null, refuse: null, clueAt: -1e9,
      speech: null, after: null, locked: false,
      stylus: { x: 465, y: 1006 + down.tiles, tx: 465, ty: 1006 + down.tiles },
      fade: null, litAt: now,
    };
    say(CONFIG.coco.start);
  }

  const BATTERY = CONFIG.battery;
  function marksLeft() {
    // Screens alone never empty the battery: one try is always left. The padlock and the gallery are free.
    const opened = ["doodle", "files", "password"].filter((n) => s.seen.has(n)).length;
    const atPassword = Math.max(BATTERY.wrongPassword, BATTERY.full - opened * BATTERY.newScreen);
    return Math.max(0, atPassword - s.wrong * BATTERY.wrongPassword);
  }
  const clock = () => s.seen.has("lock") ? "clock_2035" : s.seen.has("doodle") ? "clock_2034" : "clock_2033";

  function snapshot() {
    const [c, g] = buffer(W, H);
    g.drawImage(canvas, 0, 0);
    g.drawImage(inkCanvas, 0, 0);
    return c;
  }
  function go(screen, fadeMs = 280) {
    s.fade = { from: snapshot(), at: now, ms: fadeMs, lowerOnly: showsDrawing(s.screen) || showsDrawing(screen) };
    if (!showsDrawing(s.screen)) s.litAt = now;
    s.screen = screen;
    s.since = now;
    s.pressed = null;
    s.seen.add(screen);
  }

  // ---------------------------------------------------------------- Coco's speech
  function say(lines, { then = null, blocking = false } = {}) {
    s.speech = { lines, i: 0, at: now, letters: 0, blocking, then };
    spoken.textContent = lines.join(" ");
  }
  const lineDone = () => s.speech.letters >= s.speech.lines[s.speech.i].length;
  function nextLine() {
    const p = s.speech;
    if (p.i < p.lines.length - 1) { p.i++; p.at = now; p.letters = 0; return; }
    s.speech = null;
    if (p.then) p.then();
  }
  function updateSpeech() {
    const p = s.speech;
    if (!p) return;
    const line = p.lines[p.i], shown = Math.min(line.length, Math.floor((now - p.at) / T.perLetter));
    if (shown > p.letters) {
      p.letters = shown;
      if (line[shown - 1] !== " " && shown % 2) Sound.letter();
    }
    if (now - p.at > line.length * T.perLetter + T.lineStays) nextLine();
  }
  // Returns true when the tap was used up by the speech box.
  function tapSpeech() {
    const p = s.speech;
    if (!p) return false;
    if (!lineDone()) { p.letters = p.lines[p.i].length; p.at = now - p.letters * T.perLetter; return true; }
    const more = p.blocking || p.i < p.lines.length - 1;
    nextLine();
    return more;
  }

  // ---------------------------------------------------------------- actions
  const inside = (p, r) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
  const TILE_BASE = {
    draw: { x: 218, y: 790, w: 340, h: 340 },
    left: { x: 11, y: 850, w: 148, h: 240 },
    right: { x: 580, y: 850, w: 130, h: 240 },
    trace: { x: 50, y: 828, w: 312, h: 244 },
    spy: { x: 364, y: 828, w: 312, h: 244 },
  };
  const PHOTOS_BASE = [
    { name: "bird", x: 81, y: 719, w: 275, h: 206 },
    { name: "flowers", x: 366, y: 719, w: 275, h: 206 },
    { name: "forest", x: 81, y: 956, w: 275, h: 206 },
    { name: "portrait", x: 366, y: 956, w: 275, h: 206 },
  ];
  const REST_BASE = [ // photos cut off by the screen edge: visible, not openable
    { x: 81, y: 1193, w: 275, h: 77 }, { x: 366, y: 1193, w: 275, h: 77 },
  ];
  const END_BUTTON = { x: 190, y: 680, w: 340, h: 110 };
  const ROW_LINES = [640, 732, 843, 954, 1065, 1176, 1270]; // file list: edges of the rows
  const LIST = { left: 64, icon: 76, name: 195, lock: 626, bar: { x: 22, y: 8, w: 27, h: 111 } };
  let TILE, PHOTOS, REST, FILES;

  function arrange(height) {
    H = height;
    const extra = H - BASE_H; // 278 on an iPhone 13
    down.status = Math.round(extra * 0.28);  // clear of the notch
    down.picture = Math.round(extra * 0.45);
    down.hinge = Math.round(extra * 0.62);
    down.tiles = Math.round(extra * 0.78);
    down.middle = Math.round(extra / 2);
    BOTTOM.y = 640 + down.hinge;
    BOTTOM.h = H - 10 - BOTTOM.y;
    END_BUTTON.y = 680 + down.middle;
    TILE = Object.fromEntries(Object.entries(TILE_BASE).map(([n, r]) => [n, { ...r, y: r.y + down.tiles }]));
    const grow = BOTTOM.h / 630; // the photo grid grows with the touch screen
    const bigger = (r) => ({ ...r, x: Math.round(361 + (r.x - 361) * grow), y: Math.round(BOTTOM.y + (r.y - 640) * grow), w: Math.round(r.w * grow), h: Math.round(r.h * grow) });
    PHOTOS = PHOTOS_BASE.map(bigger);
    REST = REST_BASE.map(bigger);
    const line = ROW_LINES.map((y) => Math.round(BOTTOM.y + (y - 640) * grow)); // the rows grow with it too
    FILES = CONFIG.files.slice(0, 6).map((f, i) => ({ ...f, x: LIST.left, y: line[i], w: 710 - LIST.left, h: line[i + 1] - line[i] }));
    Keyboard.place(Math.round(extra * 0.86), down.hinge + Math.round(extra * 0.05)); // keys stay clear of the home bar
    for (const c of [canvas, inkCanvas]) { c.width = W; c.height = H; } // this also resets the settings below
    ctx.imageSmoothingEnabled = true; // pictures are smooth; only the filter makes pixels
    ink.imageSmoothingEnabled = false;
  }
  function moved(dy, paint) {
    for (const g of [ctx, ink]) { g.save(); g.translate(0, dy); }
    paint();
    for (const g of [ctx, ink]) g.restore();
  }

  function refuse(rect) { s.refuse = { rect, at: now }; Sound.nothing(); }

  function press(key, held = false) {
    if (key.k === "close") { Sound.tap(); go("doodle"); return; }
    if (s.screen === "lock") { s.speech = null; go("password"); }
    s.pressed = { key, at: now, upper: s.shift };
    s.held = held;
    Sound.key();
    if (key.k === "shift") s.shift = !s.shift;
    else if (key.k === "123") s.layer = "numbers";
    else if (key.k === "abc") s.layer = "letters";
    else if (key.k === "back") { erase(); s.repeatAt = now + 450; }
    else if (key.k === "enter") submit();
    else {
      if (s.typed.length < 14) { s.typed += s.shift ? key.k.toUpperCase() : key.k; s.typedAt = now; }
      s.shift = false;
    }
  }
  function erase() { s.typed = s.typed.slice(0, -1); s.typedAt = -1e9; }
  function holdKey() { // holding delete keeps deleting
    if (!s.held || !s.pressed || s.pressed.key.k !== "back" || now < s.repeatAt || !s.typed) return;
    erase();
    Sound.key();
    s.repeatAt = now + 90;
  }
  function submit() {
    if (!s.typed) { Sound.nothing(); return; }
    if (s.typed.trim().toLowerCase() === PASSWORD) { // capitals do not matter
      Sound.unlock();
      s.speech = null;
      go("gallery");
      return;
    }
    s.wrong++;
    s.typed = "";
    s.shakeAt = now;
    Sound.wrong();
    const left = marksLeft(), lines = CONFIG.coco.wrong;
    if (left <= 0) batteryEmpty();
    else if (left <= BATTERY.wrongPassword) say(CONFIG.coco.batteryLow);
    else say(lines[Math.min(s.wrong, lines.length) - 1]);
  }
  function batteryEmpty() {
    s.speech = null;
    Sound.off();
    s.screen = "dead";
    s.since = now;
    s.shot = snapshot();
    s.locked = true;
    s.after = { at: now + 1300, run: () => say(CONFIG.coco.batteryEmpty, { blocking: true, then: end }) };
  }
  function restPen() { // only the tip shows at the bottom edge, so the keyboard is free
    const p = s.stylus;
    p.restFrom = { x: p.tx, y: p.ty }; // it stays there until the pointer really moves away from here
    p.tx = 465;
    p.ty = H - 56;
  }
  function openFile(row) {
    if (row.kind === "folder") return refuse(row);
    Sound.tap();
    if (row.kind === "picture") { s.file = row.photo; return; }
    s.speech = null;
    restPen();
    if (s.seen.has("password")) return go("password");
    const first = !s.seen.has("lock");
    go("lock");
    if (first) say(CONFIG.coco.lock);
  }
  function openPhoto(p) {
    s.photo = p.name;
    if (p.name !== "bird") { Sound.tap(); return; }
    s.locked = true; // from here the night runs on by itself
    foundClue();
    s.speech = null;
    s.after = { at: now + 900, run: () => say(CONFIG.coco.bird, { blocking: true, then: startGlitch }) };
  }
  function foundClue() { s.clueAt = now; Sound.clue(); }
  function startGlitch() {
    draw(); // redraw without the speech box, then melt that picture
    s.shot = snapshot();
    s.screen = "glitch";
    s.since = now;
    Sound.glitch(T.glitch / 1000);
    s.after = { at: now + T.glitch, run: () => { s.screen = "black"; s.since = now; s.locked = false; } };
  }
  function closeConsole() {
    Sound.close();
    s.locked = true;
    ink.clearRect(0, 0, W, H); // drop the hint so it doesn't ghost through the reveal
    go("case", 1100);
    s.after = { at: now + 1100 + T.lookAtStickers, run: () => {
      foundClue();
      s.after = { at: now + 700, run: () => say(CONFIG.coco.stickers, { blocking: true, then: end }) };
    } };
  }
  function end() {
    go("end", 1400);
    s.locked = true;
    s.after = { at: now + 1400, run: () => { s.locked = false; spoken.textContent = CONFIG.endTitle; } };
  }

  function tap(p) {
    const typing = (s.screen === "lock" || s.screen === "password") && p.y >= BOTTOM.y;
    if (!typing && tapSpeech()) return; // Coco's box never blocks the keyboard
    if (s.locked) return;
    if (s.screen === "black") return closeConsole();
    if (s.screen === "end") { if (inside(p, END_BUTTON)) { Sound.tap(); restart(); } return; }
    if (p.y < BOTTOM.y) return; // only the lower screen is a touch screen
    if (s.screen === "home") {
      if (inside(p, TILE.draw)) { Sound.tap(); s.speech = null; go("doodle"); }
      else if (inside(p, TILE.left)) refuse(TILE.left);
      else if (inside(p, TILE.right)) refuse(TILE.right);
    } else if (s.screen === "doodle") {
      if (inside(p, TILE.trace)) { refuse(TILE.trace); say(CONFIG.coco.leaveTrace); }
      else if (inside(p, TILE.spy)) {
        Sound.tap();
        s.speech = null;
        s.file = null;
        go("files");
      }
    } else if (s.screen === "files") {
      const row = FILES.find((r) => inside(p, r));
      if (row) openFile(row);
    } else if (s.screen === "lock" || s.screen === "password") {
      const key = Keyboard.find(p, s.layer);
      if (key) press(key, true);
    } else if (s.screen === "gallery") {
      const photo = PHOTOS.find((r) => inside(p, r)), rest = REST.find((r) => inside(p, r));
      if (photo) openPhoto(photo);
      else if (rest) refuse(rest);
    }
  }
  function restart() {
    const from = snapshot();
    reset();
    s.fade = { from, at: now, ms: 600, lowerOnly: true };
  }

  // ---------------------------------------------------------------- drawing
  const shake = (at, ms = 260) => now - at < ms ? Math.round(Math.sin((now - at) / 18) * 5 * (1 - (now - at) / ms)) : 0;

  const darkCopies = {};
  function darkCopy(name) {
    if (darkCopies[name]) return darkCopies[name];
    const [c, g] = buffer(img[name].width, img[name].height);
    g.drawImage(img[name], 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = DARK;
    g.fillRect(0, 0, c.width, c.height);
    return (darkCopies[name] = c);
  }
  function drawStatus() {
    // Yellow on dark. Where the drawing's light shines behind it: with a dark outline, on bright light all dark.
    const lightAt = showsDrawing(s.screen) && drawingLight();
    const put = (name, middle, draw) => {
      const light = lightAt ? Math.max(...lightAt(middle, 55 + down.status)) : 0;
      return {
        outline() {
          if (light <= 0.05 || light > 0.6) return;
          for (const dx of [-5, 0, 5]) for (const dy of [-5, 0, 5]) draw(darkCopy(name), dx, dy);
        },
        fill() { draw(light > 0.6 ? darkCopy(name) : img[name], 0, 0); },
      };
    };
    const parts = [put(clock(), 612, (image, dx, dy) => ink.drawImage(image, 540 + dx, 30 + dy))];
    const left = marksLeft();
    for (let i = 0; i < left; i++) {
      const x = 34 + i * 15.7;
      const part = Math.min(1, left - i); // the last mark gets shorter as it drains
      if (left <= BATTERY.wrongPassword && !calm && now % 900 < 300) continue; // last try: blink
      const h = Math.round(54 * part);
      parts.push(put("tally", 60, (image, dx, dy) => ink.drawImage(image, 0, 54 - h, 18, h, Math.round(x) + dx, 30 + 54 - h + dy, 18, h)));
    }
    for (const part of parts) part.outline(); // all outlines first, so none covers its neighbour
    for (const part of parts) part.fill();
  }
  function drawCatName() {
    const k = 4, w = textWidth(CONFIG.catName, k), x = Math.round(414 - w / 2), y = 134;
    text(ink, CONFIG.catName, x, y, k, DARK); // the password: must stay readable where the light fades
    for (let i = 0; i < 9; i++) ink.fillRect(438 + i * 4, 206 + i * 4 - (i > 5 ? 3 : 0), 4, 4); // little line to the cat
  }
  const wave = (x) => x < 290 ? 323 - 7 * Math.sin((x - 137) / 153 * Math.PI) : 322 + 52 * (1 - Math.cos(Math.min(1, (x - 290) / 200) * Math.PI)) / 2;
  function drawTyped() {
    text(ink, CONFIG.passwordLabel, 96, 204, 3, LILAC);
    let x = 137;
    [...s.typed].forEach((c, i) => {
      const y = Math.round(wave(x)), fresh = i === s.typed.length - 1 && now - s.typedAt < 800;
      ink.fillStyle = YELLOW;
      if (fresh) text(ink, c, x - 8, y - 26, 3, YELLOW);
      else { ink.fillRect(x - 6, y - 3, 12, 6); ink.fillRect(x - 3, y - 6, 6, 12); }
      x += 24;
    });
    if (now % 1000 < 600) {
      ink.fillStyle = LILAC;
      for (let i = 0; i < 14; i++) ink.fillRect(x - 6 + i, Math.round(wave(x)) + 18 - i * 3, 4, 3);
    }
  }

  function icon(rows, x, y, k, color) {
    ink.fillStyle = color;
    rows.forEach((row, j) => [...row].forEach((c, i) => { if (c === "#") ink.fillRect(x + i * k, y + j * k, k, k); }));
  }
  const SHIFT = ["....#....", "...###...", "..#####..", ".#######.", "#########", "..#####..", "..#####..", "..#####.."];
  const ERASE = ["...########", "..#########", ".###.###.##", "#####.#.###", "######.####", "#####.#.###", ".###.###.##", "..#########", "...########"];
  const BACK = ["...#....", "..##....", ".#######", "########", ".#######", "..##....", "...#...."];

  function keyShape(x, y, w, h, color, r = 12) {
    ink.fillStyle = color;
    ink.beginPath();
    ink.moveTo(x + r, y);
    ink.arcTo(x + w, y, x + w, y + h, r);
    ink.arcTo(x + w, y + h, x, y + h, r);
    ink.arcTo(x, y + h, x, y, r);
    ink.arcTo(x, y, x + w, y, r);
    ink.fill();
  }
  const label = (t, key, k, color) => text(ink, t, Math.round(key.x + (key.w - textWidth(t, k)) / 2), Math.round(key.y + key.h / 2 - 8.5 * k), k, color);

  function drawKeyboard() {
    let popup = null;
    for (const key of Keyboard.LAYERS[s.layer]) {
      const down = s.pressed && s.pressed.key === key && (s.held || now - s.pressed.at < 130);
      if (key.kind === "bar") {
        icon(BACK, key.x + 14, key.y + 27, 4, YELLOW);
        text(ink, "back", key.x + 62, key.y + 12, 3, YELLOW);
        continue;
      }
      ink.fillStyle = DARK; // shadow under the key
      ink.fillRect(key.x + 4, key.y + key.h - 8, key.w - 8, 14);
      const fill = key.kind === "go" ? (down ? YELLOW : LILAC) : down && key.kind !== "char" ? LILAC : key.kind === "special" ? SHADE : GREY;
      keyShape(key.x, key.y, key.w, key.h, fill);
      if (key.k === "shift") icon(SHIFT, key.x + (key.w - 36) / 2, key.y + 36, 4, s.shift ? LILAC : YELLOW);
      else if (key.k === "back") icon(ERASE, key.x + (key.w - 44) / 2, key.y + 35, 4, YELLOW);
      else if (key.kind === "go") label("go", key, 4, DARK);
      else if (key.kind === "space") label("space", key, 3, YELLOW);
      else if (key.kind === "special") label(key.k, key, 3, YELLOW);
      else label(s.shift ? key.k.toUpperCase() : key.k, key, 4, YELLOW);
      if (down && key.kind === "char") popup = key;
    }
    return popup;
  }
  function drawPopup(key) { // the enlarged letter above a pressed key; drawn over the stylus
    const w = 96, x = Math.max(BOTTOM.x + 4, Math.min(BOTTOM.x + BOTTOM.w - w - 4, key.x + key.w / 2 - w / 2)), y = key.y - 118;
    keyShape(key.x, key.y - 16, key.w, key.h + 16, YELLOW);
    keyShape(x, y, w, 122, YELLOW, 18);
    const t = s.pressed.upper ? key.k.toUpperCase() : key.k;
    text(ink, t, Math.round(x + (w - textWidth(t, 6)) / 2), y + 8, 6, DARK);
  }
  function shiftInk(r, dx) { // nudge one part of the line layer sideways
    if (!dx) return;
    const [c, g] = buffer(r.w, r.h);
    g.drawImage(inkCanvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    ink.clearRect(r.x, r.y, r.w, r.h);
    ink.save();
    ink.beginPath(); ink.rect(r.x, r.y, r.w, r.h); ink.clip();
    ink.drawImage(c, r.x + dx, r.y);
    ink.restore();
  }
  function moveStylus() {
    const p = s.stylus, k = calm ? 1 : 0.45;
    p.x += (p.tx - p.x) * k;
    p.y += (p.ty - p.y) * k;
  }
  function drawStylus() {
    const p = s.stylus;
    ink.save();
    ink.beginPath(); ink.rect(BOTTOM.x, BOTTOM.y, BOTTOM.w, BOTTOM.h); ink.clip();
    for (const [mode, alpha] of [["destination-out", 1], ["source-over", 250 / 255]]) { // cut out what it covers, then draw it; 250 = boils
      ink.globalCompositeOperation = mode;
      ink.globalAlpha = alpha;
      ink.drawImage(img.stylus, Math.round(p.x) - 11, Math.round(p.y) - 2); // the tip sits on the pointer
    }
    ink.restore();
  }
  function drawSpeech() {
    const p = s.speech;
    if (!p) return;
    const k = 3, lh = 52, lines = wrap(p.lines[p.i], k, 560);
    const w = 642, h = lines.length * lh + 50, x = 39;
    const y = s.screen === "case" ? 60 + down.status : s.screen === "dead" ? 540 + down.middle : BOTTOM.y - 34 - h;
    ink.drawImage(handFrame(w, h), x, y);
    let left = p.letters;
    lines.forEach((l, i) => {
      text(ink, l.slice(0, Math.max(0, left)), x + 38, y + 26 + i * lh, k, YELLOW);
      left -= l.length + 1;
    });
  }
  function clueGlow() { // found a clue: the whole window's edge lights up (drawn by the filter)
    const t = (now - s.clueAt) / 1300;
    return t < 0 || t >= 1 ? 0 : Math.min(1, t * 8) * Math.pow(1 - t, 1.5);
  }

  const COLS = 120, CW = W / COLS;
  const drift = Array.from({ length: COLS }, (_, i) => Math.sin(i * 0.31) + Math.sin(i * 0.83 + 2) * 0.8 + Math.sin(i * 2.1) * 0.5);
  const jitter = Array.from({ length: COLS }, () => Math.random());
  const [low, lowg] = buffer(COLS * 2, Math.round(H / 3));
  function drawGlitch() {
    const t = Math.min(1, (now - s.since) / T.glitch), DOT = CONFIG.dither.cell;
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, W, H);
    if (calm) { // reduced motion: hold the melted picture, then dissolve
      faded(t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4, () => ctx.drawImage(img.glitch, 0, 0, W, H));
      return;
    }
    const melted = t > 0.42;
    let src = melted ? img.glitch : s.shot;
    if (!melted && t > 0.12) { lowg.imageSmoothingEnabled = true; lowg.drawImage(src, 0, 0, low.width, low.height); src = low; }
    const sx = src.width / COLS;
    for (let i = 0; i < COLS; i++) {
      let off;
      if (!melted) off = drift[i] * 70 * Math.pow(t / 0.42, 2);
      else {
        const u = (t - 0.42) / 0.58, fall = Math.max(0, u - 0.3 - jitter[i] * 0.2) / 0.5;
        off = drift[i] * 6 * Math.sin(now / 90 + i) + fall * fall * (H + 100);
      }
      off = Math.round(off / DOT) * DOT;
      ctx.drawImage(src, i * sx, 0, sx, src.height, i * CW, off, CW, H);
      if (!melted && off > 0) { ctx.fillStyle = LILAC; ctx.fillRect(i * CW, 0, CW, off); }
      if (!melted && off < 0) ctx.drawImage(src, i * sx, src.height - 8, sx, 4, i * CW, H + off, CW, -off);
    }
  }
  function drawBlack() {
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, W, H);
    const t = now - s.since - T.hintAfter;
    if (t < 0) return;
    const glow = ctx.createLinearGradient(0, BOTTOM.y - 65, 0, BOTTOM.y + 55);
    glow.addColorStop(0, "rgba(241,144,252,0)");
    glow.addColorStop(0.5, LILAC);
    glow.addColorStop(1, "rgba(241,144,252,0)");
    ctx.fillStyle = glow;
    faded(Math.min(1, t / 900) * (calm ? 0.7 : 0.6 + 0.3 * Math.sin(t / 420)), () => ctx.fillRect(0, BOTTOM.y - 65, W, 120));
    const k = 3;
    if (t > 500) text(ink, CONFIG.closeHint, Math.round((W - textWidth(CONFIG.closeHint, k)) / 2), BOTTOM.y + 75, k, YELLOW);
  }
  function drawDead() {
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, W, H);
    const t = (now - s.since) / 420;
    if (t < 1) {
      const h = Math.max(4, Math.round(H * Math.pow(1 - t, 3) / 4) * 4);
      ctx.drawImage(s.shot, 0, (H - h) / 2, W, h);
    } else if (t < 1.6) { ink.fillStyle = YELLOW; ink.fillRect(W * (t - 1) / 1.2, H / 2 - 2, W * (1 - (t - 1) / 0.6), 4); }
  }
  function drawEnd() {
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, W, H);
    text(ink, CONFIG.endTitle, Math.round((W - textWidth(CONFIG.endTitle, 5)) / 2), 500 + down.middle, 5, YELLOW);
    const b = END_BUTTON;
    ink.drawImage(handFrame(b.w, b.h), b.x, b.y);
    text(ink, CONFIG.endButton, Math.round((W - textWidth(CONFIG.endButton, 3)) / 2), b.y + 30, 3, YELLOW);
  }

  // Light on the touch screen, home and doodle only (CONFIG.dither.light). Painted in smooth
  // tones behind the tiles; the filter turns it into dots.
  const CLEAR = "rgba(43,38,43,0)";
  function radial(x, y, r, stops) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(([at, color]) => g.addColorStop(at, color));
    return g;
  }
  function lightSource() {
    const kind = CONFIG.dither.light, t = calm ? 0 : Math.floor(now / 100) * 100; // moves in steps, like the drawings
    const spot = kind === "follow" ? s.stylus : { x: s.screen === "home" ? 382 : 361, y: 958 + down.tiles };
    return { kind, t, spot, breath: Math.sin(t / 900) };
  }
  function drawLight() {
    const { kind, t, spot, breath } = lightSource();
    if (kind === "plain") return;
    ctx.save();
    ctx.beginPath(); ctx.rect(BOTTOM.x, BOTTOM.y, BOTTOM.w, BOTTOM.h); ctx.clip();
    if (kind === "pulse") {
      for (let i = 0; i < 3; i++) { // rings running out from behind the tile
        const p = (t / 4200 + i / 3) % 1, r = 120 + p * 560, w = 95;
        ctx.globalAlpha = Math.min(1, CONFIG.dither.lightStrength * Math.min(1, p * 5) * Math.pow(1 - p, 0.8));
        ctx.fillStyle = radial(spot.x, spot.y, r + w, [[0, CLEAR], [Math.max(0, r - w) / (r + w), CLEAR], [r / (r + w), "#B876C0"], [1, CLEAR]]);
        ctx.fillRect(0, BOTTOM.y, W, BOTTOM.h);
      }
    } else {
      const D = CONFIG.dither, size = D.lightEnd + breath * 14, dark = channels(DARK), colour = channels(TINTS[D.lightColour] || LILAC);
      const steps = Array.from({ length: 17 }, (_, i) => [i / 16, `rgb(${mix(dark, colour, Math.min(1, D.lightStrength * falloff(i / 16 * size, D.lightStart, size, D.lightCurve))).map(Math.round)})`]);
      ctx.globalCompositeOperation = "lighten";
      ctx.fillStyle = radial(spot.x, spot.y, size, steps);
      ctx.fillRect(0, BOTTOM.y, W, BOTTOM.h);
    }
    ctx.restore();
  }

  // Which screens are lit in one colour only right now (for the filter)
  function oneColour() {
    const D = CONFIG.dither, on = showsDrawing(s.screen);
    return { upper: on && ONE_COLOUR[D.drawColour] || 0, lower: on && !s.fade && D.light !== "plain" && ONE_COLOUR[D.lightColour] || 0 };
  }

  function drawConsole() {
    const keys = s.screen === "lock" || s.screen === "password";
    moveStylus(); // before the light, which sits at its tip
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, W, H);
    const panel = ctx.createLinearGradient(0, BOTTOM.y, 0, H - 10);
    panel.addColorStop(0, oneColour().lower ? DARK : "#373337");
    panel.addColorStop(1, DARK);
    ctx.fillStyle = panel;
    ctx.fillRect(0, BOTTOM.y - 5, W, H);

    let popup = null;
    if (s.screen === "home" || s.screen === "doodle") {
      drawLight();
      drawPaper();
      moved(down.picture, drawCatName);
      ink.drawImage(s.screen === "home" ? img.ink_home : img.ink_doodle, 0, 640 + down.tiles);
      if (s.screen === "doodle") for (const [name, x] of [[CONFIG.tiles.trace, 208], [CONFIG.tiles.spy, 525]])
        text(ink, name, Math.round(x - textWidth(name, 2.4) / 2), 988 + down.tiles, 2.4, YELLOW); // 2.4: the widest that fits the tile
    }
    if (s.screen === "lock") {
      ctx.drawImage(img.lock, 0, down.hinge);
      drawGlow("lock", 0, down.hinge, 720, 640);
      ctx.drawImage(img.lock, 345, 355, 110, 165, 345, 355 + down.hinge, 110, 165); // the keyhole stays dark
    }
    if (s.screen === "password") {
      moved(down.picture, () => { ink.drawImage(img.ink_password, 0, 0); drawTyped(); });
      shiftInk({ x: 60, y: 200 + down.picture, w: 600, h: 250 }, 2 * shake(s.shakeAt, 420));
    }
    if (keys) popup = drawKeyboard();
    if (s.screen === "files") drawFiles();
    if (s.screen === "gallery") drawGallery();
    if (s.refuse) shiftInk(s.refuse.rect, shake(s.refuse.at));

    moved(down.status, drawStatus);
    ink.fillStyle = LILAC; // the console's edges
    for (const [x, y, w, h] of [[0, 0, W, 11], [0, BOTTOM.y - 10, W, 10], [0, H - 10, W, 10], [0, 0, 11, H], [710, 0, 10, H]]) ink.fillRect(x, y, w, h);
    drawStylus();
    if (popup) drawPopup(popup);
  }
  function outline(r, w, color) {
    ink.strokeStyle = color;
    ink.lineWidth = w;
    ink.strokeRect(r.x + w / 2, r.y + w / 2, r.w - w, r.h - w);
  }
  function drawCase() { // the closed console keeps its size; the dark room behind it fills the rest
    const edge = 635, room = H - (BASE_H - edge), cut = W * edge / room;
    ctx.drawImage(img.case, (W - cut) / 2, 0, cut, edge, 0, 0, W, room);
    ctx.drawImage(img.case, 0, edge, W, BASE_H - edge, 0, room, W, BASE_H - edge);
  }
  function drawBigPhoto(photo) { // on the upper screen
    const big = { x: 49, y: 127 + down.picture, w: 622, h: 464 };
    if (photo) drawGlow("photo_" + photo, big.x, big.y, big.w, big.h);
    if (photo) ctx.drawImage(img["photo_" + photo], big.x, big.y, big.w, big.h);
    outline(big, 4, YELLOW);
  }
  // The password as a drawing to be read from a flat angle: every letter far too tall and wider at the top.
  // Seen from below with the phone tilted, both cancel out and the letters look normal.
  function angleDrawing() {
    const w = 622, h = 464, [c, g] = buffer(w, h), { stretch, spread, scribble, gaps } = CONFIG.angle;
    g.fillStyle = YELLOW;
    g.fillRect(0, 0, w, h);

    const name = PASSWORD.toUpperCase(), [word, wg] = buffer(textWidth(name, 1), ROWS);
    text(wg, name, 0, 0, 1, YELLOW);
    const bits = wg.getImageData(0, 0, word.width, ROWS).data, on = (x, y) => x >= 0 && x < word.width && y >= 0 && y < ROWS && bits[(y * word.width + x) * 4 + 3] ? 1 : 0;
    const used = Array.from({ length: ROWS }, (_, y) => y).filter((y) => Array.from({ length: word.width }, (_, x) => on(x, y)).some(Boolean));
    const first = used[0], rows = used[used.length - 1] - first + 1;

    // Uses the full height. Names too long for the paper get narrower letters, so they need a flatter angle.
    const top = 10, bottom = h - 10, tall = bottom - top, middle = w / 2;
    const wide = Math.min((w - 40) / spread, tall / stretch / rows * word.width * 2 / (1 + spread)); // at the bottom
    const image = g.getImageData(0, 0, w, h), px = image.data, dark = channels(DARK);
    // Scribbles: flat strokes. Each has a rank from 0 to 1, spread evenly over neighbouring strokes, so from
    // the flat angle they blur into one grey. Letters draw more ranks than the paper around them. Beside the
    // word there are as many as in the word on average, in short pieces, so its place doesn't show.
    const STROKE = 4, random = (a, b) => { const r = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return r - Math.floor(r); };
    const share = bits.filter((v, i) => i % 4 === 3 && v && i >= first * word.width * 4 && i < (first + rows) * word.width * 4).length / (rows * word.width);
    const beside = share * (1 - gaps) + (1 - share) * scribble;
    const rank = (x, y, pieces) => {
      const line = Math.floor((y + 5 * Math.sin(x / 70 + y / 160)) / STROKE), at = x / 75 + random(line, 1) * 9, i = Math.floor(at), f = at - i, ease = f * f * (3 - 2 * f);
      const r = line * 0.618034 + 0.25 * (random(line, i + 5) * (1 - ease) + random(line, i + 6) * ease) + (pieces ? 0.5 * random(line, Math.floor(x / 17 + random(line, 2)) + 90) : 0);
      return r - Math.floor(r);
    };
    for (let y = top; y < bottom; y++) {
      const depth = 1 + (bottom - y) / tall * (spread - 1); // distance from the eye
      const v = first + rows * (1 - (1 - 1 / depth) / (1 - 1 / spread)) - 0.5, y0 = Math.floor(v), fy = v - y0;
      for (let x = 0; x < w; x++) {
        const hand = 1.6 * Math.sin(y / 37 + x / 90) + 0.8 * Math.sin(y / 13 + x / 41); // not ruler-straight
        const u = ((x + hand - middle) / (wide * depth) + 0.5) * word.width - 0.5, x0 = Math.floor(u), fx = u - x0;
        const there = (on(x0, y0) * (1 - fx) + on(x0 + 1, y0) * fx) * (1 - fy) + (on(x0, y0 + 1) * (1 - fx) + on(x0 + 1, y0 + 1) * fx) * fy;
        const letter = there > 0.5, edge = 14 * Math.sin(y * 0.7) + 14; // the scribble ends unevenly
        if (x < edge || x > w - edge) continue;
        const away = u < -1 || u > word.width;
        if (rank(x, y, away) < (away ? beside : letter ? 1 - gaps : scribble)) px.set(dark, (y * w + x) * 4);
      }
    }
    g.putImageData(image, 0, 0);
    return c;
  }
  function drawFiles() {
    if (s.file) drawBigPhoto(s.file); // empty until a picture is opened
    const middle = (r, h) => Math.round(r.y + (r.h - h) / 2);
    for (const r of FILES) {
      const open = r.kind === "picture" && r.photo === s.file; // the opened picture: pink row, dark text
      if (open) { ctx.fillStyle = LILAC; ctx.fillRect(r.x, r.y, r.w, r.h); }
      const name = r.kind === "picture" ? "icon_picture" : "icon_folder", icon = open ? darkCopy(name) : img[name];
      ink.drawImage(icon, LIST.icon, middle(r, icon.height));
      text(ink, r.name, LIST.name, middle(r, 51), 3, open ? DARK : YELLOW);
      if (r.kind === "locked") ink.drawImage(img.icon_lock, LIST.lock, middle(r, img.icon_lock.height));
    }
    ink.fillStyle = YELLOW;
    for (const r of FILES.slice(1)) ink.fillRect(r.x, r.y - 1, r.w, 3);
    ink.fillRect(LIST.left - 1, BOTTOM.y, 3, BOTTOM.h);
    ink.fillRect(LIST.bar.x, BOTTOM.y + LIST.bar.y, LIST.bar.w, LIST.bar.h); // scroll bar
  }
  function drawGallery() {
    drawBigPhoto(s.photo);
    PHOTOS.concat(REST).forEach((r, i) => {
      ctx.drawImage(img["thumb_" + i], r.x, r.y, r.w, r.h);
      outline(i < 4 ? r : { ...r, h: 200 }, 6, r.name && r.name === s.photo ? YELLOW : GREY);
    });
  }

  function draw() {
    ink.clearRect(0, 0, W, H);
    if (INTERACTIVE.has(s.screen)) drawConsole();
    else if (s.screen === "glitch") drawGlitch();
    else if (s.screen === "black") drawBlack();
    else if (s.screen === "dead") drawDead();
    else if (s.screen === "case") drawCase();
    else if (s.screen === "end") drawEnd();
    if (s.fade) {
      const t = (now - s.fade.at) / s.fade.ms;
      if (t >= 1) s.fade = null;
      else { // while fading, lines join the picture, so the new screen sharpens out of big pixels
        const top = s.fade.lowerOnly ? BOTTOM.y - 5 : 0;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, top, W, H); ctx.clip();
        ctx.drawImage(inkCanvas, 0, 0);
        ink.clearRect(0, top, W, H);
        faded(1 - t, () => ctx.drawImage(s.fade.from, 0, 0, W, H));
        ctx.restore();
      }
    }
    drawSpeech();
  }

  function frame(t) {
    now = t;
    if (s.after && now >= s.after.at) { const run = s.after.run; s.after = null; run(); }
    updateSpeech();
    holdKey();
    draw();
    // With the light at the stylus, the upper screen stays evenly dotted: all light is below.
    const evenTo = CONFIG.dither.light === "follow" && INTERACTIVE.has(s.screen) ? place.y + (BOTTOM.y - 5) * place.unit : 0;
    if (filter) filter.show(now, clueGlow(), calm, { evenTo, split: place.y + (BOTTOM.y - 5) * place.unit, ...oneColour() });
    else for (const c of [canvas, inkCanvas]) plain.drawImage(c, place.x, place.y, W * place.unit, H * place.unit);
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- input
  const at = (e) => ({
    x: (e.clientX * place.ratio - place.x) / place.unit,
    y: (e.clientY * place.ratio - place.y) / place.unit,
  });
  function aim(p, tapped = false) {
    if (p.y < BOTTOM.y) return;
    const from = s.stylus.restFrom;
    if (from && !tapped && Math.hypot(p.x - from.x, p.y - from.y) < 60) return; // a finger never holds quite still
    s.stylus.restFrom = null;
    s.stylus.tx = Math.max(BOTTOM.x, Math.min(BOTTOM.x + BOTTOM.w, p.x));
    s.stylus.ty = p.y;
  }
  function listen() {
    // Keep canvas drags in the game while allowing embedded taps in Safari.
    view.addEventListener("touchmove", (event) => {
      if (event.cancelable) event.preventDefault();
    }, { passive: false });
    const onPanel = (e) => e.target instanceof Element && e.target.closest("#dev"); // dev mode handles its own input
    addEventListener("pointermove", (e) => { if (!onPanel(e)) aim(at(e)); });
    addEventListener("pointerdown", (e) => {
      if (onPanel(e)) return;
      if (!e.isPrimary || e.button > 0) return;
      e.preventDefault();
      Sound.wake();
      const p = at(e);
      aim(p, true);
      tap(p);
    });
    for (const type of ["pointerup", "pointercancel", "blur"]) addEventListener(type, () => { s.held = false; });
    addEventListener("contextmenu", (e) => e.preventDefault());
    addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || onPanel(e)) return;
      Sound.wake();
      const name = { Backspace: "back", Enter: "enter", Escape: "close" }[e.key] || e.key.toLowerCase();
      if (s.locked) { if (!e.repeat && (name === "enter" || name === " ")) tapSpeech(); return; }
      if (s.screen === "lock" || s.screen === "password") {
        const layer = Object.keys(Keyboard.LAYERS).find((l) => Keyboard.LAYERS[l].some((k) => k.k === name));
        if (!layer) return;
        e.preventDefault();
        if (name.length === 1 && name !== " ") { s.layer = layer; s.shift = e.key !== name; }
        press(Keyboard.LAYERS[s.layer].find((k) => k.k === name));
      } else if (!e.repeat && (name === "enter" || name === " ")) {
        if (s.screen === "black") closeConsole();
        else if (s.screen === "end") restart();
      }
    });
  }
  function fit() {
    const phone = innerWidth < 500 && innerHeight > innerWidth;
    // On a phone the browser's bars take some height: use what is left, down to 9:16.
    const height = phone ? Math.round(Math.max(BASE_H, Math.min(FULL_H, W * innerHeight / innerWidth))) : FULL_H;
    if (height !== H || !TILE) arrange(height);
    let k = Math.min(innerWidth / W, innerHeight / H);
    if (!phone) k = Math.min(k, CONFIG.screen.width / W); // computers: real iPhone size, never larger
    let ratio = devicePixelRatio || 1;
    if (k * ratio < 1) ratio *= 2; // small low-resolution windows: render finer, let the browser shrink it
    place.ratio = ratio;
    place.unit = k * ratio;
    place.width = Math.round(innerWidth * ratio);
    place.height = Math.round(innerHeight * ratio);
    place.x = Math.round((place.width - W * place.unit) / 2);
    place.y = Math.round((place.height - H * place.unit) / 2);
    if (filter) filter.resize(place);
    else { view.width = place.width; view.height = place.height; }
  }

  // Dev mode only: show one screen straight away, without playing up to it.
  function jump(name) {
    reset();
    s.speech = null;
    const path = ORDER.indexOf(name) + 1 || ORDER.length;
    ORDER.slice(0, path).forEach((n) => s.seen.add(n));
    s.since = now;
    s.screen = ORDER.includes(name) || name === "case" || name === "end" ? name : name === "coco" ? "home" : "gallery";
    if (name === "coco") say(CONFIG.coco.wrong.flat().concat(CONFIG.coco.stickers));
    if (name === "bird" || name === "glitch") s.photo = "bird";
    if (name === "glitch") { s.locked = true; startGlitch(); }
    if (name === "lock" || name === "password") restPen();
    if (name === "angle") { s.screen = "files"; s.file = "angle"; }
    if (name === "case") s.locked = true;
  }
  if (CONFIG.devMode) window.DevGame = { jump, calm };

  addEventListener("resize", fit);
  fit();
  Promise.all(Object.keys(ASSETS).map(load)).then(() => {
    img.photo_angle = angleDrawing();
    now = performance.now();
    reset();
    listen();
    requestAnimationFrame(frame);
  }).catch((err) => { document.body.textContent = err.message; });
})();
