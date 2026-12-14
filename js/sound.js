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
  function tone(freq, dur, { at = 0, to = freq, type = "square", vol = 1 } = {}) {
    if (!ac || ac.state !== "running") return;
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur);
  }
  return {
    wake,
    tap: () => tone(620, 0.05, { vol: 0.5 }),
    key: () => tone(880, 0.03, { vol: 0.35 }),
    letter: () => tone(300 + Math.random() * 60, 0.03, { type: "triangle", vol: 0.5 }),
    nothing: () => tone(160, 0.08, { vol: 0.4 }),
    wrong: () => { tone(200, 0.14, { to: 140 }); tone(150, 0.22, { at: 0.14, to: 90 }); },
    unlock: () => { tone(440, 0.08); tone(660, 0.14, { at: 0.08 }); },
    clue: () => { tone(330, 0.5, { type: "triangle" }); tone(311, 0.9, { at: 0.18, type: "triangle" }); },
    glitch: (s) => { for (let i = 0; i < s * 12; i++) tone(60 + Math.random() * 500, 0.09, { at: i / 12, to: 40 + Math.random() * 200, type: "sawtooth", vol: 0.45 }); },
    off: () => tone(500, 0.35, { to: 40, vol: 0.6 }),
    close: () => { tone(120, 0.06, { vol: 0.9 }); tone(70, 0.12, { at: 0.05, vol: 0.9 }); },
  };
})();
