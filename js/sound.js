// Small synthesised sounds, no audio files. Starts after the first tap, as browsers require.
const Sound = (() => {
  let ac, out;
  function wake() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      out = ac.createGain();
      out.gain.value = 0.16;
      out.connect(ac.destination);
    }
    if (ac.state === "suspended") ac.resume();
  }
  // One note. echo: a softer copy just after it, for the bright, bubbly handheld feel.
  function tone(freq, dur, { at = 0, to = freq, type = "square", vol = 1, echo = 0 } = {}) {
    if (!ac || ac.state !== "running") return;
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004); // no click at the start
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur);
    if (echo) tone(freq, dur, { at: at + 0.09, to, type, vol: vol * echo });
  }
  // A short burst of filtered noise: plastic clicks, the hinge, the stylus.
  function noise(dur, { at = 0, freq = 2000, q = 1, vol = 1 } = {}) {
    if (!ac || ac.state !== "running") return;
    const t = ac.currentTime + at, n = Math.ceil(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = buf;
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t);
  }
  // Inspired by handheld consoles: soft high "pips" for the menus, a plastic hinge, a little start-up chime.
  // All made here, none taken from a real console.
  return {
    wake,
    tap: () => { tone(1320, 0.06, { to: 1760, type: "sine", vol: 0.7 }); tone(2640, 0.03, { type: "triangle", vol: 0.15 }); },
    back: () => { tone(1320, 0.07, { to: 880, type: "sine", vol: 0.7 }); tone(1980, 0.03, { type: "triangle", vol: 0.12 }); },
    key: () => { tone(2100, 0.025, { type: "triangle", vol: 0.4 }); noise(0.015, { freq: 4000, vol: 0.25 }); },
    letter: () => tone(300 + Math.random() * 60, 0.03, { type: "triangle", vol: 0.5 }),
    nothing: () => tone(220, 0.09, { to: 180, type: "triangle", vol: 0.5 }),
    wrong: () => { tone(330, 0.12, { to: 300, type: "square", vol: 0.35 }); tone(247, 0.2, { at: 0.13, to: 220, type: "square", vol: 0.35 }); },
    unlock: () => { tone(1047, 0.1, { type: "sine", vol: 0.6, echo: 0.3 }); tone(1568, 0.22, { at: 0.09, type: "sine", vol: 0.6, echo: 0.3 }); },
    clue: () => { tone(330, 0.5, { type: "triangle" }); tone(311, 0.9, { at: 0.18, type: "triangle" }); },
    glitch: (s) => { for (let i = 0; i < s * 12; i++) tone(60 + Math.random() * 500, 0.09, { at: i / 12, to: 40 + Math.random() * 200, type: "sawtooth", vol: 0.45 }); },
    off: () => tone(500, 0.35, { to: 40, vol: 0.6 }),
    // The lid unfolding: the hinge clicks free, creaks a little, then the screens wake with a chime at "lit".
    open: (lit = 1.2) => {
      noise(0.03, { freq: 2500, q: 2, vol: 0.9 });
      noise(0.25, { at: 0.08, freq: 900, q: 6, vol: 0.12 });
      [784, 1175, 1568, 2093].forEach((f, i) => tone(f, 0.5 - i * 0.06, { at: lit + i * 0.07, type: "sine", vol: 0.45, echo: 0.35 }));
    },
    // The lid shutting: a plastic snap.
    close: () => { noise(0.04, { freq: 1800, q: 1.5, vol: 1 }); tone(140, 0.08, { to: 70, type: "sine", vol: 0.9 }); },
  };
})();
