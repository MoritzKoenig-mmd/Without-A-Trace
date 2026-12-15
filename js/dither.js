"use strict";
// The dither filter: one full-screen shader on top of everything in the window.
// Same principle as Adam's DREAMROT.EXE: the finished image is averaged into big pixels,
// locked to the palette, and every step between two colours is dithered (8x8 Bayer).
// Nothing is exempt: photos, lines, text, keyboard and margins all go through it.
// The game hands over two layers only so that text can hold still while drawings boil.
const Dither = (() => {
  const VERTEX = `
    attribute vec2 p;
    void main() { gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

  const FRAGMENT = `
    precision highp float;
    uniform sampler2D picture, ink;
    uniform vec2 view;       // window size in screen pixels
    uniform vec4 frame;      // where the game sits in the window: x, y, width, height
    uniform float unit;      // screen pixels per game pixel
    uniform float cell;      // size of one big pixel in screen pixels
    uniform float softness;  // 0 = flat colour bands, 1 = dithered all the way
    uniform float shade;     // light falling over the whole screen, so flat colours dither too
    uniform float evenTo;    // inside the game, no light above this height (screen pixels), only even dots
    uniform vec2 oneColour;  // upper and lower screen: light in this one palette colour (2 to 4), 0 = full palette
    uniform float split;     // height of the line between the two screens, in screen pixels
    uniform float bleed;     // how far colours mix into the next big pixel
    uniform float boil;      // stop-motion jitter, in game pixels
    uniform float beat;      // counts up a few times per second
    uniform float flare;     // light from the window's edge, 0 to 1
    uniform float on;
    uniform float matrix;    // Bayer pattern: 2, 4 or 8 pixels wide
    uniform float bias;      // moves everything towards dark (-) or light (+)
    uniform vec3 art[5];     // the colours the artwork is drawn in, dark to light
    uniform vec3 ramp[5];    // the colours shown on screen, dark to light
    uniform vec3 wallRamp[5];  // the same for the light around the home wallpaper
    uniform vec4 wallLight;  // where that light is (the upper screen), in screen pixels: x, y, width, height (width 0 = nowhere)
    uniform vec4 wall;       // the photo inside it, which keeps the screen's colours

    float light(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    // mod keeps the numbers small: far down a big window, large ones lose precision and leave stray dots
    float bayer2(vec2 a) { a = mod(floor(a), 2.0); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
    float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
    float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }
    float pattern(vec2 a) { // every version is centred on 0.5
      return matrix < 3.0 ? bayer2(a) + 0.125 : matrix < 6.0 ? bayer4(a) + 0.03125 : bayer8(a) + 0.0078125;
    }
    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    vec3 tone(float k, bool w) {
      if (w) return k < 0.5 ? wallRamp[0] : k < 1.5 ? wallRamp[1] : k < 2.5 ? wallRamp[2] : k < 3.5 ? wallRamp[3] : wallRamp[4];
      return k < 0.5 ? ramp[0] : k < 1.5 ? ramp[1] : k < 2.5 ? ramp[2] : k < 3.5 ? ramp[3] : ramp[4];
    }
    float step_(vec3 c) { // place on the palette: 0 = darkest, 4 = lightest
      float l = light(c), k = 0.0;
      for (int i = 0; i < 4; i++) {
        float lo = light(art[i]), hi = light(art[i + 1]);
        if (l >= lo) k = float(i) + clamp((l - lo) / (hi - lo), 0.0, 1.0);
      }
      return k;
    }
    vec2 toGame(vec2 px) { return (px - frame.xy) / frame.zw; }
    bool within(vec2 uv) { return uv.x >= 0.0 && uv.x < 1.0 && uv.y >= 0.0 && uv.y < 1.0; }
    vec2 jitter(vec2 p) { // the drawing is redrawn a little differently on every beat
      vec2 q = p / 70.0;
      return (vec2(noise(q + beat * 31.7), noise(q + vec2(17.3, 9.1) - beat * 23.3)) - 0.5) * 2.0 * boil;
    }

    void main() {
      vec2 px = vec2(gl_FragCoord.x, view.y - gl_FragCoord.y);

      // everything snaps to one grid of big pixels
      vec2 grid = floor(px / cell);
      vec2 mid = (grid + 0.5) * cell;
      vec2 uv = toGame(mid);
      float k = 0.0;
      float lit = 0.0;   // one-colour light: share of dots that are on
      float pink = 0.0;  // the same for the pink layer underneath (upper screen only)
      float lamp = within(uv) ? (mid.y < split ? oneColour.x : oneColour.y) : 0.0;
      bool onWall = mid.x >= wallLight.x && mid.x < wallLight.x + wallLight.z && mid.y >= wallLight.y && mid.y < wallLight.y + wallLight.w
        && !(mid.x >= wall.x && mid.x < wall.x + wall.z && mid.y >= wall.y && mid.y < wall.y + wall.w);
      if (within(uv)) {
        bool still = texture2D(ink, uv).a > 0.99; // text and keys hold still, drawings boil
        vec2 at = still ? uv : toGame(mid + jitter(mid / unit) * unit);
        vec3 sum = vec3(0.0), lines = vec3(0.0), light_ = vec3(0.0);
        float covered = 0.0;
        for (int y = -1; y <= 1; y++)
          for (int x = -1; x <= 1; x++) {
            vec2 p = clamp(at + vec2(float(x), float(y)) * cell * bleed / frame.zw, 0.0, 0.9999);
            vec4 line = texture2D(ink, p);
            vec3 below = texture2D(picture, p).rgb;
            float solid = step(0.5, line.a);
            sum += mix(below, line.rgb, solid);
            lines += line.rgb * solid;
            light_ += below;
            covered += solid;
          }
        if (covered > 4.5) onWall = false; // lines over it keep the screen's colours
        if (lamp < 0.5) k = step_(sum / 9.0);
        else if (covered > 4.5) { k = step_(lines / covered); lamp = 0.0; } // text, tiles and stylus use the full palette
        else {
          float lo = light(art[0]), hi = light(lamp < 2.5 ? art[2] : lamp < 3.5 ? art[3] : art[4]);
          lit = clamp((light(light_ / 9.0) - lo) / (hi - lo), 0.0, 1.0);
          if (mid.y < split) { lit = light_.r / 9.0; pink = light_.g / 9.0; } // the drawing hands over amounts, not colours
        }
      } else {
        // margins: the same dark gradient as the touch screen, rising away from the game
        vec2 away = max(max(frame.xy - mid, mid - frame.xy - frame.zw), 0.0) / unit;
        k = clamp((max(away.x, away.y) - 10.0) / 260.0, 0.0, 0.5);
      }

      // light over the whole window: calm in the middle, stronger towards the corners,
      // breathing a little. Dark tones lift, light tones fall, so no area stays flat.
      vec2 c = (mid - view * 0.5) / (view * 0.5);
      float fall = 0.30 + 0.70 * smoothstep(0.0, 1.5, dot(c, c)) + 0.10 * (noise(mid / unit / 110.0 + beat * 0.17) - 0.5);
      if (mid.y < evenTo && within(uv)) fall = 0.30;
      float pull = k < 1.0 ? mix(0.75, 0.30, k) : k < 2.0 ? mix(0.30, -0.45, k - 1.0) : k < 3.0 ? mix(-0.45, -0.32, k - 2.0) : mix(-0.32, -0.30, k - 3.0);
      k = clamp(k + shade * fall * pull + bias, 0.0, 4.0);

      vec2 edge = min(mid, view - mid) / unit;
      k = min(4.0, k + flare * 3.4 * pow(clamp(1.0 - min(edge.x, edge.y) / 110.0, 0.0, 1.0), 2.0));

      if (on > 0.5) k = floor(k + 0.5 + (pattern(grid) - 0.5) * softness);
      float low = floor(k);
      vec3 shown = mix(tone(low, onWall), tone(low + 1.0, onWall), k - low);
      if (lamp > 0.5) {
        float dot_ = mix(0.5, pattern(grid), softness);
        shown = mix(shown, tone(3.0, onWall), on > 0.5 ? step(dot_, pink) : pink);
        shown = mix(shown, tone(lamp, onWall), on > 0.5 ? step(dot_, lit) : lit);
      }
      gl_FragColor = vec4(shown, 1.0);
    }`;

  // Tones in assets/ and in game.js. Change CONFIG.dither.ramp to recolour the screen, not this.
  const ART = ["#2B262B", "#383438", "#675D69", "#F190FC", "#FAEFA8"];
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  // Lays the filter over `canvas`, which fills the window. Returns null if WebGL is missing.
  // `o` is CONFIG.dither; it is read on every frame, so dev mode can change it live.
  function create(canvas, picture, ink, o) {
    const gl = canvas.getContext("webgl", { alpha: false, antialias: false });
    if (!gl) return null;
    const layers = [picture, ink];
    const at = {};
    let grab = null; // a request to read back what was shown, answered right after the next frame
    let place = null;

    function setup() {
      const program = gl.createProgram();
      for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, code);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      gl.bindAttribLocation(program, 0, "p");
      gl.linkProgram(program);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      for (const n of ["picture", "ink", "view", "frame", "unit", "cell", "softness", "shade", "evenTo", "oneColour", "split", "bleed", "boil", "beat", "flare", "on", "matrix", "bias", "art", "ramp", "wallRamp", "wallLight", "wall"]) at[n] = gl.getUniformLocation(program, n);
      layers.forEach((_, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
        for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      });
      gl.uniform1i(at.picture, 0);
      gl.uniform1i(at.ink, 1);
      gl.uniform3fv(at.art, ART.flatMap(rgb));
      if (place) resize(place);
    }

    function resize(p) { // p: window size and picture position, in screen pixels
      place = p;
      canvas.width = p.width;
      canvas.height = p.height;
      gl.viewport(0, 0, p.width, p.height);
      gl.uniform2f(at.view, p.width, p.height);
      gl.uniform4f(at.frame, p.x, p.y, picture.width * p.unit, picture.height * p.unit);
      gl.uniform1f(at.unit, p.unit);
    }

    function show(ms, flare, calm, { evenTo, split, upper, lower, wall, wallLight }) { // see the uniforms of the same names
      if (gl.isContextLost()) return;
      gl.uniform3fv(at.ramp, o.ramp.flatMap(rgb));
      gl.uniform3fv(at.wallRamp, (o.wallRamp || o.ramp).flatMap(rgb));
      gl.uniform4f(at.wall, ...(wall || [0, 0, 0, 0]));
      gl.uniform4f(at.wallLight, ...(wallLight || [0, 0, 0, 0]));
      gl.uniform1f(at.on, o.on ? 1 : 0);
      gl.uniform1f(at.cell, o.on ? Math.max(1, Math.round(o.cell * place.unit)) : 1); // whole pixels keep the dots even
      gl.uniform1f(at.matrix, o.matrix);
      gl.uniform1f(at.softness, o.softness);
      gl.uniform1f(at.shade, o.on ? o.shade : 0);
      gl.uniform1f(at.evenTo, evenTo);
      gl.uniform1f(at.split, split);
      gl.uniform2f(at.oneColour, upper, lower);
      gl.uniform1f(at.bias, o.on ? o.bias : 0);
      gl.uniform1f(at.bleed, o.bleed);
      gl.uniform1f(at.beat, calm ? 0 : Math.floor(ms / 1000 * o.beatsPerSecond) % 600);
      gl.uniform1f(at.boil, calm ? 0 : o.boil);
      gl.uniform1f(at.flare, flare);
      layers.forEach((layer, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer);
      });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (grab) { // rows come bottom first: flip them so row 0 is the top
        const [x, y, w, h] = grab.box, raw = new Uint8Array(w * h * 4), px = new Uint8Array(w * h * 4);
        gl.readPixels(x, canvas.height - y - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
        for (let r = 0; r < h; r++) px.set(raw.subarray((h - 1 - r) * w * 4, (h - r) * w * 4), r * w * 4);
        grab.done(px);
        grab = null;
      }
    }
    // The shown pixels of box [x, y, width, height] (screen pixels, from the top left), after the next frame.
    const read = (box) => new Promise((done) => { grab = { box, done }; });

    setup();
    // Phones drop the WebGL context when the tab sleeps; build it again on return.
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", setup);
    return { resize, show, read };
  }
  return { create };
})();
