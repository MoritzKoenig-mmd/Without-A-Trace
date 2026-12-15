// Everything you are likely to edit lives here.
const CONFIG = {
  // The gallery password. Capitals do not matter, and extra spaces are ignored.
  // Letters a-z, digits and spaces, up to 12 characters.
  catName: "speak up",

  // Dev mode: press Tab in the game, or open index.html#dev (for phones).
  // Set to false before players get the game.
  devMode: true,

  // The screen the game is made for, in points: iPhone 13.
  // Computers show it at this size. Phones fill their width and adapt the height.
  screen: { width: 390, height: 844 },

  // Where "back" sits on the lower screen: "top" or "bottom". Also in dev mode.
  backButton: "top",
  wallpaper: "wallpaper", // the home screen's picture: an image in assets/ (without .png), or null for the drawing
  wallpaperShine: 0.5, // how much the console's light shines through the wallpaper: 1 = as the photo is, lower = brighter
  // Names written on the home wallpaper, each with an arrow to its frog. In game pixels (the game is 720 wide):
  // at = where the word starts (its top left), to = the arrow's tip.
  wallLabels: [
    { name: "vivi", at: [120, 210], to: [285, 335] },
    { name: "coco", at: [470, 190], to: [505, 330] },
  ],
  edgeWiggle: 3, // how much the console's lilac edges wave, in game pixels: 0 = straight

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
    wallRamp: ["#675D69", "#675D69", "#675D69", "#F190FC", "#F190FC"], // the light gradient around the home wallpaper, dark to light (the photo keeps "ramp"); these are the dithered frogs photo's edge colours, dev mode's "from image edges"
  },

  // Battery, counted in marks. At zero the console dies and the night ends.
  battery: {
    full: 4,
    newScreen: 0.5,     // used by each new screen on the way to the password
    wrongPassword: 0.5, // used by each wrong password
    newPhoto: 0.5,      // used by each new photo opened behind the password; at zero the screen melts and the night ends
  },

  // DRAFT: Coco's lines. Each entry is one speech box.
  coco: {
    start: ["vivi removed the stickers...", "i hope you don't mind, vivi.", "i wonder what i could do tonight."],
    leaveTrace: ["no! then vivi will know i was here."],
    modify: ["no! then vivi will know i was here."], // the "modify" button under the file list
    avatar: [["not right now."], ["i've already been here before."]], // the avatar tile on home: one answer per tap, taking turns
    camera: [["not right now."], ["i've already been here before."]], // the camera tile on home, the same way
    lock: ["the image is locked."],
    wrong: [
      ["nope. what would vivi pick?"],
      ["hmm... maybe it's in one of the photos?"],
    ],
    batteryLow: ["the battery is almost gone! look at the photos."], // before the last try
    bird: ["what is going on with vivi lately?", "i should put the ds back."], // when the pigeon photo opens
    stickers: ["the stickers... they're all ripped.", "vivi loves these. who did this?"],
    batteryEmpty: ["oh no. the battery!", "i have to put it back."],
  },

  tiles: { trace: "leave a trace", spy: "spy on them" },

  // The file list behind "spy on them", top to bottom; it scrolls when the rows do not fit.
  // Each row: a small picture, the name, the date in a box and the time.
  // "locked" opens the padlock, "picture" shows assets/photo_<photo>.png, "folder" stays shut.
  // stand: the picture shown until photo_<photo>.png exists (leave it out for an empty frame).
  // "tilt" is assets/photo_tilt.png (the city at night over the water) with the password hidden in it (see angle below);
  // without that file the game draws scribbles instead.
  files: [
    { kind: "picture", name: "best day", photo: "friends", stand: "flowers", date: "jun 14", time: "14:02" },
    { kind: "picture", name: "in the woods", photo: "woods", stand: "forest", date: "sep 3", time: "17:40" },
    { kind: "picture", name: "school", photo: "desk", date: "nov 20", time: "08:15" },
    { kind: "picture", name: "just me", photo: "selfie", stand: "portrait", date: "dec 12", time: "23:58" },
    { kind: "picture", name: "over by night", photo: "tilt", date: "dec 14", time: "02:47" }, // PLACEHOLDER date
    { kind: "locked", name: "keep out!", date: "today", time: "03:12" }, // PLACEHOLDER date
  ],

  // The photos behind the password, two to a row, left to right then down; the grid scrolls when they
  // do not fit. Each name is an image in assets/: photo_<name>.png, or <name>.png (so "wallpaper" works).
  // Opening "bird" starts the end of the night; the others only show big on the upper screen.
  gallery: ["bird", "flowers", "forest", "portrait", "wallpaper", "flowers", "forest", "portrait"],

  // catName hidden in one photo as an oblique anamorphosis, drawn like a grid transfer: the letters are
  // stretched away from the eye and widen towards the far end, so they look normal only when the phone
  // is tilted flat and seen from the right side.
  angle: {
    photo: null, // which photo hides it: "tilt" (the city at night), or any photo name; null = none (taken out for now)
    view: "corner", // where to look from: "corner" = the bottom left corner, along the diagonal; "below" = the bottom edge
    stretch: 4.5, // how many times too long the letters are: higher = harder to read head-on, flatter angle needed
    spread: 1.2, // how much wider the far end is than the near one, to match the perspective
  },

  passwordLabel: "password",
  introTitle: "night 3", // the start, mirroring endTitle
  openLight: 0, // off for now (was 0.45). How bright the console's light gets as it opens: 0 = none, 1 = the room goes white
  openFlash: 0, // off for now (was 0.35). The quick flash at its brightest moment: 0 = none, 1 = the whole screen goes yellow
  openHint: "open it", // the closed console at the start, mirroring closeHint
  closeHint: "close it",
  endTitle: "end of night 3",
  endButton: "play again",

  // Milliseconds
  time: {
    title: 1800,         // start: how long the title stays before the closed console
    flash: 2800,         // start: the console opening, its lid turning over onto the upper screen
    perLetter: 38,       // typing speed of Coco's lines
    lineStays: 2600,     // how long a finished line stays before moving on
    glitch: 3200,        // length of the meltdown
    hintAfter: 2500,     // when the "open it" and "close it" hints appear
    lookAtStickers: 1800 // quiet moment with the stickers before Coco speaks
  },
};
