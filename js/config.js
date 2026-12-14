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

    // Light on the drawing (upper screen). Distances in percent: 0 = middle, 100 = the paper's edge.
    drawColour: "palette", // "yellow", "pink" or "grey" = fades in that one colour, "palette" = through all colours
    drawStrength: 1.5, // brightness in the middle
    drawStart: 110, // where the fade begins
    drawEnd: 195, // where the light is gone
    drawCurve: 0.95, // shape of the fade: 1 = even, higher = drops quickly, lower = holds on longer
    drawCorners: 30, // corners of the light: 0 = square, 100 = oval
    drawSize: 80, // size of the whole light, yellow and pink, in percent
    drawTop: 100, // how far it reaches up, in percent
    drawBottom: 115, // down
    drawLeft: 105,
    drawRight: 105,

    // Pink under the drawing's light, with its own fade (not with drawColour "palette")
    pinkStrength: 0, // 0 = no pink
    pinkStart: 40,
    pinkEnd: 190,
    pinkCurve: 1,

    // Light on the lower screen (home and doodle). Distances in game pixels from its centre.
    light: "follow", // "plain" = none, "lamp" = behind the tiles, "follow" = at the stylus, "pulse" = rings
    lightColour: "palette", // "yellow", "pink", "grey" or "palette", as above
    lightStrength: 1,
    lightStart: 0,
    lightEnd: 400,
    lightCurve: 1.35,

    // Glow around the padlock and the photos
    glow: 1, // strength, 0 = none
    glowSize: 40, // how far it reaches
    glowColour: "own", // "own" = the picture's colours, or "yellow", "pink", "grey"
    glowMotion: "still", // whole upper screen: "still", "breathe" or "flicker"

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

  // DRAFT: the file list behind "spy on them", top to bottom (six rows fill the screen).
  // "locked" opens the padlock, "picture" shows assets/photo_<photo>.png, "folder" stays shut.
  // The photo "angle" is no file: the game draws catName in stretched letters under scribbles, readable
  // when the phone is tilted and seen from below.
  // PLACEHOLDER pictures: flowers, forest and portrait are also in the locked gallery.
  files: [
    { kind: "locked", name: "keep out!" },
    { kind: "picture", name: "flowers", photo: "flowers" },
    { kind: "picture", name: "in the woods", photo: "forest" },
    { kind: "folder", name: "school" },
    { kind: "picture", name: "just me", photo: "portrait" },
    { kind: "picture", name: "tilt me", photo: "angle" },
  ],

  angle: {
    stretch: 4.5, // how many times too tall the letters are: higher = harder to read from the front, flatter angle needed
    spread: 1.2, // how much wider the top is than the bottom, to match the view from below
    scribble: 0.31, // share of the paper covered by scribbles: higher = better hidden, but fainter from the angle too
    gaps: 0.31, // share of the letters broken up by gaps: same effect
  },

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
