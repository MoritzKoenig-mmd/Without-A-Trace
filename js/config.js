// Everything you are likely to edit lives here.
const CONFIG = {
  // PLACEHOLDER: the cat's real name is still to be decided.
  // It is written next to the cat in the doodle AND is the gallery password.
  // Letters a-z and digits only, up to 12 characters.
  catName: "biscuit",

  // Dev mode: press Tab in the game, or open index.html#dev (for phones).
  // Set to false before players get the game.
  devMode: true,

  // The screen the game is made for, in points: iPhone 13.
  // Computers show it at this size. Phones fill their width and adapt the height.
  screen: { width: 390, height: 844 },

  // Dither filter over the whole window (js/dither.js).
  // Try values in dev mode, then use its "copy settings" button and paste here.
  dither: {
    on: true,
    cell: 3, // size of one big pixel, in game pixels (the game is 720 wide)
    matrix: 8, // dot pattern: 2 = coarse checkerboard, 4 = classic, 8 = finest steps
    softness: 1, // 0 = flat colour bands, 1 = dithered all the way
    shade: 1.95, // light over the whole screen: higher = more dots on flat areas
    bias: 0, // moves everything towards dark (-) or light (+)
    bleed: 0.22, // how much line and text edges break up into dots
    boil: 1.6, // hand-redrawn jitter of lines and pictures, 0 = still
    beatsPerSecond: 8, // how often the drawing is "redrawn"
    light: "follow", // light on the home and doodle screens: "plain", "lamp", "follow" (stylus, touch screen only) or "pulse"
    ramp: ["#2B262B", "#383438", "#675D69", "#F190FC", "#FAEFA8"], // colours, dark to light
  },

  // Battery, counted in marks. At zero the console dies and the night ends.
  battery: {
    full: 4,
    newScreen: 0.5,     // used by each new screen on the way to the password
    wrongPassword: 0.5, // used by each wrong password
  },

  // DRAFT: Coco's lines. Each entry is one speech box.
  coco: {
    start: ["okay. just a quick look.", "what did you do today, vivi?"],
    leaveTrace: ["no! then vivi will know i was here."],
    lock: ["a lock? what's in there?"],
    wrong: [
      ["nope. what would vivi pick?"],
      ["hmm... maybe it's in the drawing?"],
    ],
    batteryLow: ["the battery is almost gone! look at the drawing."], // before the last try
    bird: ["is that bird... dead?", "why did you keep this, vivi?"],
    stickers: ["the stickers... they're all ripped.", "vivi loves these. who did this?"],
    batteryEmpty: ["oh no. the battery!", "i have to put it back."],
  },

  tiles: { trace: "leave a trace", spy: "spy on them" },
  passwordLabel: "password",
  closeHint: "close it",
  endTitle: "end of night 3",
  endButton: "play again",

  // Milliseconds
  time: {
    perLetter: 38,       // typing speed of Coco's lines
    lineStays: 2600,     // how long a finished line stays before moving on
    glitch: 3200,        // length of the meltdown
    hintAfter: 2500,     // black screen: when the "close it" hint appears
    lookAtStickers: 1800 // quiet moment with the stickers before Coco speaks
  },
};
