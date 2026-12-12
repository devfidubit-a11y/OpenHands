---
name: aiux-ui-wireframe-reveal
description: "Package one UI (a panel, modal, popover, card or window) as an 8-second reveal clip for launch posts, portfolios and product teasers. Its wireframe draws itself at a tipped-back camera angle, a few of its pieces rise out of the drawing as dense glass and land, and the finished UI holds with its loader or progress moving. Covers the automatic road from a Figma frame (the same frame always gives the same clip), rebuilding a UI by hand from a still (a screenshot, an image, a Figma image fill), tuning a clip on a dial panel with a timeline, and checking a render. Use when someone shares a Figma frame, a screenshot or an image of a UI and asks for a reveal, or to tune, re-time or re-render one. Not for a multi-shot product film. Triggers on: reveal, reveal clip, wireframe reveal, animate this UI with the wireframe, show this UI being built, a clip like the analog chat panel one, product teaser, glass pieces, dial panel, editor, open the editor, dials, timeline, beats, stills, render, mp4."
---

# UI Wireframe Reveal

One UI, one shot, 8 seconds, in three beats. The clip shows a thing being made and then the thing itself, so it has
to end on the real UI, sharp and still moving. Every rule below follows from that.

| Clip time | Beat |
|---|---|
| 0 to 3.0 s | The wireframe draws itself: the UI's outline, its words as dashes, its parts as fine outlines. Measures, notes and dotted floor lines appear round it, with its mirror image and floating dust. |
| 3.0 to 5.0 s | The pieces a person would press or read first rise out of the drawing as glass. They hover, land one after another and melt into the page as the finished UI comes in over the drawing. |
| 5.0 to 8.0 s | The finished UI holds, alive: a loader turns, a progress fill moves, a light crosses a button. The lens opens so most of it is sharp. |

## 1. Pick the road

```
What did they give you?
├── A Figma frame of the UI
│   → scripts/figma-export.js + scripts/new-clip.sh --from; nothing is chosen by hand     (§7a)
├── A still: a screenshot, a PNG or JPG, or a Figma link that is a picture (an image fill)
│   → scripts/new-clip.sh, then rebuild the UI from the picture in the build files       (§7b)
├── A UI that needs more than the rules give
│   → scripts/new-clip.sh, then rebuild the UI in the project's build files               (§7b)
├── A clip that exists, and a note about how much or when (tilt, blur, a later beat)
│   → the project's dial panel, dials/server.mjs                                           (§8)
├── A clip that exists, and a note about what (a different piece, a missing mark, a word)
│   → edit the build files, rebuild, answer on a still                                     (§9)
└── "Does the skill still work on this machine?"
    → rebuild the demo from its own frame                                       (evals/README.md)
```

Never screen-record a clip, and never deliver footage captured in real time. The page is a pure function of time:
every frame is drawn for its own moment, so a still at any moment is exact and a render comes out the same on every
run.

This skill makes the single reveal shot. A multi-shot product film (browser chrome, a pointer walking a flow, closing
cards) is a different job and is not included here.

## 2. Show one look before the full render

1. Before any render, send stills: the drawing just complete, the glass in the air, the UI a second after it is in,
   and the last frame. `scripts/stills.sh` makes all four and a sheet in seconds. A render takes about 7 minutes.
2. When the director works in Figma, put the flat UI, its iterations and the stills into their file first (a scratch
   page, never a product file), and render only once they pick.
3. When two opposite fixes fit one note, show both on one still. "rm the second border" could mean a flatter piece
   or a taller one.
4. A height or a strength is found in two or three rounds of stills, so send each still at once. For a note about
   how much or when, open the dial panel instead of another round (§8).
5. When a new note overtakes a running render, stop the render: it is already out of date. Answer the note on a
   still.

## 3. Frame and format

- **Output:** 1920x1080, 60 fps, H.264 MP4, 8 s (480 frames) unless the clip's timeline says otherwise. No audio.
- **The UI's size:** from a Figma frame, scaled to 722 px tall, or 1100 px wide if it is wider. By hand or from a
  still, build it at the size it was designed (a still at its own px, or scaled so its type is a normal size), kept
  between about 500 and 1150 px tall on the 1440 x 900 page.
- **Which layer is the UI:** the frame's one large child when the frame is a backdrop round it, else the frame.
  The backdrop then becomes the clip's ground.
- **The camera is tipped straight back** (rotateX 40, no turn or roll), centred, with the whole UI in frame, sliding
  25 px down the page. From a Figma frame it is the demo's, `720,602,720,627,.5,.5,960,540,1.55,.4`, with the scale
  lowered only if the UI is too wide for it. By hand the build writes a fit for the UI's size
  (`720,610,720,635,.5,.5,960,540,<scale>,.3`) and refits it when the size changes; leave it unless a still shows
  the UI cut.
- **Depth blur** is .25 to .4 of full: the near and far ends of the UI must still read.
- **Check the frame on stills:** the whole UI is in frame at the last frame, and the drawing is not cut at the top.
  `camera.txt`'s ten fields are in `references/tuning.md`.

## 4. What's on screen

Each rule came from a director's note on a real take. The parameter behind each one is in `references/tuning.md`.

- **The ground is always darker than the UI, in its own colours.** A dark UI is filmed on the frame's own backdrop.
  A light UI gets a gradient between its hues when it has colour, or a solid when it is grey: a white UI stands on a
  deep tone of its brand, with no daylight across it. `scripts/theme.mjs` derives it with the rest of the theme;
  never type a colour in or carry one over from another clip.
- **The finished UI lies on the ground as a thing with a body; it does not float over it.** It comes in set in a
  thin metal frame: 20 px thick, with 3 px of bezel round the screen. Metal is told by its light, not its colour:
  the bezel is lit on the side the light comes from, with a bright line on that edge and a dark one opposite, and
  the wall is banded (bright top line, mid grey, dark core, a lighter band low down, dark foot). It is neutral
  grey, graphite under a dark UI and silver under a light one; never tint it with the UI's colour.
- **Its shadow is soft, close and faint.** It leans along the scene's light and reaches twice as far as it first
  did (`landsize` 2). It was turned down three times, and a crisp shadow cast along the light was sent back as too
  much. Where a shaft of daylight falls, the slab throws a shadow into it along the light, in the shade's own tone,
  and the soft shadow steps back to .35 of itself; in the shade, and with the light off, only the soft one is
  there. Moving the light moves the shadow. `slab`, `slabbezel` and `slabrim` set the frame, `landshadow` and
  `landsize` the shadow; never fake either with a shadow on the UI itself.
- **The drawing is fine and low:** weight .9, at full strength, 20 px above the floor with its marks at 19. It is
  white over a dark UI, and a pale tone of the UI's palette over a light UI's ground, with mirror images at full
  strength.
- **The drawing is finer inside the UI.** Outlines inside it are .62 of a line, a word's dash .18 of its type, a bar
  .3 of its element. The one heavy stroke is half the template's, and there are no heavy corner brackets.
- **What is drawn:** words as dashes, filled or stroked layers as outlines, icons as their own paths. A glass icon
  or a loader is drawn as its outline (a circle when square). A layer named like a progress bar (bar, tape,
  progress, meter) that is long and at most 24 px tall is drawn as one bar.
- **The marks round it:** the UI's width (its layer name) and height; down the right side the first piece (named by
  its words' layer), THREAD, and the last piece; a cross and "NAME × n" on a row of alike pieces; NOTE w × h on the
  largest block of words; the radius; and a count of its parts from the frame's names.
- **The UI is rebuilt, not pasted.** Its words, type and layers are real HTML. Use no real third-party product names
  or logos (use stand-ins), and never put another designer's screenshot into the deliverable.

## 5. Timing

- **The clip starts at the wireframe's first line** (film frame 26) and its last three seconds are the finished UI,
  alive.
- **Glass fades in over .18 s** on a dark UI. A light UI's pieces take .5 s, since at .18 they pop on the dark
  ground and the check flags it.
- **A piece rises in .3 s, hovers, and comes down in .46 s,** one piece after another, .045 s apart as built.
- **The order holds:** the drawing always starts the clip, the page never comes in before the last glass piece has
  set off and risen in, and no glass piece lands long before one that hovers over it. The dial panel's timeline
  keeps these for you.
- **A piece that sets off before the drawing is complete keeps the drawing's pace.** To shorten the drawing and keep
  the reveal as it was, move every later beat earlier by exactly what the drawing lost.
- **The hold is alive to the last frame.** A layer named like a loader (load, spin, dial, thinking) comes a turn and
  a half round and rests in the frame's own pose on the last frame. A progress bar fills from about half to the
  frame's state, its front mark travelling with it. A button of colour with words gets a light across it.

The beats, their parameters and the rules between them are in `references/tuning.md`.

## 6. Glass pieces

- **Which pieces:** the outermost layers that show a fill unlike the UI's or a stroke, are rounded, are 24 px or
  more each way and no bigger than a seventh of the UI's area, and are narrower than it; or square icons of 36 to
  64 px (an avatar, a loader). At most seven, in reading order. "Outermost" means a piece is taken whole: a field
  rises with the button inside it, and the button is not a piece of its own.
- **Thickness:** up to 48 px tall, 20 thick with half the edge lines (`edge` .5); larger, 26 with the edge left as
  it is (`None`). Only a tiny control, such as a 24 px toggle or the sample card's icons, goes thinner (12 to 14).
- **Rows:** two or more small pieces in a row or a stack hover in steps: the one farther up the UI (farther from
  the camera) gets `lift` 16, the nearer one none.
- **The glass is dense, in the piece's own colour.** A face keeps .93 of its colour. A light piece's wall is its
  own white going a shade deeper, only slightly see-through (.58). A dark piece's wall is its own dark a little
  lighter than its face (.85). "Less translucent" means denser, never whiter.
- **In the air:** the pieces hover 50 px up with 6 px of frost and no line of light round the face's edge; the walls
  are solid, with 15 px of frost, at 1.4 of their tones.
- **The top edges are square.** A rounded chamfer (`BEVEL` 3.2 in `build.py`) was picked once for a light popover;
  it is one setting away.
- **A wall that reads as a second border wants more height, not less.** Pieces in the sharp middle of the frame get
  half the edge lines (`edge` .5), or their edges read near white.

## 7. Set up the project (every road)

Needs Node 18+, python3, ffmpeg and a Chromium headless shell (`npx playwright install chromium` gives one, or name
one with `$CHROME_HEADLESS_SHELL`). The skill has no packages to install.

`scripts/new-clip.sh <project folder> <name>` copies `template/` into a project folder and builds it. The project
is the base page (`design/how-it-was-made/kyb-base-site/`), a build script that changes that page by exact
replacements so your UI goes in, the render tools and the dial panel. Everything you edit is in the project's
`design/how-it-was-made/`. Never edit `film-source/site` by hand or while a render runs; for stills during a
render, build into a side folder with `python3 build.py <folder>`.

## 7a. From a Figma frame: `figma-export.js`, `figma_to_page.py`

Nothing is chosen by hand on this road, so a frame animates the same way every time. It needs the Figma connector
(`use_figma`, `get_screenshot`).

1. **Export the frame.** Paste `scripts/figma-export.js` whole into one `use_figma` call, with `FRAME_ID` set to the
   frame's node id. It only reads. Save what it returns, as it is, to `export.json`. Give it the frame the UI sits
   in. If it answers "a picture, not layers", the link is a pasted screenshot: fetch it with `get_screenshot` and
   take the still road (§7b).
2. **Fetch its pictures.** For each id in the export's `rasters` (image fills, and icons too dense to inline), call
   `get_screenshot` on that node with `contentsOnly`, then `curl` the URL it returns to
   `<pictures>/<id with "-" for ":">.png`. Nothing passes through the conversation.
3. **Make the project from it:**
   ```bash
   sh <skill>/scripts/new-clip.sh <project folder> <name> --from export.json <pictures>
   ```
   The converter prints the UI's size and the glass pieces it picked. Read them: they are the clip.
4. **Stills, then render** (§2, §10). Don't edit the generated files. If the clip is wrong, the frame or a rule is
   wrong: change the frame in Figma and export again, or change the rule in `scripts/figma_to_page.py` and say why,
   then rebuild every clip that used it.

## 7b. By hand, or from a still: `build.py`

1. **Make the project.** `sh <skill>/scripts/new-clip.sh <project folder> <name>` builds a sample card, so you start
   from something that renders.
2. **Rebuild the UI in HTML:** its markup in `screen.html`, its styles in `screen.css`. Read every place, size,
   colour, radius, shadow and type style from the Figma frame, layer by layer, or measure it from the still.
   Set `UI_W`, `UI_H` and `UI_RADIUS` in `build.py`'s EDIT block; the camera refits to them on the next build. The markup rules (`data-wf` kinds, glass faces,
   class names to avoid, type) are in `references/rebuilding-a-ui.md`.
   From a still, scale it so the UI is about 500 to 1150 px tall and measure with a small script (edges, text rows,
   colours at points). Real product names and logos in it become stand-ins. A UI the picture cuts off is completed
   in its own style, from the person's other frames of it when there are any. Say what you changed or added.
3. **Pick the glass pieces** (`PIECE_LIST`) by §6.
4. **Make it alive** (`alive.js`): what moves in the last three seconds. Use custom properties on the page's root,
   read by `screen.css`, driven by film time only. Its clock `s` reaches 3.78 on the last frame as built, so a
   loader that must rest there runs on `Math.min(1, s / 3.78)`.
5. **Write the marks** (`hud-shot3.js`) in the pattern of the sample already in that file; its helpers are listed in
   `references/rebuilding-a-ui.md`. The sample draws the frame, WIDTH, HEIGHT, the heading's type, the radius and
   the count; add §4's others yourself (the first and last piece and THREAD down the right, NOTE on the largest
   block of words) and check on a still that no two labels overprint. Name your UI's own parts
   in them.
6. **Build, then look at stills:**
   ```bash
   python3 design/how-it-was-made/build.py
   sh <skill>/scripts/stills.sh <project> <out folder>
   sh <skill>/scripts/stills.sh <project> <out> "bevel=5&walltone=1.2"   # try page parameters without building
   ```

## 8. The dial panel: `dials/server.mjs`

Every project has one, built on [DialKit](https://www.dialkit.dev): the clip's own page, live, with a control for
every setting beside it and the clip's beats on a timeline under it.

```bash
node <project>/dials/server.mjs        # then open http://localhost:4748
```

- **When asked for the editor, the dials or the panel, open it.** Build the project if it has not been built, start
  the server as a long-running process the director can see, and give the link. If port 4748 is taken by another
  project's panel, use `PORT=4749`.
- **Offer it when a note is about how much or when:** more tilt, less blur, a taller wall, a darker ground, the
  chips a beat later, a longer hold at the end. The director finds the value by feel in seconds.
- **The dials:** the camera (angle, size, place, travel), the blur, the ground's colours and daylight, the metal
  frame and its shadow, the drawing, and the glass (height, hover, density, frost, walls, bevel). The camera's dials
  are live; everything else redraws the page in a second or so.
- **The timeline:** one row a beat. Drag a beat to move it, drag its edge to change how long it takes; the clip can
  be made longer or shorter there. Undo and redo (⌘Z, ⇧⌘Z) cover dials and beats alike.
- **Save to project** writes `design/how-it-was-made/dials.json`, and stills and renders use it from then on.
  Render on the director's word.
- **Read `dials.json` before building or rendering,** and say what it holds. It is the director's own hand on the
  clip; never overwrite or delete it without being asked.
- **An agent can set a dial without the panel** by writing `dials.json` and building. Use that to try a value on
  stills, the same as a page parameter.

Every dial, every page parameter and the file's format are in `references/tuning.md`.

## 9. Notes on a clip that exists

- **A note about what is a build, not a dial.** A different piece, a missing mark or a wrong word: edit only the
  files in `design/how-it-was-made/`, rebuild, send a still, then render.
- **Save before any change they might take back,** and keep every take whole with a copy in `looks/`, so "go back"
  is one command:
  ```bash
  sh design/how-it-was-made/snapshot.sh save "$PWD" "$PWD/snapshots" <name>
  ```
- **Notes may come as Figma comments pinned on stills,** and they get rewritten in place. Read them again before
  each answer.
- **"It looks different from before" means the last take they watched,** not the clip as built. Compare with that
  one.
- **Words to read carefully:** "less translucent" means denser in the thing's own colour, not whiter. "A new UI like
  X" changes the kind of screen and borrows X's polish. "More different" means different in kind, not more of the
  same family. A frame of a past clip sent with "like this" gives the camera and the treatment, not the screen.

## 10. Verify and deliver

1. **Render** from the project folder, in the background:
   ```bash
   sh design/how-it-was-made/render-all.sh "$PWD" 12
   ```
2. **Check it:** `python3 design/how-it-was-made/check.py <name>-16x9.mp4` confirms 1920x1080, 60 fps and the clip's
   length, and flags any frame that stands apart from its neighbours (a pop, a flash, a missing piece). Find a
   flagged frame with `ffmpeg ... select='between(n,N-2,N+2)'` and a difference image. `references/tuning.md` lists
   the usual causes.
3. **Look at frames** from the encoded file, not only from the page: the drawing complete, the glass in the air,
   the last frame.
4. **Set it beside a reference** when there is one, the demo or a past take:
   `sh <skill>/scripts/compare.sh <reference.mp4> <name>-16x9.mp4 <out>` gives a side by side, a sheet and how far
   apart they are.
5. **Report:** the file's path, its resolution, frame rate, length and size, the check's result, and which frames
   you looked at. Say what `dials.json` held for this render. Mark a clip you rendered but did not check as not
   verified.
