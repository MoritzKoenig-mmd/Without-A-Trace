"use strict";
// Phone keyboard: key positions and key shapes, in picture pixels.
// Smooth tones only; the dither filter adds the dots.
const Keyboard = (() => {
  const LEFT = 11, WIDTH = 699, SIDE = 7, GAP = 8;
  const TOP = 762, PITCH = 124, KEY_H = 106;
  const UNIT = (WIDTH - SIDE * 2 + GAP) / 10; // one letter key including its gap

  const ROWS = {
    letters: ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
    numbers: ["1234567890", "-/:;()?!'\"", ".,+*="],
  };

  function build(layer) {
    const keys = [];
    const add = (k, x, units, row, kind = "special") =>
      keys.push({ k, kind, x: Math.round(x), y: TOP + row * PITCH, w: Math.round(units * UNIT - GAP), h: KEY_H });
    ROWS[layer].forEach((chars, row) => {
      const side = row === 2 ? 1.5 : (10 - chars.length) / 2;
      const units = row === 2 ? (10 - side * 2) / chars.length : 1;
      [...chars].forEach((c, i) => add(c, LEFT + SIDE + (side + i * units) * UNIT, units, row, "char"));
    });
    const x = (u) => LEFT + SIDE + u * UNIT;
    if (layer === "letters") add("shift", x(0), 1.35, 2);
    add("back", x(8.65), 1.35, 2);
    add(layer === "letters" ? "123" : "abc", x(0), 2.3, 3);
    add(" ", x(2.3), 5.1, 3, "space");
    add("enter", x(7.4), 2.6, 3, "go");
    keys.push({ k: "close", kind: "bar", x: 20, y: 660, w: 190, h: 76 });
    return keys;
  }
  const LAYERS = { letters: build("letters"), numbers: build("numbers") };

  // Moves the keys down by `keys` and the bar with "back" by `bar`, for taller screens.
  function place(keys, bar) {
    for (const key of Object.values(LAYERS).flat()) {
      key.baseY = key.baseY ?? key.y;
      key.y = key.baseY + (key.kind === "bar" ? bar : keys);
    }
  }

  // Taps between two keys go to the nearest one, like on a phone.
  function find(p, layer) {
    let best = null, bestD = 30;
    for (const key of LAYERS[layer]) {
      const dx = Math.max(key.x - p.x, 0, p.x - key.x - key.w), dy = Math.max(key.y - p.y, 0, p.y - key.y - key.h);
      const d = Math.hypot(dx, dy);
      if (d < bestD) { best = key; bestD = d; }
    }
    return best;
  }
  return { LAYERS, find, place };
})();
