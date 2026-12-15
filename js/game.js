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
  const tidy = (w) => w.trim().replace(/\s+/g, " ").toLowerCase(); // capitals and extra spaces do not matter
  const PASSWORD = tidy(CONFIG.catName);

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
  const lit = (screen) => INTERACTIVE.has(screen) && screen !== "lock"; // the upper screen's pool of light: on every screen but the lock, which shows its picture plain

  // The drawing: a pool of light with the pencil lines on top. Painted small and enlarged, which keeps it smooth.
  const [pool, poolg] = buffer(90, 102);
  let pencil = null, wallShade = null;
  let wallArea = null; // where the home wallpaper and its light are this frame, for the light's own gradient in the filter
  // The wallpaper as the same kind of filter: its own light parts let the pool through, its dark parts hold it back.
  function wallpaperShade() {
    if (wallShade && wallShade.made === CONFIG.wallpaper) return wallShade.c;
    const pic = img[CONFIG.wallpaper], { width: w, height: h } = img.paper, [c, g] = buffer(w, h);
    const scale = Math.max(w / pic.width, h / pic.height), cw = w / scale, ch = h / scale; // fill it, cropping the overflow
    g.drawImage(pic, (pic.width - cw) / 2, (pic.height - ch) / 2, cw, ch, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h), px = data.data;
    let lo = 255, hi = 0;
    for (let i = 0; i < px.length; i += 4) { const b = brightness(px[i], px[i + 1], px[i + 2]); lo = Math.min(lo, b); hi = Math.max(hi, b); }
    for (let i = 0; i < px.length; i += 4) { // brightened like paper, so the light shines through all of it
      const v = (brightness(px[i], px[i + 1], px[i + 2]) - lo) / Math.max(1, hi - lo);
      px[i] = px[i + 1] = px[i + 2] = 255 * (0.2 + 0.8 * Math.pow(v, CONFIG.wallpaperShine));
    }
    g.putImageData(data, 0, 0);
    wallShade = { made: CONFIG.wallpaper, c };
    return c;
  }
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
  function drawPaper(bare = false) { // bare: the light alone, with no drawing or wallpaper in it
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
    if (bare) { // the light alone takes the wallpaper light's colours, all but the photo shown on it
      const photo = (s.screen === "files" && s.file) || (s.screen === "gallery" && s.photo) ? BIG_PHOTO() : { x: 0, y: 0, w: 0, h: 0 };
      wallArea = { photo, light: { x: 0, y: 0, w: W, h: BOTTOM.y - 5 } };
      ctx.restore();
      return;
    }
    ctx.globalCompositeOperation = "multiply";
    const wall = s.screen === "home" && CONFIG.wallpaper;
    ctx.drawImage(wall ? wallpaperShade() : pencilOnly(), PAPER.x, PAPER.y + down.picture);
    if (wall) wallArea = { photo: { x: PAPER.x, y: PAPER.y + down.picture, w: img.paper.width, h: img.paper.height }, light: { x: 0, y: 0, w: W, h: BOTTOM.y - 5 } };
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
      screen: "title", since: now, // the night opens like it ends, in reverse: title, closed console, then it opens
      seen: new Set(["home"]), // each new screen uses up one battery mark
      typed: "", typedAt: 0, wrong: 0, shakeAt: -1e9,
      pressed: null, held: false, repeatAt: 0, layer: "letters", shift: false,
      file: null, // the picture opened from the file list
      photo: null, refuse: null, clueAt: -1e9, viewed: new Set(), // viewed: the photos opened behind the password
      speech: null, after: null, locked: true, flashAt: null,
      stylus: { x: 465, y: 1006 + down.tiles, tx: 465, ty: 1006 + down.tiles },
      fade: null, litAt: now,
      taps: { avatar: 0, camera: 0 }, // which of Coco's answers comes next, per tile
      scroll: { files: 0, gallery: 0 }, drag: null, fling: 0, // the file list and the gallery: how far each is scrolled, a finger dragging, the glide after
    };
    s.after = { at: now + T.title, run: () => { // the closed console: Coco sees the ripped stickers before opening it
      go("closed", 1100);
      s.after = { at: now + 1100 + T.lookAtStickers, run: () => {
        foundClue();
        s.after = { at: now + 700, run: () => say(CONFIG.coco.stickers, { blocking: true, then: () => { s.locked = false; } }) };
      } };
    } };
  }

  const BATTERY = CONFIG.battery;
  const DRAIN_MS = 3500; // how long the battery takes to run low on the pigeon
  function marksLeft() {
    if (s.drained) return 0; // the pigeon's ending empties it
    if (s.drainFrom) { // the pigeon is open: the battery runs low while Coco talks, then blinks
      const { at, left } = s.drainFrom, t = Math.min(1, (now - at) / DRAIN_MS), low = Math.min(left, 0.2);
      return left + (low - left) * t * (2 - t);
    }
    // Screens alone never empty the battery: one try is always left. The padlock and the gallery are free.
    const opened = ["doodle", "files", "password"].filter((n) => s.seen.has(n)).length;
    const atPassword = Math.max(BATTERY.wrongPassword, BATTERY.full - opened * BATTERY.newScreen);
    return Math.max(0, atPassword - s.wrong * BATTERY.wrongPassword - s.viewed.size * BATTERY.newPhoto);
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
    if (!lit(s.screen)) s.litAt = now;
    s.screen = screen;
    s.since = now;
    s.pressed = null;
    s.fling = 0;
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
  // The gallery grid, before it grows with the screen: two columns, one row every 237.
  const PHOTOS_BASE = CONFIG.gallery.map((name, i) => ({ name, x: i % 2 ? 366 : 81, y: 719 + Math.floor(i / 2) * 237, w: 275, h: 206 }));
  const END_BUTTON = { x: 190, y: 680, w: 340, h: 110 };
  // "back" on every screen after home, at the left of the lower screen: at its top or bottom (CONFIG.backButton).
  const BAR = 96; // room kept free for it
  const BACK_KEY = { x: 20, y: 660, w: 190, h: 76 };
  const BACK_TO = { doodle: "home", files: "doodle", lock: "files", password: "files", gallery: "files" };
  const ROW_H = 118; // file list: one row, before it grows with the screen
  const MODIFY = { w: 230, h: 78 }; // the "modify" button under the list, x and y set by arrange()
  const LIST = { left: 64, icon: 76, name: 195, lock: 626, bar: { x: 22, y: 8, w: 27, h: 111 } };
  let TILE, PHOTOS, FILES;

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
    const atBottom = CONFIG.backButton === "bottom", lift = Math.round(extra * 0.14); // lift: clear of the home bar
    BACK_KEY.y = atBottom ? H - 10 - 20 - lift - BACK_KEY.h : BOTTOM.y + 20;
    LIST.top = atBottom ? BOTTOM.y : BOTTOM.y + BAR; // what the list and the grid may use
    LIST.end = atBottom ? BACK_KEY.y - 20 : H - 10;
    TILE = Object.fromEntries(Object.entries(TILE_BASE).map(([n, r]) => [n, { ...r, y: r.y + down.tiles }]));
    const grow = (atBottom ? LIST.end - BOTTOM.y : BOTTOM.h) / 630; // the photo grid grows with the touch screen
    const clear = atBottom ? 0 : Math.max(0, BAR + 8 - Math.round(79 * grow)); // moves the grid down, clear of "back"
    const bigger = (r) => ({ ...r, x: Math.round(361 + (r.x - 361) * grow), y: Math.round(BOTTOM.y + clear + (r.y - 640) * grow), w: Math.round(r.w * grow), h: Math.round(r.h * grow) });
    PHOTOS = PHOTOS_BASE.map(bigger);
    const rows = (LIST.end - LIST.top) / 630; // the rows share what "back" leaves free
    const rowH = Math.round(ROW_H * rows);
    FILES = CONFIG.files.map((f, i) => ({ ...f, x: LIST.left, y: LIST.top + i * rowH, w: 710 - LIST.left, h: rowH }));
    MODIFY.x = Math.round((W - MODIFY.w) / 2);
    MODIFY.y = LIST.end - MODIFY.h - 6;
    // Keys stay clear of the home bar; with "back" at the bottom they move up to leave it room.
    Keyboard.place(Math.round(extra * 0.86) - (atBottom ? BAR : 0), BACK_KEY.y - 660);
    if (s) for (const n in s.scroll) scrollBy(0, n); // still in reach after the screen changed size
    for (const c of [canvas, inkCanvas]) { c.width = W; c.height = H; } // this also resets the settings below
    ctx.imageSmoothingEnabled = true; // pictures are smooth; only the filter makes pixels
    ink.imageSmoothingEnabled = false;
  }
  function moved(dy, paint) {
    for (const g of [ctx, ink]) { g.save(); g.translate(0, dy); }
    paint();
    for (const g of [ctx, ink]) g.restore();
  }

  function answer(tile) { const lines = CONFIG.coco[tile]; say(lines[s.taps[tile]++ % lines.length]); } // Coco's lines for a shut tile, taking turns
  function refuse(rect) { s.refuse = { rect, at: now }; Sound.nothing(); }

  function back() { // one step back, to the screen this one was opened from
    const to = BACK_TO[s.screen];
    if (!to) return;
    Sound.back();
    s.speech = null;
    s.typed = "";
    s.file = null;
    s.photo = null;
    go(to);
  }

  function press(key, held = false) {
    if (key.k === "close") { back(); return; }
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
    if (tidy(s.typed) === PASSWORD) {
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
    else say(lines[Math.min(s.wrong, lines.length) - 1]);
  }
  function batteryEmpty() { // no battery left: the screen melts away, then Coco closes the console
    s.speech = null;
    s.locked = true;
    startGlitch();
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
    if (s.seen.has("gallery")) return go("gallery"); // already unlocked
    restPen();
    if (s.seen.has("password")) return go("password");
    const first = !s.seen.has("lock");
    go("lock");
    if (first) say(CONFIG.coco.lock);
  }
  function openPhoto(p) {
    s.photo = p.name;
    Sound.tap();
    if (s.viewed.has(p.name)) return;
    s.viewed.add(p.name); // each new photo uses battery
    const pigeon = p.name === "bird", dying = pigeon || marksLeft() <= 0;
    s.speech = null;
    if (dying) s.locked = true; // from here the night runs on by itself
    if (pigeon) { // after Coco's lines the battery gives out and the night ends
      foundClue();
      s.drainFrom = { at: now, left: marksLeft() };
      s.after = { at: now + 900, run: () => say(CONFIG.coco.bird, { blocking: true, then: () => {
        s.drained = true; // the last mark goes out, then the screen melts
        s.after = { at: now + 1200, run: batteryEmpty };
      } }) };
    } else if (dying) s.after = { at: now + 900, run: batteryEmpty };
  }
  function foundClue() { s.clueAt = now; Sound.clue(); }
  function startGlitch() {
    draw(); // redraw without the speech box, then melt that picture
    s.shot = snapshot();
    s.screen = "glitch";
    s.since = now;
    Sound.glitch(T.glitch / 1000);
    s.after = { at: now + T.glitch, run: () => { // the screen is dead: Coco puts the console back
      s.screen = "black"; s.since = now;
      s.after = { at: now + 1500, run: closeConsole }; // no words: the empty battery said it
    } };
  }
  // Opening: the lid folds up towards its hinge, showing the lit screens underneath, while their soft
  // light rises from the hinge into the dark room and dies down again.
  const FLASH_PEAK = 0.55; // share of the opening before the light is at its brightest
  function openConsole() {
    Sound.open(FLASH_PEAK * T.flash / 1000); // the chime when the light is brightest
    s.locked = true;
    go("home");
    s.fade = null; // the lid and the room cover the change
    s.flashAt = now;
    s.after = { at: now + T.flash, run: () => { s.locked = false; say(CONFIG.coco.start); } };
  }
  function closeConsole() {
    Sound.close();
    s.locked = true;
    ink.clearRect(0, 0, W, H); // drop the hint so it doesn't ghost through the reveal
    go("case", 1100);
    s.after = { at: now + 1100 + T.lookAtStickers, run: end }; // the stickers were seen at the start
  }
  function end() {
    go("end", 1400);
    s.locked = true;
    s.after = { at: now + 1400, run: () => { s.locked = false; spoken.textContent = CONFIG.endTitle; } };
  }

  function tap(p) {
    const typing = (s.screen === "lock" || s.screen === "password") && p.y >= BOTTOM.y;
    const leaving = !s.locked && BACK_TO[s.screen] && inside(p, BACK_KEY);
    if (!typing && !leaving && tapSpeech()) return; // Coco's box never blocks the keyboard or "back"
    if (s.locked) return;
    if (leaving && !typing) return back();
    if (s.screen === "black") return closeConsole();
    if (s.screen === "closed") return openConsole();
    if (s.screen === "end") { if (inside(p, END_BUTTON)) { Sound.tap(); restart(); } return; }
    if (p.y < BOTTOM.y) return; // only the lower screen is a touch screen
    if (s.screen === "home") {
      if (inside(p, TILE.draw)) { Sound.tap(); s.speech = null; go("doodle"); }
      else if (inside(p, TILE.left)) { refuse(TILE.left); answer("avatar"); }
      else if (inside(p, TILE.right)) { refuse(TILE.right); answer("camera"); }
    } else if (s.screen === "doodle") {
      if (inside(p, TILE.trace)) { refuse(TILE.trace); say(CONFIG.coco.leaveTrace); }
      else if (inside(p, TILE.spy)) {
        Sound.tap();
        s.speech = null;
        s.file = null;
        go("files");
      }
    } else if (s.screen === "files") {
      if (inside(p, MODIFY)) { refuse(MODIFY); say(CONFIG.coco.modify); return; }
      const v = scrollView();
      if (p.y < v.top || p.y > v.end) return; // outside the list's window
      const row = FILES.find((r) => inside({ x: p.x, y: p.y + s.scroll.files }, r));
      if (row) openFile(row);
    } else if (s.screen === "lock" || s.screen === "password") {
      const key = Keyboard.find(p, s.layer);
      if (key) press(key, true);
    } else if (s.screen === "gallery") {
      if (p.y < LIST.top || p.y > LIST.end) return; // above or below the grid's window
      const photo = PHOTOS.find((r) => inside({ x: p.x, y: p.y + s.scroll.gallery }, r));
      if (photo) openPhoto(photo);
    }
  }
  function restart() {
    const from = snapshot();
    reset();
    s.fade = { from, at: now, ms: 600, lowerOnly: false };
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
  // The battery's outline around the marks: a rounded box with a little knob on the right, in the marks' yellow.
  const BATTERY_CASE = { x: 22, y: 24, w: 96, h: 66 };
  function batteryCase() {
    if (img.battery_case) return;
    const { w, h } = BATTERY_CASE, [c, g] = buffer(w, h), line = 5, body = w - 10, r = 10;
    g.strokeStyle = YELLOW;
    g.lineWidth = line;
    g.beginPath();
    g.roundRect(line / 2, line / 2, body - line, h - line, r);
    g.stroke();
    g.fillStyle = YELLOW;
    g.beginPath();
    g.roundRect(body - 2, h / 2 - 12, 12, 24, [0, 5, 5, 0]); // the knob
    g.fill();
    img.battery_case = c;
  }
  function drawStatus() {
    // Yellow on dark. Where the drawing's light shines behind it: with a dark outline, on bright light all dark.
    const lightAt = lit(s.screen) && drawingLight();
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
    batteryCase();
    parts.push(put("battery_case", 70, (image, dx, dy) => ink.drawImage(image, BATTERY_CASE.x + dx, BATTERY_CASE.y + dy)));
    const left = marksLeft();
    for (let i = 0; i < left; i++) {
      const x = 33 + i * 16;
      const part = Math.min(1, left - i); // the last mark gets shorter as it drains
      if (left <= BATTERY.wrongPassword && !calm && now % 900 < 300) continue; // last try: blink
      const h = Math.round(40 * part), from = Math.round(54 * part);
      parts.push(put("tally", 60, (image, dx, dy) => ink.drawImage(image, 0, 54 - from, 18, from, x + dx, 77 - h + dy, 18, h)));
    }
    for (const part of parts) part.outline(); // all outlines first, so none covers its neighbour
    for (const part of parts) part.fill();
  }
  const wave = (x) => x < 290 ? 323 - 7 * Math.sin((x - 137) / 153 * Math.PI) : 322 + 52 * (1 - Math.cos(Math.min(1, (x - 290) / 200) * Math.PI)) / 2;
  function drawTyped() {
    text(ink, CONFIG.passwordLabel, 96, 204, 3, DARK); // dark: the screen behind it is lit lilac
    let x = 137;
    [...s.typed].forEach((c, i) => {
      const y = Math.round(wave(x)), fresh = i === s.typed.length - 1 && now - s.typedAt < 800;
      ink.fillStyle = YELLOW;
      if (fresh) text(ink, c, x - 8, y - 26, 3, YELLOW);
      else { ink.fillRect(x - 6, y - 3, 12, 6); ink.fillRect(x - 3, y - 6, 6, 12); }
      x += 24;
    });
    if (now % 1000 < 600) {
      ink.fillStyle = DARK;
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

  function drawBackKey(key) {
    icon(BACK, key.x + 14, key.y + 27, 4, YELLOW);
    text(ink, "back", key.x + 62, key.y + 12, 3, YELLOW);
  }
  function drawKeyboard() {
    let popup = null;
    for (const key of Keyboard.LAYERS[s.layer]) {
      const down = s.pressed && s.pressed.key === key && (s.held || now - s.pressed.at < 130);
      if (key.kind === "bar") { drawBackKey(key); continue; }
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
  // A glowing line at the hinge and what to do: "close it" at the end, "open it" at the start.
  function hingeHint(y, label, above = false) {
    const t = now - s.since - T.hintAfter;
    if (t < 0) return;
    const glow = ctx.createLinearGradient(0, y - 60, 0, y + 60);
    glow.addColorStop(0, "rgba(241,144,252,0)");
    glow.addColorStop(0.5, LILAC);
    glow.addColorStop(1, "rgba(241,144,252,0)");
    ctx.fillStyle = glow;
    faded(Math.min(1, t / 900) * (calm ? 0.7 : 0.6 + 0.3 * Math.sin(t / 420)), () => ctx.fillRect(0, y - 60, W, 120));
    const k = 3;
    if (t > 500) text(ink, label, Math.round((W - textWidth(label, k)) / 2), above ? y - 130 : y + 80, k, YELLOW);
  }
  function drawBlack() {
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, W, H);
    hingeHint(BOTTOM.y - 5, CONFIG.closeHint);
  }
  function drawFlash() { // the opening's light is drawn inside drawOpening; this only ends it
    if (s.flashAt !== null && (now - s.flashAt) / T.flash >= 1) s.flashAt = null;
  }
  // How much light comes out of the console's screens at a moment t (0..1) of the opening.
  function screenLight(t) {
    // On the moment the lid starts to lift (the lid hides it, so it shows as the gap opens), full while it
    // turns over, then dying down softly as the upper screen lands.
    const most = (CONFIG.openLight + CONFIG.openFlash) * (calm ? 0.55 : 1);
    if (t < FLASH_PEAK) return most * Math.min(1, t / 0.03);
    return most * Math.cos((t - FLASH_PEAK) / (1 - FLASH_PEAK) * Math.PI / 2) ** 2;
  }
  // Light shining from the middle of height "from", kept inside the band top..bottom: a wash over the whole
  // screen, fading away from the hinge, with a hotspot in the middle of the hinge. onInk: also over the lines.
  function glowBand(top, bottom, from, amount, onInk) {
    if (bottom <= top || amount <= 0) return;
    const away = from <= top ? 1 : -1; // which way the light spreads
    const stops = (light, curve) => {
      for (let i = 0; i <= 12; i++) { // fades along a curve, many steps, so no rings show in the dither
        const f = i / 12, [r, gr, b] = mix([250, 239, 168], [241, 144, 252], Math.min(1, f * 1.5)); // yellow turning lilac
        light.addColorStop(f, `rgba(${r | 0},${gr | 0},${b | 0},${curve(f)})`);
      }
    };
    for (const g of onInk ? [ctx, ink] : [ctx]) {
      const wash = g.createLinearGradient(0, from, 0, from + away * H * 0.6);
      stops(wash, (f) => Math.cos(f * Math.PI / 2) ** 2);
      g.globalAlpha = Math.min(1, amount * 0.65);
      g.fillStyle = wash;
      g.fillRect(0, top, W, bottom - top);
      const rx = W * 0.55, ry = H * 0.32; // the hotspot: wider than tall on screen
      g.save();
      g.translate(W / 2, from);
      g.scale(rx / ry, 1);
      const spot = g.createRadialGradient(0, 0, 0, 0, 0, ry);
      stops(spot, (f) => Math.cos(f * Math.PI / 2) ** 2);
      g.globalAlpha = Math.min(1, amount);
      g.fillStyle = spot;
      g.fillRect(-W / 2 * ry / rx, top - from, W * ry / rx, bottom - top);
      g.restore();
      g.globalAlpha = 1;
    }
  }
  function drawTitle() { // the start's mirror of the end title
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, W, H);
    text(ink, CONFIG.introTitle, Math.round((W - textWidth(CONFIG.introTitle, 5)) / 2), 500 + down.middle, 5, YELLOW);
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
      drawPaper(); // on home, the wallpaper takes the drawing's place
      if (s.screen === "home" && CONFIG.wallpaper) moved(down.picture, drawWallLabels);
      ink.drawImage(s.screen === "home" ? img.ink_home : img.ink_doodle, 0, 640 + down.tiles);
      if (s.screen === "doodle") for (const [name, x] of [[CONFIG.tiles.trace, 208], [CONFIG.tiles.spy, 525]])
        text(ink, name, Math.round(x - textWidth(name, 2.4) / 2), 988 + down.tiles, 2.4, YELLOW); // 2.4: the widest that fits the tile
    } else if (lit(s.screen)) drawPaper(true); // the other screens keep the light, behind their photos and text
    if (s.screen === "lock") {
      ctx.drawImage(img.lock, 0, down.hinge);
      ctx.drawImage(img.lock, 345, 355, 110, 165, 345, 355 + down.hinge, 110, 165); // the keyhole stays dark
    }
    if (s.screen === "password") {
      moved(down.picture, () => { ink.drawImage(img.ink_password, 0, 0); drawTyped(); });
      shiftInk({ x: 60, y: 200 + down.picture, w: 600, h: 250 }, 2 * shake(s.shakeAt, 420));
    }
    if (keys) popup = drawKeyboard();
    if (s.screen === "files") drawFiles();
    if (s.screen === "gallery") drawGallery();
    if (BACK_TO[s.screen] && !keys && !s.locked) drawBackKey(BACK_KEY); // the keyboard draws its own
    if (s.refuse) shiftInk(s.refuse.rect, shake(s.refuse.at));

    moved(down.status, drawStatus);
    ink.drawImage(consoleEdges(), 0, 0);
    drawStylus();
    if (popup) drawPopup(popup);
  }
  // The console's lilac edges, drawn by hand: their inner sides wave a little, like the tiles' lines.
  let edges = null;
  function consoleEdges() {
    if (edges && edges.height === H) return edges;
    const [c, g] = buffer(W, H), hinge = BOTTOM.y - 10, P = 3;
    const wave = (v, seed) => CONFIG.edgeWiggle * (0.6 * Math.sin(v / 41 + seed) + 0.4 * Math.sin(v / 17 + seed * 3)); // -1..1 times edgeWiggle
    const band = (from, to, at, along, seed) => { // along: the band's length; at(v, w) gives a point
      g.beginPath();
      for (let v = 0; v <= along; v += P) g.lineTo(...at(v, from + wave(v, seed)));
      for (let v = along; v >= 0; v -= P) g.lineTo(...at(v, to + wave(v, seed + 7)));
      g.closePath();
      g.fill();
    };
    g.fillStyle = LILAC;
    const across = (v, d) => [v, d], down_ = (v, d) => [d, v];
    band(-9, 11, across, W, 1); // top
    band(hinge, hinge + 10, across, W, 2); // between the screens: both sides wave
    band(H - 10, H + 9, across, W, 3); // bottom
    band(-9, 11, down_, H, 4); // left
    band(710, W + 9, down_, H, 5); // right
    return (edges = c);
  }
  // The frogs' names on the wallpaper, handwritten in joined-up pen strokes, each with a curved arrow to its frog.
  // Each letter: its width and the points the pen passes through, in x-heights (y 0 = top of the small letters,
  // 1 = the baseline); dot: where an i's dot goes. Letters join up: one letter's last point leads into the next.
  const SCRIPT = {
    v: { w: 0.62, pts: [[0, 0.25], [0.1, 0], [0.22, 0.55], [0.3, 1], [0.42, 0.5], [0.5, 0], [0.44, 0.14], [0.62, 0.12]] },
    i: { w: 0.42, pts: [[0.12, 0.02], [0.13, 0.55], [0.18, 0.95], [0.3, 0.92], [0.42, 0.6]], dot: [0.17, -0.4] },
    c: { w: 0.55, pts: [[0.42, 0.12], [0.3, 0], [0.08, 0.3], [0.08, 0.85], [0.3, 1], [0.55, 0.7]] },
    o: { w: 0.66, pts: [[0.35, 0.02], [0.1, 0.25], [0.08, 0.8], [0.3, 1], [0.48, 0.65], [0.42, 0.08], [0.36, 0.04], [0.5, 0.15], [0.66, 0.1]] },
  };
  const SLANT = 0.18; // the writing leans right
  function handwrite(g, word, x, y, size) { // x, y: the start of the word, at the top of its small letters
    const pts = [[x, y + size * 0.6]], dots = []; // a small lead-in stroke from below
    let at = 0;
    for (const ch of word) {
      const l = SCRIPT[ch];
      if (!l) { at += 0.5; continue; }
      const put = ([px, py]) => [x + (at + px + (1 - py) * SLANT) * size, y + py * size];
      pts.push(...l.pts.map(put));
      if (l.dot) dots.push(put(l.dot));
      at += l.w;
    }
    g.beginPath(); // a smooth curve through every point (Catmull-Rom, as Bezier pieces)
    g.moveTo(...pts[0]);
    for (let k = 0; k < pts.length - 1; k++) {
      const [a, b, c, d] = [pts[Math.max(0, k - 1)], pts[k], pts[k + 1], pts[Math.min(pts.length - 1, k + 2)]];
      g.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
    }
    g.stroke();
    for (const [dx, dy] of dots) { g.beginPath(); g.arc(dx, dy, g.lineWidth * 0.7, 0, Math.PI * 2); g.fillStyle = g.strokeStyle; g.fill(); }
    return at * size; // the word's width
  }
  function drawWallLabels() {
    const SIZE = 38; // height of the small letters, in game pixels
    ink.strokeStyle = DARK;
    ink.lineWidth = 5;
    ink.lineCap = ink.lineJoin = "round";
    for (const { name, at: [x, y], to: [tx, ty] } of CONFIG.wallLabels || []) {
      const w = handwrite(ink, name, x, y + 20, SIZE);
      const fx = x + w / 2, fy = y + 20 + SIZE + 14; // the arrow leaves from under the word
      const bend = [fx + (tx - fx) * 0.1, ty - (ty - fy) * 0.05]; // down first, then across to the frog
      ink.beginPath();
      ink.moveTo(fx, fy);
      ink.quadraticCurveTo(...bend, tx, ty);
      const a = Math.atan2(ty - bend[1], tx - bend[0]); // the head follows the curve's last direction
      for (const side of [-1, 1]) { ink.moveTo(tx, ty); ink.lineTo(tx - 22 * Math.cos(a + side * 0.5), ty - 22 * Math.sin(a + side * 0.5)); }
      ink.stroke();
    }
  }
  function outline(r, w, color) {
    ink.strokeStyle = color;
    ink.lineWidth = w;
    ink.strokeRect(r.x + w / 2, r.y + w / 2, r.w - w, r.h - w);
  }
  const LID = 635; // in case.png: the room above, the closed lid below
  const lidTop = () => BOTTOM.y - 5; // the hinge: where the two screens meet, so the lid can unfold onto the upper one
  function drawRoom() { // fills the upper half, cropped at the sides if it has to grow
    const room = lidTop(), cut = Math.min(W, W * LID / room);
    ctx.drawImage(img.case, (W - cut) / 2, 0, cut, LID, 0, 0, W, room);
  }


  function drawLidFace(y, h) { // the closed lid with the stickers, squeezed into height h
    const full = H - lidTop(), cut = Math.min(W, W * (BASE_H - LID) / full);
    ctx.drawImage(img.case, (W - cut) / 2, LID, cut, BASE_H - LID, 0, y, W, h);
  }
  function drawCase() { // the closed console: the room above the hinge, the lid below it
    drawRoom();
    drawLidFace(lidTop(), H - lidTop());
  }
  // The lid's front edge, a rounded band of plastic, seen as the lid stands up. Round towards "out".
  function drawLidEdge(y, h, out) {
    if (h < 1) return;
    const r = Math.min(22, h), a = out > 0 ? y : y + h, b = out > 0 ? y + h : y; // a: at the face, b: the rounded end
    ctx.beginPath();
    ctx.moveTo(0, a);
    ctx.lineTo(W, a);
    ctx.lineTo(W, b - out * r);
    ctx.quadraticCurveTo(W, b, W - r, b);
    ctx.lineTo(r, b);
    ctx.quadraticCurveTo(0, b, 0, b - out * r);
    ctx.closePath();
    const side = ctx.createLinearGradient(0, a, 0, b);
    side.addColorStop(0, LILAC); // light on the rim
    side.addColorStop(Math.min(0.99, 6 / h), GREY);
    side.addColorStop(1, SHADE);
    ctx.fillStyle = side;
    ctx.fill();
  }
  const LID_THICK = 58;
  let openShot = null; // the open console, drawn again on the lid as it lands
  // Opening: the lid turns on its hinge through 180 degrees. First its outside, with the stickers, lifts off
  // the lower screen and darkens; past upright its inside, the upper screen, comes down over the room.
  function drawOpening() {
    const t = Math.min(1, (now - s.flashAt) / T.flash), e = 1 - (1 - t) ** 3; // starts moving right away, lands gently
    const hinge = lidTop(), turn = e * Math.PI, cos = Math.cos(turn);
    const edge = Math.round(LID_THICK * Math.sin(turn));
    if (!openShot || openShot[0].height !== H) openShot = buffer(W, H);
    const [shot, sg] = openShot; // the console as it is once open: both layers in one picture
    sg.clearRect(0, 0, W, H);
    sg.drawImage(canvas, 0, 0);
    sg.drawImage(inkCanvas, 0, 0);

    ink.clearRect(0, 0, W, hinge);
    drawRoom();
    const light = screenLight(t); // an overlay on the screens' content only: the folding lid and the room stay above it
    // Where the lid's free end is, and its edge band around it: the band slides from below that end to above
    // it as the lid turns, so it sits across the hinge when the lid stands up, and nothing jumps there.
    const end = cos >= 0 ? hinge + (H - hinge) * cos : hinge + hinge * cos;
    const bandTop = Math.round(end - edge * (1 - cos) / 2), bandBottom = bandTop + edge;
    glowBand(hinge, H, hinge, light, true); // the lower screen; the lid, drawn after, hides what it covers
    ink.clearRect(0, hinge, W, Math.max(0, bandBottom - hinge)); // the lid's part over the lower screen
    const shadow = ctx.createLinearGradient(0, bandBottom, 0, bandBottom + 90); // the lid's shadow on it
    shadow.addColorStop(0, "rgba(43,38,43,0.75)");
    shadow.addColorStop(1, "rgba(43,38,43,0)");
    ctx.fillStyle = shadow;
    faded(Math.sin(turn), () => ctx.fillRect(0, Math.max(hinge, bandBottom), W, 90));
    const area = wallArea;
    wallArea = null; // the room shows above the hinge until the upper screen comes down
    if (cos >= 0) { // outside up: over the lower screen
      const h = Math.round(end - hinge);
      if (h > 0) {
        drawLidFace(hinge, h);
        ctx.fillStyle = DARK;
        faded((1 - cos) * 0.85, () => ctx.fillRect(0, hinge, W, h)); // turning away from the light
      }
      drawLidEdge(bandTop, edge, 1);
    } else { // inside down: the upper screen landing over the room
      const y = Math.round(end), h = hinge - y;
      if (h > 0) {
        ctx.drawImage(shot, 0, 0, W, hinge, 0, y, W, h);
        const squeeze = (r) => ({ ...r, y: y + r.y * h / hinge, h: r.h * h / hinge });
        if (area) wallArea = { photo: squeeze(area.photo), light: squeeze(area.light) }; // squeezed with it
        glowBand(y, hinge, hinge, light, false); // the light on the upper screen's content, under the lid's shading
        ctx.fillStyle = DARK;
        faded((1 + cos) * 0.85, () => ctx.fillRect(0, y, W, h)); // still turned away, then facing the light
      }
      drawLidEdge(bandTop, edge, -1);
    }
  }
  function drawClosed() {
    drawCase();
    if (s.flashAt === null) hingeHint(lidTop(), CONFIG.openHint, true); // above the line, in the dark room: the lid is busy with stickers
  }
  const BIG_PHOTO = () => ({ x: 49, y: 127 + down.picture, w: 622, h: 464 }); // a photo on the upper screen
  function drawBigPhoto(photo) { // on the upper screen
    const big = BIG_PHOTO();
    if (photo && img["photo_" + photo]) drawGlow("photo_" + photo, big.x, big.y, big.w, big.h);
    if (photo && picture(photo)) ctx.drawImage(picture(photo), big.x, big.y, big.w, big.h);
    outline(big, 4, YELLOW);
  }
  // The password hidden in a photo as an oblique anamorphosis, made like a grid transfer: the name is drawn
  // in plain letters, then every point is carried onto a perspective grid that runs away from the eye.
  // The letters end up far too long and wider at the far end; seen from that side with the phone tilted
  // flat, both cancel out and the name looks normal. Head-on it is a strange stretched shape in the photo.
  let hintPlace = null; // where the word went, for dev mode's check
  function hiddenIn(photo) {
    const w = 622, h = 464, [c, g] = buffer(w, h), { stretch, spread, view } = CONFIG.angle;
    g.drawImage(photo, 0, 0, w, h);

    // The name, flat: yellow letters in a dark outline.
    const K = 8, line = 7, name = PASSWORD;
    const [flat, fg] = buffer(textWidth(name, K) + 2 * line + 2, ROWS * K + 2 * line + 2);
    for (let i = 0; i < 24; i++) { // the outline: the letters pushed out in every direction
      const t = i / 24 * Math.PI * 2;
      text(fg, name, line + 1 + Math.round(Math.cos(t) * line), line + 1 + Math.round(Math.sin(t) * line), K, DARK);
    }
    text(fg, name, line + 1, line + 1, K, YELLOW);
    const fw = flat.width, fh = flat.height, fp = fg.getImageData(0, 0, fw, fh).data;
    let top = fh, bottom = 0; // rows the letters really use
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) if (fp[(y * fw + x) * 4 + 3]) { top = Math.min(top, y); bottom = Math.max(bottom, y + 1); }
    const rows = bottom - top;

    // Two directions: "far" runs away from the eye, "across" at a right angle to it, the way the name reads.
    // Corner: the eye at the bottom left, looking along the diagonal. Below: the eye at the bottom edge.
    const diag = Math.hypot(w, h), cx = w / 2, cy = h / 2;
    const [fx, fy, ax, ay] = view === "below" ? [0, -1, 1, 0] : [w / diag, -h / diag, h / diag, w / diag];
    // How far the photo reaches across, on each side, at a given distance along "far".
    const room = (a) => {
      let lo = -Infinity, hi = Infinity;
      for (const [f, s, lim] of [[fx, ax, cx], [fy, ay, cy]]) {
        if (!s) { if (Math.abs(a * f) > lim) return -1; continue; }
        const t1 = (-lim - a * f) / s, t2 = (lim - a * f) / s;
        lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
      }
      return Math.min(hi, -lo);
    };
    // The widest name that fits, its length following from how stretched the letters are.
    const long = stretch * rows / fw * (1 + spread) / 2; // length per width
    let wide = 2 * room(0);
    while (wide > 40) {
      const half = wide * long / 2;
      if (room(-half) - 12 >= wide / 2 && room(half) - 12 >= wide * spread / 2) break;
      wide -= 2;
    }
    const tall = wide * long, near = -tall / 2;
    hintPlace = { near, tall, wide, spread, fx, fy, ax, ay };

    const image = g.getImageData(0, 0, w, h), px = image.data;
    const at = (x, y, k) => x < 0 || y < 0 || x >= fw || y >= fh ? 0 : fp[(y * fw + x) * 4 + k];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = (x - cx) * fx + (y - cy) * fy, b = (x - cx) * ax + (y - cy) * ay;
      if (a < near - 1 || a > near + tall + 1) continue;
      const depth = 1 + (a - near) / tall * (spread - 1); // distance from the eye
      const v = top + rows * (1 - (1 - 1 / depth) / (1 - 1 / spread)) - 0.5; // even steps for the eye
      const u = (b / (wide * depth) + 0.5) * fw - 0.5;
      const x0 = Math.floor(u), y0 = Math.floor(v), dx = u - x0, dy = v - y0;
      const sample = (k) => (at(x0, y0, k) * (1 - dx) + at(x0 + 1, y0, k) * dx) * (1 - dy) + (at(x0, y0 + 1, k) * (1 - dx) + at(x0 + 1, y0 + 1, k) * dx) * dy;
      const alpha = sample(3) / 255;
      if (alpha <= 0) continue;
      const i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) px[i + k] = px[i + k] * (1 - alpha) + sample(k) * alpha; // soft edges fade towards the dark outline
    }
    g.putImageData(image, 0, 0);
    return c;
  }
  // The file list, like the sketch: a small picture in a frame, the name, the date in a box, the time.
  function scribbles() { // a dark page covered in looping pen scribbles, always the same ones
    const w = 622, h = 464, [c, g] = buffer(w, h);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.imageSmoothingEnabled = true;
    g.fillStyle = DARK;
    g.fillRect(0, 0, w, h);
    g.lineCap = g.lineJoin = "round";
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = [SHADE, GREY, GREY, LILAC][Math.floor(rnd() * 4)];
      g.lineWidth = 2 + rnd() * 5;
      let x = rnd() * w, y = rnd() * h, a = rnd() * 7;
      g.beginPath();
      g.moveTo(x, y);
      for (let j = 0; j < 40; j++) { // a pen going round in loops as it moves along
        a += 0.9 + rnd() * 0.6;
        x += Math.cos(a) * 26 + (rnd() - 0.5) * 30;
        y += Math.sin(a) * 26 + (rnd() - 0.5) * 30;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    return c;
  }
  function drawFiles() {
    glide();
    if (s.file) drawBigPhoto(s.file); // empty until a picture is opened
    const v = scrollView(), middle = (r, h) => Math.round(r.y + (r.h - h) / 2);
    scrolled(v, (seen) => {
      for (const r of FILES) {
        if (!seen(r)) continue;
        const open = r.kind === "picture" && r.photo === s.file; // the opened picture: pink row, dark text, a thick frame
        const fg = open ? DARK : YELLOW;
        if (open) { ctx.fillStyle = LILAC; ctx.fillRect(r.x, r.y, r.w, r.h); }
        const size = Math.min(96, r.h - 22), box = { x: LIST.icon, y: middle(r, size), w: size, h: size };
        if (r.kind === "picture") {
          const pic = thumb(r.photo, size, size);
          if (pic) ctx.drawImage(pic, box.x, box.y);
        } else {
          const name = r.kind === "locked" ? "icon_lock" : "icon_folder", icon = open ? darkCopy(name) : img[name];
          const k = Math.min(1, (size - 16) / icon.width);
          ink.drawImage(icon, Math.round(box.x + (size - icon.width * k) / 2), Math.round(box.y + (size - icon.height * k) / 2), icon.width * k, icon.height * k);
        }
        outline(box, open ? 8 : 4, fg);
        text(ink, r.name, box.x + size + 14, middle(r, 51), 3, fg);
        if (r.time) text(ink, r.time, 703 - textWidth(r.time, 2), middle(r, 34) + 3, 2, fg);
        if (r.date) {
          const w = textWidth(r.date, 2) + 20, date = { x: 608 - w, y: middle(r, 52), w, h: 52 };
          outline(date, 3, fg);
          text(ink, r.date, date.x + 10, date.y + 8, 2, fg);
        }
        ink.fillStyle = YELLOW;
        ink.fillRect(r.x, r.y + r.h - 1, r.w, 3); // the line under each row
      }
    });
    ink.fillStyle = YELLOW;
    ink.fillRect(LIST.left - 1, v.top, 3, v.end - v.top);
    drawScrollBar(v);
    // "modify": a thick round button under the list
    const m = MODIFY, push = s.refuse && s.refuse.rect === MODIFY ? shake(s.refuse.at) : 0;
    ink.strokeStyle = YELLOW;
    ink.lineWidth = 7;
    ink.beginPath();
    ink.roundRect(m.x + push + 3.5, m.y + 3.5, m.w - 7, m.h - 7, 22);
    ink.stroke();
    text(ink, "modify", m.x + push + Math.round((m.w - textWidth("modify", 3)) / 2), m.y + Math.round((m.h - 51) / 2) - 2, 3, YELLOW);
  }
  const STAND = Object.fromEntries(CONFIG.files.filter((f) => f.stand).map((f) => [f.photo, f.stand]));
  const picture = (name) => img["photo_" + name] || img[name] || (STAND[name] ? picture(STAND[name]) : null); // null: no picture yet
  const THUMBS = { bird: "thumb_0", flowers: "thumb_1", forest: "thumb_2", portrait: "thumb_3" }; // the drawn ones
  const thumbs = {};
  function thumb(name, w = 275, h = 206) { // a small picture: a drawn one, or the middle of the photo cut to the shape asked for
    if (w === 275 && img[THUMBS[name]]) return img[THUMBS[name]];
    const key = name + w + "x" + h, pic = picture(name);
    if (thumbs[key] || !pic) return thumbs[key] || null;
    const [c, g] = buffer(w, h), k = Math.max(w / pic.width, h / pic.height);
    g.imageSmoothingEnabled = true;
    g.drawImage(pic, (w - pic.width * k) / 2, (h - pic.height * k) / 2, pic.width * k, pic.height * k);
    return (thumbs[key] = c);
  }
  // Scrolling, for the file list and the gallery: the things in it and the window they are seen through.
  function scrollView(screen = s.screen) {
    if (screen === "files") return { items: FILES, top: LIST.top, end: MODIFY.y - 10 };
    if (screen === "gallery") return { items: PHOTOS, top: LIST.top, end: LIST.end };
    return null;
  }
  function scrollReach(screen = s.screen) { // how far it can scroll: until the last one sits just above the window's bottom
    const v = scrollView(screen);
    if (!v || !v.items || !v.items.length) return 0;
    const first = v.items[0], last = v.items[v.items.length - 1];
    return Math.max(0, last.y + last.h + (first.y - v.top) - v.end);
  }
  function scrollBy(by, screen = s.screen) { s.scroll[screen] = Math.max(0, Math.min(scrollReach(screen), s.scroll[screen] + by)); }
  let glideAt = 0;
  function glide() { // after a flick the list keeps sliding and slows down
    const dt = Math.min(50, now - glideAt), at = s.scroll[s.screen];
    glideAt = now;
    if (s.drag || !s.fling) return;
    scrollBy(s.fling * dt);
    s.fling *= Math.pow(0.994, dt);
    if (Math.abs(s.fling) < 0.02 || at <= 0 || at >= scrollReach()) s.fling = 0;
  }
  function scrolled(v, paint) { // draws inside the window, moved by the scroll
    const by = s.scroll[s.screen];
    for (const g of [ctx, ink]) { g.save(); g.beginPath(); g.rect(0, v.top, W, v.end - v.top); g.clip(); g.translate(0, -by); }
    paint((r) => r.y + r.h + 6 >= v.top + by && r.y - 6 <= v.end + by); // whether a thing is in sight
    for (const g of [ctx, ink]) g.restore();
  }
  function drawScrollBar(v) { // at the left of the list
    const reach = scrollReach(), room = v.end - v.top - 16;
    if (!reach) return;
    const h = Math.max(60, room * (v.end - v.top) / (v.end - v.top + reach));
    ink.fillStyle = YELLOW;
    ink.fillRect(LIST.bar.x, Math.round(v.top + 8 + (room - h) * s.scroll[s.screen] / reach), LIST.bar.w, Math.round(h));
  }
  function drawGallery() {
    glide();
    drawBigPhoto(s.photo);
    const v = scrollView();
    scrolled(v, (seen) => {
      for (const r of PHOTOS) {
        if (!seen(r)) continue;
        ctx.drawImage(thumb(r.name), r.x, r.y, r.w, r.h);
        outline(r, 6, r.name === s.photo ? YELLOW : GREY);
      }
    });
    drawScrollBar(v);
  }

  function draw() {
    ink.clearRect(0, 0, W, H);
    wallArea = null;
    if (INTERACTIVE.has(s.screen)) { drawConsole(); if (s.flashAt !== null) drawOpening(); }
    else if (s.screen === "title") drawTitle();
    else if (s.screen === "closed") drawClosed();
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
    drawFlash();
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
    const onScreen = (r) => r && [place.x + r.x * place.unit, place.y + r.y * place.unit, r.w * place.unit, r.h * place.unit];
    const wall = onScreen(wallArea && wallArea.photo), wallLight = onScreen(wallArea && wallArea.light);
    if (filter) filter.show(now, clueGlow(), calm, { evenTo, split: place.y + (BOTTOM.y - 5) * place.unit, wall, wallLight, ...oneColour() });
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
      // On a list that scrolls a finger may drag it: the tap waits until the finger lifts without moving.
      const v = !s.locked && scrollView();
      if (v && p.y >= v.top && p.y <= v.end && scrollReach()) {
        s.drag = { y: p.y, from: p.y, at: now, scroll: s.scroll[s.screen], moved: false, start: p };
        s.fling = 0;
        return;
      }
      tap(p);
    });
    addEventListener("pointermove", (e) => {
      const d = s.drag;
      if (!d || onPanel(e)) return;
      const p = at(e);
      if (Math.abs(p.y - d.from) > 12) d.moved = true;
      if (!d.moved) return;
      const dt = Math.max(1, now - d.at);
      s.fling = 0.6 * s.fling + 0.4 * (d.y - p.y) / dt; // how fast the finger goes, for the glide after
      d.y = p.y;
      d.at = now;
      s.scroll[s.screen] = d.scroll;
      scrollBy(d.from - p.y);
    });
    addEventListener("wheel", (e) => {
      if (onPanel(e) || !scrollView() || s.locked) return;
      e.preventDefault();
      s.fling = 0;
      scrollBy(e.deltaY * (e.deltaMode === 1 ? 40 : 1) * H / innerHeight);
    }, { passive: false });
    for (const type of ["pointerup", "pointercancel", "blur"]) addEventListener(type, (e) => {
      s.held = false;
      const d = s.drag;
      if (!d) return;
      s.drag = null;
      if (!d.moved && type === "pointerup") tap(d.start);
      else if (now - d.at > 80) s.fling = 0; // the finger stopped before it lifted
    });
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
      } else if (scrollView() && (name === "arrowdown" || name === "arrowup")) {
        e.preventDefault();
        s.fling = 0;
        scrollBy((name === "arrowdown" ? 1 : -1) * (s.screen === "files" ? FILES[0].h : 237)); // one row
      } else if (!e.repeat && name === "close") back();
      else if (!e.repeat && (name === "enter" || name === " ")) {
        if (s.screen === "black") closeConsole();
        else if (s.screen === "closed") openConsole();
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
  // Five colours, dark to light, from the wallpaper as the filter shows it: the dithered pixels in a strip
  // along its edges, sorted by brightness and cut into five equal groups; each group gives its most common colour.
  async function ditheredEdgeColours(strip = 16) {
    if (!filter) return null;
    if (s.screen !== "home") { jump("home"); await new Promise((r) => setTimeout(r, 900)); } // the light takes 500ms to come up
    const p = wallArea && wallArea.photo;
    if (!p) return null;
    const box = [p.x, p.y, p.w, p.h].map((v, i) => Math.round((i < 2 ? place[i ? "y" : "x"] : 0) + v * place.unit));
    const px = await filter.read(box), [, , w, h] = box, cut = Math.round(strip * place.unit), edge = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x >= cut && x < w - cut && y >= cut && y < h - cut) continue;
      const i = (y * w + x) * 4;
      edge.push([px[i], px[i + 1], px[i + 2]]);
    }
    edge.sort((a, b) => brightness(...a) - brightness(...b));
    const hex = (c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
    return [0, 1, 2, 3, 4].map((k) => {
      const count = {};
      for (const c of edge.slice(Math.floor(k * edge.length / 5), Math.floor((k + 1) * edge.length / 5))) count[hex(c)] = (count[hex(c)] || 0) + 1;
      return Object.keys(count).reduce((a, b) => count[a] >= count[b] ? a : b);
    });
  }
  function jump(name) {
    reset();
    if (name === "intro") return;
    s.after = null;
    s.locked = false;
    s.speech = null;
    const path = ORDER.indexOf(name) + 1 || ORDER.length;
    ORDER.slice(0, path).forEach((n) => s.seen.add(n));
    s.since = now;
    s.screen = ORDER.includes(name) || name === "case" || name === "end" ? name : name === "coco" ? "home" : "gallery";
    if (name === "coco") say(CONFIG.coco.wrong.flat().concat(CONFIG.coco.stickers));
    if (name === "bird" || name === "glitch") s.photo = "bird";
    if (name === "glitch") { s.locked = true; startGlitch(); }
    if (name === "lock" || name === "password") restPen();
    if (name === "angle") { s.screen = "files"; s.file = CONFIG.angle.photo; }
    if (name === "case") s.locked = true;
  }
  if (CONFIG.devMode) window.DevGame = { jump, calm, relayout: () => arrange(H), hint: () => img["photo_" + CONFIG.angle.photo], hintPlace: () => hintPlace, ditheredEdgeColours };

  addEventListener("resize", fit);
  fit();
  Promise.all(Object.keys(ASSETS).map(load)).then(() => {
    if (!img.photo_tilt) img.photo_tilt = scribbles(); // "tilt me": drawn here, the name goes in below
    const hint = "photo_" + CONFIG.angle.photo;
    if (CONFIG.angle.photo) img[hint] = hiddenIn(img[hint]); // null: the name is hidden nowhere
    now = performance.now();
    reset();
    listen();
    requestAnimationFrame(frame);
  }).catch((err) => { document.body.textContent = err.message; });
})();
