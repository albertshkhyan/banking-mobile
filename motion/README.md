# Motion design pipeline

Animations for this app are designed in [motion-graphics-mcp](https://github.com/albertshkhyan/motion-graphics-mcp)
as editable, versioned projects, reviewed as rendered previews, and only then implemented in
React Native. The design project is the source of truth for timing; the Reanimated code quotes it.

```
motion/
├── README.md                  this guide
├── theme.json                 colours the previews use (mirrors src/shared/config/theme.ts)
├── scripts/build.mjs          rebuilds every project through MCP tool calls (reproducible)
├── reports/capabilities.json  what the server offered when last checked (tools, presets, binaries)
├── bottom-nav-sink/           one folder per animation (this one: the tab bar)
│   ├── project.mgm.json       the editable source (layers, keyframes, easings, markers)
│   ├── renders/               verified MP4 + GIF + contact sheet
│   ├── exports/timing-spec/   every keyframe with CSS and Reanimated equivalents
│   ├── exports/bundle/        portable copy of the project with attribution
│   └── reports/               QA report, critique, export-compatibility report
├── bottom-nav-notch/          the previous tab bar design (arc through the notch), kept for reference
├── intro/                     cold-start intro; also exports the Lottie in exports/lottie/
├── elements/                  shared element motions: reveal, press, toggle, value, confirm
├── balance-ticker/            balance changes: digits roll, amount tints
├── skeleton/                  loading state: placeholder blocks, a sweeping band, hand-off to content
├── blender/card_studio.py     bakes the 3D card's reflection map; renders its hero still and turntable
├── card/renders/              the card's hero still and turntable, lit by the same studio
└── qa/                        Maestro flows, QA runner and the evidence it produced
```

## Setup

Both servers are registered in [`.mcp.json`](../.mcp.json) (Claude Code) and `.cursor/mcp.json`
(Cursor, git-ignored, same content):

| Server | Command | Needs |
| --- | --- | --- |
| `motion-graphics` | `node ~/motion-graphics-mcp/apps/mcp-server/dist/index.js --root <repo>/motion` | Node 22, FFmpeg |
| `blender` | `uv --directory ~/blender-mcp run blender-mcp` | Blender 4.2+ with the `blender_mcp` add-on, a scene open |

The `--root` flag confines the motion server to this folder: it cannot read or write anything
else in the repo. Check the setup any time with:

```bash
node motion/scripts/build.mjs --check    # connects, lists tools, presets and binaries
```

The Blender add-on is installed in Blender 5.2. The Blender server connects to a running Blender
window on first use; it reads its token from `~/.blender-mcp/token-9876`, which Blender writes on
start. Nothing in the app uses Blender yet (it is reserved for 3D asset work on the card).

## Workflow for a new animation

1. **Brief.** Decide what the motion must communicate and which UI element owns it. Pick a
   template from `list_presets` if one fits (30 ship with the server, e.g. `logo-reveal`,
   `ui-bottom-nav-notch`, `text-rise`).
2. **Build.** Add an entry to `PROJECTS` in [`scripts/build.mjs`](scripts/build.mjs): create the
   project with the app's canvas (1080×1920 at 60 fps for mobile UI), apply presets, patch layers
   with the app's icons and colours from `theme.json`. Or do the same interactively from Cursor or
   Claude Code by asking the agent; the script is how the result stays reproducible.
3. **Review.** `preview_scene` returns a contact sheet; look at it. `critique_animation` and
   `generate_qa_report` score timing, easing, clipping, flashing and reduced-motion support and
   name the tool call that fixes each finding. Iterate on the project, not on app code.
4. **Export.** `export_project kind=timing-spec` writes every keyframe with its Reanimated
   equivalent and the measured curve error. `get_export_compatibility` says what the target
   platform can and cannot reproduce. For non-interactive motion, `export_lottie` produces a Lottie
   file (shadows, blur and glow are dropped and listed in its report).
5. **Implement.** Interactive motion is written natively (Reanimated 4 + react-native-svg) using
   the timing spec. Make every track interruptible: derive the tracks from one shared progress, or
   animate each from its current value. Quote the spec in a constants module next to the component
   (see [`src/core/navigation/tab-bar-motion.ts`](../src/core/navigation/tab-bar-motion.ts)).
6. **Verify.** Record the real thing with the Maestro flows in `qa/` and compare transition
   durations with the spec.

`node motion/scripts/build.mjs [project]` reruns steps 2 to 4 for one or every project and writes
`reports/last-build.json`.

## Bottom navigation (shipped)

Design: [`bottom-nav-sink/project.mgm.json`](bottom-nav-sink/project.mgm.json), built by
`PROJECTS['bottom-nav-sink']` in `scripts/build.mjs`. A 4.2 s loop on a tilted phone with five
reference tabs (Grid, List, Swap, Wallet, Profile): Swap → List → Grid → Profile → Swap, first
frame equal to the last. The app keeps its own four tabs and the same moves.

![Bottom navigation design render](bottom-nav-sink/renders/bottom-nav-sink.gif)

On a tab change the active circle **sinks** into the bar, the U-shaped **cutout travels** on its
own, and the circle **rises** at the new tab with a small spring. The circle is drawn under the
pill, so the pill's own surface hides it as it sinks; it shows wherever the cutout is.

| Artefact | Where |
| --- | --- |
| Verified render (540×960, 60 fps, 252 frames) | `bottom-nav-sink/renders/bottom-nav-sink.mp4` |
| Timing spec | `bottom-nav-sink/exports/timing-spec/main.timing.json` |
| QA report (score 98/100, no errors) | `bottom-nav-sink/reports/qa-main-r41.md` |
| Implementation | `src/core/navigation/banking-tab-bar.tsx`, `tab-bar-motion.ts`, `tab-icon-drawings.ts` (generated) |
| Device evidence | [`qa/README.md`](qa/README.md) |

| Track | Design | Implementation |
| --- | --- | --- |
| Cutout travel | 0.44 s + 0.07 s per extra slot, easeInOutCubic | `withTiming`, same duration and curve |
| Circle sinks | 0.18 s easeInCubic, down 0.78 × its diameter, scale 0.8 | `withTiming` on a 0–1 sink amount |
| Circle out of sight | fades over the last 0.1 s of the sink | opacity follows the sink amount |
| Circle rises | from 0.08 s before the cutout arrives, 0.3 s easeOutBack | `withSpring` 300 ms, damping ratio 0.6 |
| Bar icon of the old tab | fades in 0.12 → 0.36 s | as the circle goes out of sight |
| Bar icon of the new tab | fades out 0.26 → 0.08 s before arrival | same |

**Brush-drawn selection (app only).** A tab change reads as one gesture: the cutout travels, the
circle rises and settles, and then the icon draws itself inside it with a brush and fills in. The
finished icon is the Ionicons glyph at the same size and position (measured within 0.2 px of the
font icon on both platforms). The design loop shows its icons whole; this lives only in the app.

![Brush drawing on iOS, Home → Accounts, 60 fps](qa/evidence/ios-brush-reveal-60fps.png)

[Cards → Accounts on Android at normal speed](qa/evidence/android-accounts-brush-realtime.gif)

- **Gestures.** [`scripts/tab-icon-strokes.mjs`](scripts/tab-icon-strokes.mjs) reads the glyphs
  from `Ionicons.ttf` (opentype.js from the motion-graphics-mcp checkout, like `build.mjs`) and
  writes [`src/core/navigation/tab-icon-drawings.ts`](../src/core/navigation/tab-icon-drawings.ts).
  Strokes run one after another, with a short lift between them. The longest stroke gets the
  largest share of the 550 ms:

  | Tab | Strokes (start + duration) |
  | --- | --- |
  | Accounts | outer contour from the top-left corner (down, along the bottom, up the right, into and out of the slot, over the flap) 0 + 400 ms; lift 40 ms; clasp 440 + 110 ms |
  | Home | roof from the left eave over the peak and chimney 0 + 220 ms; lift 40 ms; walls from the gable through the doorway 260 + 290 ms |
  | Cards | top band 0 + 150 ms; body 180 + 260 ms; chip 470 + 80 ms (30 ms lifts) |
  | Settings | gear tooth by tooth from the top 0 + 340 ms; ring 380 + 80 ms; hub 490 + 60 ms |

- **Brush.** Each stroke is a filled, tapered shape along its centreline: 30 % of full width where
  the brush touches down, swelling over 60 units to a slightly wider middle, thinning to 25 % over
  the last 80 units as it lifts. It is revealed by a mask, its centreline stroked a little wider
  than the brush, with `strokeDashoffset` running from the length to 0, and clipped to the glyph so
  the drawing never leaves the icon's silhouette. A dot at the head, as wide as the brush there, is
  the tip the eye follows; it sits outside the clip so it stays round on thin parts of the outline.
- **Speed.** Near-linear, so the drawing is easy to follow: each stroke eases in and out a little
  (from 75 % and down to 85 % of its cruising speed) and slows only gently where the outline bends
  (turn angle per unit length, smoothed over about 20 units). The generator stores the drawn share
  at 17 evenly spaced times; the app interpolates it.
- **Timing.** The drawing has its own animation, separate from the cutout and the circle. It waits
  until the risen circle has settled at the destination (its sink value within 0.01 of rest and
  moving less than 0.002 a frame, read from the live position so it holds for any jump length),
  then starts 60 ms later (`MOTION.brushDelayMs`). The strokes take 550 ms and the fill floods in
  over the next 90 ms; until then the finished glyph stays hidden. Then the strokes go, so the icon
  at rest is exactly the glyph, crisp at 24 dp. On Android the circle settles about 235 ms after it
  starts rising, so the icon is whole about 0.95 s after it rises.
- **Cutout stretch.** On a jump of more than one slot the cutout's leading shoulder reaches further
  in the direction of travel: 6 dp for two slots, 12 dp from three (`stretchDp`), eased in over the
  first 45 % of the travel. It returns to its resting curve over 220 ms as the circle rises.
- **Interruptions.** Only the destination icon draws; bar icons never do, including the tabs the
  cutout sweeps across. A new press cancels any pending delay or unfinished drawing: the icon it
  belonged to shows whole as its circle sinks, and the latest tab draws from the beginning once its
  circle settles. Navigation itself is never held back. With Reduce Motion on, the finished icon
  shows at once and the cutout does not stretch.
- **Rebuild.** `node motion/scripts/tab-icon-strokes.mjs --preview` regenerates the data and writes
  [`qa/brush/stroke-order.png`](qa/brush/stroke-order.png) (each stroke's brush shape and
  centreline, with dots at equal time steps, closer together where the brush slows),
  [`qa/brush/reveal-frames.png`](qa/brush/reveal-frames.png) (every icon every 50 ms) and
  [`qa/brush/wallet-frames.png`](qa/brush/wallet-frames.png) (the wallet every 25 ms), all drawn
  with the app's mask technique. The generator checks that every icon's strokes add up to the same
  550 ms. A tab whose icon has no drawing shows its plain icon.

Every track is its own animation that starts from its current value, so a press that lands
mid-transition carries on from wherever things are: the cutout turns around, a sink under way keeps
its finish time, and tapping back to the tab the circle has not left yet just brings it back up.
With Reduce Motion on, every track jumps to the new tab at once.

Two platform details. The circle's shadow is a `boxShadow`, not Android `elevation`, which would
lift it above the pill whatever the drawing order. In the design, a drop shadow on the phone body
crashed the renderer while the phone overflowed the frame, so the phone has none.

**Previous design.** Until 2026-12-10 the bubble travelled with the notch on an arc through it,
with squash and stretch ([`bottom-nav-notch/`](bottom-nav-notch/), from the `ui-bottom-nav-notch`
template). That project stays for reference; the app no longer follows it.

## Cold-start intro (shipped)

Design: [`intro/project.mgm.json`](intro/project.mgm.json), built by `setupIntro()` in
`scripts/build.mjs`. The bank mark assembles inside its tile (tile and ripple, base, four columns,
roof draw, one pulse), then the wordmark and tagline rise in. It plays once, over the first screen,
while that screen loads.

![Intro design render](intro/renders/intro.gif)

The project has three compositions:

| Composition | Use |
| --- | --- |
| `main` (1080×1920, 2.4 s) | Full-screen preview with gradient and words, for review only |
| `mark` (480×480, transparent, 1.6 s) | Exported as Lottie: `assets/lottie/intro-mark.json` |
| `mark-reduced` (480×480, 0.6 s) | Fade only, the reduced-motion variant: `assets/lottie/intro-mark-reduced.json` |

Only the mark is a Lottie. The gradient and the words are native (`GradientView`, `ThemedText`),
timed with Reanimated from the spec, so text stays sharp, scales with the system font size, and
uses the app's own font. The preview's words use Poppins, the server's built-in font, as a stand-in.

| Artefact | Where |
| --- | --- |
| Verified render (60 fps) | `intro/renders/intro.mp4` |
| Timing spec | `intro/exports/timing-spec/main.timing.json` |
| QA report (score 94, no errors) | `intro/reports/qa-main-r67.md` |
| Lottie reports (schema, Skottie check) | `intro/reports/lottie-mark.json`, `lottie-mark-reduced.json` |
| Implementation | `src/presentation/components/intro/`, mounted in `app/_layout.tsx` |
| Device evidence | [`qa/intro.md`](qa/intro.md) |

| Track | Spec | Implementation |
| --- | --- | --- |
| Mark | 0–1.6 s, pulse at 1.15 s | `LottieView` plays `intro-mark.json` once |
| Title | rises 12 dp and fades in, 1.05–1.55 s, easeOutCubic | `withDelay` + `withTiming`, `EASE_OUT_CUBIC` |
| Tagline | same move, 1.30–1.80 s | same |
| Hold | lockup complete until 2.2 s | timer, then waits for the first screen (at most 4 s more) |
| Exit | not in the design | lockup fades 180 ms, then the gradient 220 ms |
| Reduced motion | `mark-reduced`: 0.3 s fade | reduced Lottie, words fade without rising, done at 0.9 s |

Constants live in [`intro-timing.ts`](../src/presentation/components/intro/intro-timing.ts).
A tap anywhere skips to the end; the overlay is one accessible element labelled
"SecureBank. Banking made simple." with a hint to double-tap to skip.

### Things the intro taught the pipeline

- **lottie-ios needs `st` on every layer.** motion-graphics-mcp leaves out layer fields that equal
  the spec default (`st`, `sr`, `ddd`, `ao`, `bm`). Skottie and lottie-web accept that; lottie-ios
  silently refuses the file, with no load, failure or finish callback. `build.mjs` therefore runs
  `normalizeForLottieIos` after every export and records the fields it added in
  `reports/last-build.json`. This is worth fixing in the exporter upstream.
- **`onAnimationLoaded` never fires in Expo Go on iOS** (lottie-react-native 7.3). The mark reports
  ready from `onLayout` as well, and the overlay starts anyway after 800 ms.
- **Web uses a static mark.** lottie-react-native on web needs `@lottiefiles/dotlottie-react`.
  Rather than add a dependency for one screen, `intro-mark.web.tsx` shows the finished mark with a
  Reanimated fade and scale.
- **Exit in two steps.** The welcome screen repeats the logo on the same gradient. A single
  crossfade showed both logos for about 250 ms; fading the lockup first, then the gradient, leaves
  one empty gradient frame between them.
- **Review notes.** The critique flagged two 33 ms jumps on the icon group and five layers starting
  together at 1.15 s. The jumps are the group's bounds growing as columns and roof appear; the five
  layers are the mark's single pulse. Both were left as designed.
- **Skottie verification of `intro-mark.json` fails narrowly**: worst frame 41, mean absolute error
  1.70 against a 1.5 limit, with no pixels over the difference threshold. The error sits on the
  round caps of strokes while they draw. The reduced file passes. On device the mark matches the
  render.
- **Splash screen.** `app.json` still has Expo's placeholder splash. Replacing it with the mark on
  `#1A3C8B` would make the native splash hand off to the intro without a white flash. That is a
  branding change and was left out of this work.

## Element motions (shipped)

Design: [`elements/project.mgm.json`](elements/project.mgm.json), built by `setupElements()` in
`scripts/build.mjs`. One storyboard plays the five small moves every screen shares, one after
another, on a 390 × 844 dp phone at 2×.

![Element motions design render](elements/renders/elements.gif)

| Motion | Spec | Code | Where it is used |
| --- | --- | --- | --- |
| Reveal | rise 16 dp + fade, 420 ms easeOutCubic, 60 ms stagger (capped after 8 steps) | `Reveal` | welcome, home, cards screens |
| Press | 0.97 in 90 ms easeOutQuad, spring back 300 ms (damping ratio 0.6) | `PressableScale` | every `Button`, action pills, balance eye, bell, View All, copy |
| Toggle | 300 ms spring, thumb stretches 4 dp mid-travel, track colour follows | `CardStatusToggle` | card status, plus a selection haptic |
| Value | dots shrink out 150 ms, amount rises 6 dp while its digits roll up from 0 over 700 ms | `BalanceCard`, `MaskedBalanceDots`, `RollingNumber` | home balance |
| Confirm | check pops 250 ms easeOutBack, holds 1.2 s, crossfades back 200 ms | `CopyNumberCard` | copy card number; the status lock pops the same way |

The primitives live in [`src/shared/motion/`](../src/shared/motion/), and
[`motion-tokens.ts`](../src/shared/motion/motion-tokens.ts) quotes the numbers above. Like the
tab bar, the design shows overshoot with easeOutBack and the code uses duration-based springs, so
a press released mid-dip, or a toggle flipped twice, carries on from where it is.

**Entrance gate.** The intro covers the first screen on a cold start, so an entrance on mount would
play unseen. The root layout wraps the navigator in `EntranceGate`, closed while the intro plays
and opened when the intro's background starts to fade (`onUncover`). Every `Reveal` waits for
it; screens visited later play on mount.

**Reduce Motion.** `Reveal` becomes a 200 ms fade with no rise or stagger; the balance amount
fades in at its final value without rolling; springs (press, toggle) and Reanimated layout
animations (dots, check, lock) complete at once.

**Review notes.** The design QA scored 91. The critique's remaining items were checked and left:
the amount's 1.05:1 contrast is measured against the page, not the dark card it sits on; the
toggle thumb's stretch is a width animation, which the analyser does not count as squash and
stretch; and the 1.8 s without motion at the end is the confirmation's intended hold. An earlier
build lost the F of "CONFIRM" to Poppins' ligature in the renderer, so that label reads "COPIED".

Behaviour changes that came with the motion: the card status lock now shows closed when the card
is inactive (it always showed open), and `Button` presses scale instead of dimming. `Button` still
ignores its `style` prop, as before; fixing that would move the welcome and login layouts, so it is
left for a separate change.

## Balance ticker (shipped)

Design: [`balance-ticker/project.mgm.json`](balance-ticker/project.mgm.json), built by
`PROJECTS['balance-ticker']` in `scripts/build.mjs`. The balance card on the Home header's blue,
rising by $1,111.22 and falling back, 3.2 s, first frame = last frame.

![Balance ticker design render](balance-ticker/renders/balance-ticker.gif)

| Track | Spec | Code |
| --- | --- | --- |
| Roll | each changed digit rolls to its new value, 600 ms easeOutCubic | `RollingNumber` (`MOTION.ticker.rollMs`) |
| Stagger | 40 ms between changed columns, rightmost first, like an odometer | `staggerMs` |
| Tint | amount turns green (up) or red (down) in 150 ms, holds 600 ms, back to white in 400 ms | `useChangeTint` in `BalanceCard` |

**How it is built.** [`RollingNumber`](../src/shared/motion/rolling-number.tsx) splits the
formatted amount into characters. Each digit is a window one line tall over a strip of 0–9 (one
multi-line `Text`), moved on the UI thread; signs and separators stay put. Columns are matched from
the right, so a new leading digit leaves the others alone, and a change during a roll carries on
from where the strip is. The step between digits is measured (strip height minus one line, over
nine), so platform font padding cannot drift it. The tint is a Reanimated CSS colour transition on
each glyph. The balance reveal uses the same columns: on reveal every digit rolls up from 0, which
replaced the JS-thread count-up.

**Trigger.** Pull to refresh on Home refetches the profile, summary, unread count and
transactions; a changed balance rolls. The mock API returns a fixed balance, so to see it locally
run a copy of `scripts/mock-server.js` whose `/accounts/summary` changes between calls.

**Reduce Motion.** Digits change in place (no roll); the tint stays, since it is colour, not
movement.

**Review notes.** The design QA scored 68. What it flags was checked and left: "layers start
moving together" counts the digits inside one column; the follow-through and squash suggestions
would bounce digits past their window, which reads as an error on a balance. Two findings were
fixed: the QA counted clipped-away digits as off-frame (the design's strips now hold only the
digits each roll passes), and it measured the white amount against the page instead of the card
(the design now sits on the header's blue, as in the app). On Android the first build gave every
strip digit its own `Text`, about 160 colour transitions per change, and the tint faded back
unevenly; one `Text` per strip fixed it.

## 3D card studio (shipped)

The 3D card was lit by an ambient light and two directional lights, which make no reflections: the
chip read as flat brown, and turning the card changed its shading only slightly. This pass gives it a
studio to reflect, and lets the phone's own movement turn it a little.

![The card in the studio, turning](card/renders/card-turntable.gif)

**The studio.** [`blender/card_studio.py`](blender/card_studio.py) builds a dark gradient room
with four soft-edged light panels (a broad key just above the viewer, a cool strip on the right,
a warm kicker on the left and a top fill), and bakes it with Cycles into
[`assets/models/card/card-env.jpg`](../assets/models/card/card-env.jpg): a 1024 × 512
equirectangular map, 20 KB. It runs headless with `--factory-startup`, so the user's own Blender
setup is never touched:

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
    --python-exit-code 1 --python motion/blender/card_studio.py -- env        # the reflection map
#   ... -- hero        the still in card/renders/card-hero.png
#   ... -- turntable   the still and 72 frames in card/renders/turntable-frames/ (ignored);
#                      encode them as shown under "Turntable" below
```

Two details make the bake line up with three.js. The panorama camera and the axes are converted
(three's `(x, y, z)` is Blender's `(x, −z, y)`), which was checked by baking coloured markers on
each axis and finding them where three's equirect lookup expects them. The view transform is
Standard, because AgX washes the panels towards white.

**In the app.** [`card-environment.tsx`](../src/presentation/components/cards/card-3d/card-environment.tsx)
loads the map as `scene.environment`. With it the chip is fully metallic and mirrors the
softboxes, while the face stays a satin dielectric (roughness 0.44) with a soft sheen. Measured
against the map:

| Direction the surface mirrors | Map value |
| --- | --- |
| Straight back at the viewer (the card at rest) | 1.0, the key softbox's centre |
| Card turned 8° | 0.31, the softbox's soft edge |
| Card tipped −8° | 0.12, the dark room |

So a few degrees of tilt sweep the chip from bright to dark. The environment also lights the face
diffusely, by 0.26 of its albedo, so the ambient light is lowered to match
(`AMBIENT_WITH_ENVIRONMENT`) and the face keeps its designed colours.

The environment is used only where three can prefilter it (PMREM): WebGL2 with
`EXT_color_buffer_float` or `EXT_color_buffer_half_float`. Elsewhere, and on the iOS Simulator's
software renderer (which stays unlit with `MeshBasicMaterial`), the card renders as before.

Measured on web (Chrome, hardware GL) against the old lighting, at rest:

| Region | Old lighting (sRGB) | Studio (sRGB) |
| --- | --- | --- |
| Face, top | 52, 81, 139 | 67, 90, 145 |
| Face, middle | 51, 91, 138 | 65, 99, 144 |
| Chip | 192, 157, 81 | 234, 189, 95 |

The face's change is an even sheen of about 0.02 (linear) from the key softbox, not a colour shift:
a diffuse change would scale the three channels alike. It fades as the card turns away.

**Device tilt.** [`device-tilt.tsx`](../src/presentation/components/cards/card-3d/device-tilt.tsx)
reads the gyroscope on the UI thread (Reanimated `useAnimatedSensor`) and turns the card against
the phone's rotation, as if it were partly holding still behind the glass:

| Constant | Value | Why |
| --- | --- | --- |
| `GAIN` | 0.6 | share of the phone's turn the card answers with |
| `MAX_TILT` | 0.12 rad (7°) | keeps the card under its eye button |
| `RECENTER_SECONDS` | 0.9 s | the tilt leaks back to zero once the phone is still |
| `DEADBAND` | 0.002 rad | smaller changes request no frame, so a still phone renders nothing |

It integrates the rotation rate rather than reading gravity, so only recent movement counts,
whatever angle the phone is held at. The rates have the same axes and signs on iOS and Android,
while Reanimated's gravity sensor has opposite signs on the two. The tilt is added to the drag and
flip rotation, so the gestures behave as before. `DeviceTilt` is mounted only when the card is
ready, the Cards screen is focused, Reduce Motion is off, rendering is hardware and the platform is
native. Unmounting stops the sensor and puts the card back flat.

**No re-bevel.** The plan allowed for remodelling the card's edge. Measured in Blender, the model
already has 884 vertices, rounded corners with a 10-step rounded edge, and a thickness in true
proportion to its width (1.903 × 1.232 × 0.017; a real card is 85.6 mm wide and 0.76 mm thick). A new edge would also move the UVs
and text slots that `card-layout.ts` measures, so the mesh is unchanged.

**Why not blender-mcp.** Its tools edit a live scene, but without the add-on's Allow Python switch
it cannot render, export or build a world. A bake should be reproducible from a file anyway, so the
script runs Blender directly. Render, export and world tools in blender-mcp would let this run
through MCP.

**Turntable.** The hero still is rendered on a transparent background, for GitHub's light and dark
pages. The studio has no ambient fill (the app adds its own), so it opens up one stop. The
turntable frames are composited onto the app's dark background (#111827) and encoded with ffmpeg:

```bash
cd motion/card/renders
ffmpeg -y -framerate 24 -i turntable-frames/%03d.png -f lavfi -i color=c=0x111827:s=960x640 \
  -filter_complex "[1][0]overlay=shortest=1,format=yuv420p" -c:v libx264 -crf 20 card-turntable.mp4
ffmpeg -y -i card-turntable.mp4 -vf "fps=24,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=sierra2_4a" card-turntable.gif
```

QA: [qa/card.md](qa/card.md).

## Hand-pull entrance (Home)

The first time Home is shown in an app session, a hand reaches out of the top opening, grips the
dashboard's surface, pulls the content up into place and lets go. The physical cues come from a
10.3 s reference clip: the hand is hidden behind the opening's edge, the shadow is soft where the
hand touches the surface, and the fabric gathers around the grip and stretches towards the pull.
Nothing from the clip itself is used.

<img src="../assets/demo/home-hand-pull-demo.gif" width="280" alt="A hand reaches out from under the Dynamic Island, grips the dashboard and pulls it into place" />

![Home entrance on the iPhone 17 Pro simulator, 30 fps](qa/evidence/ios-hand-pull-30fps.png)

**Beats** (`motion/hand-pull/markers.json`, also as timeline markers in the `.blend`):

| ms | Beat | Hand | Content |
| --- | --- | --- | --- |
| 0–320 | reach | open hand comes down out of the opening, wrist leading, fingers trailing | waits 110 dp low |
| 320–500 | grip | fingers curl pinky first (60 ms stagger to the index); folds gather into the fist | holds |
| 500–950 | pull | wrist leads, fist follows; folds stretch towards the opening | rises with the surface (easeInOutSine), 6 dp past rest |
| 950–1250 | release, settle | opens index first and withdraws; the grip eases off over 240 ms; folds relax by 1250 | settles back the 6 dp (easeOutCubic) |

**Poses** (one rig, keyed every frame; frame = ms × 30 / 1000, in `markers.json` and the `.blend`):
hidden 0, emerging 90, reaching 190, open palm 270, contact 330, closing 400, firm grip 500,
pulling 700, max stretch 920, release 990, retracting 1130 ms.

**Blender.** [`blender/hand_pull.py`](blender/hand_pull.py) builds everything from code and runs
headless with `--factory-startup`:

```bash
B=/Applications/Blender.app/Contents/MacOS/Blender
$B --background --factory-startup --python-exit-code 1 --python motion/blender/hand_pull.py -- build
#   ... -- preview   the 11 key poses, beauty only (hand-pull/preview/), to check before rendering
#   ... -- lookdev   comparison tiles: three looks, front/side/three-quarter views, grip and surface close-ups
#   ... -- sheet SCREENSHOT [V1_RENDERS]   the six comparison sheets (hand-pull/lookdev/)
#   ... -- render    bakes the cloth, then the three passes for all 39 frames (about 5 min, Metal)
#   ... -- pack      the app's atlases and hand-pull-data.ts
#   ... -- all       build, preview, render, pack
```

- **Scene:** `hand-pull/hand-pull.blend` (editable). Fixed orthographic camera over a 400 × 360 dp
  window, 30 fps, frames 0–38. 1 Blender unit = 100 dp, with the opening at the origin.
- **Hand (v2):** a sculpted, realistic right hand,
  [`hand-pull/source/hand.glb`](hand-pull/source/hand.glb) (3.5 MB, made with Meshy AI: 97.6k
  vertices, watertight, no rig, UVs or materials). `build` imports it, turns it into rig space,
  scales it to 1 BU from wrist to middle fingertip, replaces the flat cap where the sculpt stops above
  the wrist with an extruded forearm, and decimates it to about 55k vertices. It is skinned to one
  armature (forearm, palm, three bones per finger, three for the thumb) whose joints were measured on
  the sculpt (`JOINTS` and `RADII` in the script: finger centrelines, where they bend, and the skin
  creases), with dual-quaternion deformation and a corrective smooth that relaxes skin folding inside
  bent joints. Weights are computed per finger chain, so neighbouring fingers never share weights,
  and the wrist blends along a smooth band. Pose angles are relative to the sculpt's own, slightly
  cupped rest pose; the fist is looser than a real one (72/88/48°), since a tighter one pushes the
  sculpt's fingertips through its palm, and the fabric fills it. The thumb's fist pose is solved by
  a grid search so it rests clear of the index finger. The rig's root is solved per frame from where
  the knuckle line has to be, so the fist, the cloth hook and the content offset follow one curve.
  Scale: the fist is about 60 dp across.
- **Looks:** `STYLE` in the script. **A** (shipped): navy #1A3C8B jacket sleeve with a white shirt
  cuff. It continues the header on both iOS and Android, and the cuff gives one premium accent.
  **B**: a black sleeve that reads as part of the Dynamic Island; on Android, with no island, it
  is a black bar. **C**: bare forearm (the extruded part shows a faint ring where it meets the sculpt). All share matte, slightly desaturated skin (no sheen or
  coat), a cool key light and a cyan #0891B2 bounce that is light-linked to the hand only.
- **Comparison sheets** (`hand-pull/lookdev/`, made before the production render): 01 v1 vs v2
  in Home, 02 the three looks, 03 views of look A, 04 topology and rig (a blender-mcp viewport
  screenshot of the saved `.blend`), 05 the eleven poses composited into Home, 06 grip and surface
  close-ups. The tiles and composites they are made from are rebuilt and not committed.
- **Surface:** a cloth patch in the app's header gradient (#1A3C8B → #0891B2), pinned at all four
  edges and at a disc under the fingertips. Two hooks do the work: one carries the disc with the
  fist, the other feeds a little cloth in from the opening so the pull is not one taut sheet. At
  release the hook strength eases to zero and the cloth springs back.
- **Bake:** the cloth is baked to its point cache before rendering. An unbaked cache is thrown away
  when the passes change visibility, which made every fold frame the same.

**Passes** (`hand-pull/renders/{hand,shadow,folds}/`, 800 × 720 PNG, 2 px per dp, same camera and
frames). The PNG masters (21 MB) are not committed. `render` rebuilds them from the `.blend`.

| Pass | How it is made | Drawn in the app |
| --- | --- | --- |
| hand | beauty render on transparency; the surface is a holdout, so cloth that rises over the fingers hides them | above everything, clipped at the opening |
| shadow | the hand casting but invisible ÷ the same render without the hand, as dark alpha | on the surface, under the hand, clipped at the opening |
| folds | the cloth ÷ the flat patch, as black (darker) or white (lighter) alpha, feathered 24 dp at the edges | over the content, so the app's own colours show through |

The ratio passes are what let the folds sit on the real UI: a flat surface is fully transparent,
so only the change in shading is drawn, and the edges disappear into whatever is behind them.

**Runtime assets** (`assets/motion/hand-pull/`, WebP, `-q 90 -alpha_q 100`, 1.1 MB in all,
38.6 MB decoded, v1 was 43 MB):

| Atlas | Cells | Cell (dp) | Size |
| --- | --- | --- | --- |
| `hand.webp` | 33, from frame 1 | 118 × 195, a window that follows the wrist, sized by `pack` from the frames' bounds | 162 KB |
| `shadow.webp` | 33, from frame 1, half resolution | 166 × 289 | 190 KB |
| `folds.webp` | 26, frames 10–35 (the others are flat) | 400 × 360 | 744 KB |

Cells have 4 dp transparent gutters: without them Android's filtering pulled a light line from the
neighbouring cell under the hand. `pack` also writes
[`hand-pull-data.ts`](../src/presentation/components/home/hand-pull/hand-pull-data.ts): beats,
atlas geometry, the hand window's track and the content offset sampled at 60 fps.

**In the app.**
[`hand-pull-entrance.tsx`](../src/presentation/components/home/hand-pull/hand-pull-entrance.tsx)
is a hook that Home calls before its loading and error branches.

- **Clock:** one Reanimated value runs from 0 to 1250 ms, linear, on the UI thread. It picks the
  atlas cells (stepping at the render's 30 fps), moves the hand and shadow windows smoothly along
  the track, and gives the content its offset. The folds are not cross-faded between frames:
  stacking two translucent frames thins their combined coverage, so the folds would pulse. The content is the wrapper around the header, balance
  card and transactions, so they move together. The tab bar is outside the screen and stays put.
- **Start:** Home's first focused entry in a session, once the data is in, the content has laid
  out, the cold-start intro has handed over, and the atlases have decoded (`Image.loadAsync`, off
  the JS thread). If the atlases are not ready 1.2 s later, the hand is skipped and the content
  eases up in 320 ms. The atlases (about 43 MB decoded) are released when the entrance ends, when
  they finish decoding after it has ended, or when Home unmounts first.
- **Opening:** on iOS with a top inset of 55 dp or more, it is the Dynamic Island's centre line, so
  the hand comes out from under the island. Elsewhere it is the top of the app's content
  (`insets.top`).
- **Layers:** the folds are over the content, then the shadow, then the hand. The shadow and hand
  are clipped at the opening. A backdrop in the header colour fills the gap the lowered content
  leaves. All layers have `pointerEvents="none"` and are hidden from accessibility.
- **Ends cleanly:**
  - Reduce Motion: Home renders at rest. Like the rest of the app, it reads the setting at launch
    (Reanimated's `useReducedMotion`), so turning it on while the app runs takes effect after a
    restart.
  - Leaving Home before the entrance is done, once Home's content has been on screen: it stops and
    Home is put at rest, so coming back finds it ready.
  - Coming back later in the session: nothing plays.
  - While the entrance waits or plays, Home's Reveal entrances mount finished (`SkipEntrances`), so
    the two motions do not stack.

**Why not blender-mcp for the build.** Same reason as the card studio: without the add-on's Allow
Python switch, it cannot bake a cloth sim, render passes or run the packing step. The script is
the reproducible path. blender-mcp is used to inspect the result: `build` saves the `.blend` with
its viewports framed on the hand (solid shading, wireframe, bones in front) at the firm-grip
frame, with nothing selected, so a viewport screenshot shows the topology and the rig (sheet 04).

QA: [qa/hand-pull.md](qa/hand-pull.md).

## Skeleton loading (shipped)

Design: [`skeleton/project.mgm.json`](skeleton/project.mgm.json), built by `PROJECTS.skeleton` in
`scripts/build.mjs`. Home's loading state at 390 × 844: placeholder blocks where the dashboard's
text and rows will be, two passes of a leaning highlight band, then the 200 ms hand-off to the
real content at 3.4 s. The block positions are measured from the app (59 dp top inset), so the
design and the screen line up block for block.

![Skeleton design render](skeleton/renders/skeleton.gif)

| Track | Spec | Code (`MOTION.skeleton`) |
| --- | --- | --- |
| Sweep | the band crosses the screen in 1.1 s, easeInOutSine, then rests 400 ms (a 1.5 s cycle) | `sweepMs`, `restMs`, `EASE_IN_OUT_SINE` |
| Band | 140 dp wide, transparent → highlight → transparent | `bandDp` |
| Lean | the band's x shifts 0.35 dp per dp down the screen, so it reaches the lower blocks first | `tilt` |
| Hand-off | when the data arrives the skeleton fades out over the content, 200 ms easeOutCubic | `outMs` |
| Tones | on the blue: white at 16 %, highlight 30 %; on cards: `#E9EDF3` (dark `#2B3544`), highlight white 75 % (dark 8 %) | `TONES` in `skeleton.tsx` |

**How it is built.** [`shared/motion/skeleton.tsx`](../src/shared/motion/skeleton.tsx) has three
parts. `SkeletonGroup` runs one clock on the UI thread for every block inside it, and screen readers
hear it as a single busy "Loading" element. `SkeletonBlock` is a rounded shape that clips its own
slice of the band: it measures where it sits in the window and offsets the band by that, so the
slices of separate blocks read as one band crossing the screen. `SkeletonHandoff` lays the skeleton
over the screen, keeps it mounted while it fades out, then unmounts it. The content mounts under it
in its final place.

**Screens.** Home (`HomeSkeleton`) and Accounts (`AccountsSkeleton`) mirror their screen's spacing
line for line. Text lines are blocks centred in a box of the text's line height, and the balance
cards follow their masked state (dots), since that is how they first show. On Home, during the
first visit's hand-pull, the skeleton waits 110 dp low with the content (`holdOffsetDp` from
`useHandPullEntrance`), so the fade lands on content in the same place and the hand then pulls it
up. On Accounts the content's own rise-in is skipped under the fade; rows that come in later with
a new filter still rise in.

**Reduce Motion.** No band; the blocks breathe between full and 55 % opacity every 900 ms.
Not checked on a device: Reduce Motion was left off on both simulators.

**Review notes.** The design QA scored 0 with 0 errors and 91 warnings, and none of them needs a
change. Nearly all are framing warnings, and they come from the technique: each block's copy of
the band waits off-frame between sweeps and is clipped by its block, and the header gradient runs
past the top of the frame on purpose. The critique's 492 suggestions (squash, follow-through,
arcs, anticipation) are character-animation principles that don't apply to a placeholder. Its
contrast findings measure text that is invisible until the hand-off. QA on devices:
[`qa/skeleton.md`](qa/skeleton.md).

## All cards carousel (shipped)

"All cards" on the Cards tab opens every card as a 3D model on a vertical wheel, like a picker
drum seen from the side: the card in front faces the viewer at full size, the cards above and
below tilt away with the drum and recede, the back half is hidden. Swiping up or down turns the
drum, and it settles on a card. A label under the wheel names the card in front, and the button
below it ("Set as active card") makes that card active and returns to the Cards tab. Tapping a
card above or below the front turns the drum to it; the button is the only way to select.

**One canvas.** `DebitCreditCard3D` owns a GL context per card, and Android allows only a handful.
[`card-carousel-3d/`](../src/presentation/components/cards/card-carousel-3d/) draws all eight
`CardModel`s in one perspective `Canvas`. The camera sits at the distance where one scene unit is
one dp on the plane of the front card, so the front card's hit target is a plain rectangle and the
tilted neighbours' are the bounding boxes of their projected corners (`card-carousel-layout.ts`),
each clipped away from the front card's. The model, textures and studio map are loaded once and
shared.

**Layout** (`card-carousel-layout.ts`, in dp):

| Constant | Value | Meaning |
| --- | --- | --- |
| `SIDE_PADDING` | 24 | the front card spans the screen minus this each side |
| `GAP` | 1.15 | the drum's radius over the smallest at which tangent cards touch, `h / (2 tan(π / n))` |
| `CAMERA_FOV` | 22° | shared with the single card; the camera distance follows from the view height |
| `CAROUSEL_MARGIN` | 16 | the visible cards keep this clear of the top and bottom of the wheel area |
| `NEAR_SLACK` / `FAR_SLACK` | 2 / 1 | near plane two card heights before the front card, far plane one past the back of the drum |

Card *i* sits at angle θ = *i*·step + rotation on a drum whose axis is horizontal: y = −R sin θ,
z = R cos θ − R, tilted by θ, so the next card is below the front one and a swipe up brings it
up, as in a list. A card shows while cos θ > 0.02 (hidden a degree before edge-on, where its
thickness would still paint a hairline). On an iPhone 15 the card is 342 × 221 and R = 307; on
a 375 × 520 wheel area the card and radius shrink (to 307 × 199 and 276) until the projected
silhouette of the front card and its neighbours fits. The near and far planes hug the drum so the
depth buffer resolves the printed overlays on tilted cards.

**Motion** (`card-carousel-motion.ts`): one spring on the rotation, in radians, unbounded.

| Moment | Spec |
| --- | --- |
| Entrance | the front card mounts first and shows under a placeholder; the rest mount nearest first, one per frame. After the last one the drum, at rest with the active card in front, gets a nudge (`ENTRANCE_KICK` −3.5 rad/s, peaking at about 8°) that springs back with `TURN_SPRING` (0.6 s, damping ratio 0.8), so no mount lands mid-spring. |
| Drag | after 8 dp vertically (12 dp sideways fails the gesture, so the back swipe still works): the drum's surface follows the finger one for one (`translationY / R`), damped at `DRAG_RATE` 24/s. A touch on a turning drum catches it. |
| Release | the speed is projected 0.25 s ahead (`FLING_TIME`), clamped to 3 cards (`MAX_FLING_STEPS`), rounded to the nearest card, and the drum springs there with `TURN_SPRING` carrying the finger's speed. |
| Detent | each card passing the front updates the label and plays a selection haptic. |
| Tap | a card above or below turns the drum to it the short way round with the same spring. |
| Button | disabled until the front card has drawn and while the drum moves; a selection haptic, then the Cards tab with that card. |
| Reduce Motion | no entrance nudge, every card mounts at once; a drag still follows the finger, letting go lands on the nearest card at once, and so does a tap. The label is told by the motion itself, not by a frame. |
| Frames | on demand: the canvas renders only while the drum moves, one frame at a time on a software renderer, with trailing frames on iOS (`scene-support.tsx`, shared with the single card). |

**Keeping it smooth.** The scene component is memoized and the card groups keep one ref callback
each, so a detent or the end of a turn (label, button, hit targets) never re-renders a mesh; the
three hit targets are keyed by slot (above, front, below) so a detent moves them instead of
remaking them. With `EXPO_PUBLIC_LOG_LEVEL=debug` every turn logs `wheel frames` (count, mean,
p95, max, frames over 33 ms, scene renders) once the drum settles. Measured in development on
the Android emulator with the host GPU (`emulator -gpu host -memory 4096`): entrance 17 ms a
frame, flings 19–33 ms, a slow drag 24 ms, three.js's own render 1–15 ms, zero scene renders
during a turn. With the AVD's default software GPU every frame is 150–700 ms, the single card
on the Cards tab janks the same, and `dumpsys gfxinfo` reports seconds of GPU time: judge
smoothness on a device or a GPU-backed emulator, never the iOS Simulator or a software AVD.

**Finishes.** The model's base colour is the classic blue card. Every other finish draws the body
as a plain material in its colour (`card-finishes.ts`: colour, metalness, roughness, ink) and lays
the chip, strip and panels over it from `assets/models/card/card-overlay.png`, with the labels
from `card-overlay-labels.png` tinted per finish. Both are keyed out of the base colour by
[`scripts/card-overlay.py`](scripts/card-overlay.py): the background is a noise-free vertical
gradient, so each row's background is its median over plain columns, a pixel's alpha follows its
distance from that, and its colour is un-blended so light finishes get no blue fringe. Without
the studio environment, metalness is scaled by 0.4, as for the chip. The data comes from
`GET /cards` (eight cards, one per finish) through a `Card` entity, repository and `useCardsQuery`.

QA: [qa/all-cards.md](qa/all-cards.md).

## Cards load from cache (shipped)

The Cards tab and All cards show the cards at once on a cold launch, and the 3D text is ready
before either opens.

**Persisted query.** `PersistQueryClientProvider` with an AsyncStorage persister
(`src/core/providers/query-persistence.ts`) keeps the `['cards']` query under the key
`banking-query-cache` for seven days (`CACHE_MAX_AGE_MS`), stamped with `CACHE_BUSTER` so a
change of shape drops the old copy. Only successful cards queries are written, and every card is
redacted first (`redactCardSecrets`: `fullNumber` and `cvv` become empty), so what rests on disk
is the id, finish, last four digits, holder name and expiry: never the number or CVV. The
restored copy is marked stale (`dataUpdatedAt` 0), so the screen draws the masked card from it
and one refetch fills the secrets in; until then "Copy Number" is disabled and the 3D card's
CVV reads as dots. Sign-in, biometric sign-in, account creation and sign-out clear both the
in-memory and the on-disk cache (`resetQueryCache`), since the cache carries no user id.

**Warm-up** (`useWarmCards`, mounted in the tabs layout): the model, four textures and the
studio map start downloading at once (`preloadCardAssets`, through `useLoader.preload`, no GL
needed), the cards query runs (an observer, so it waits for the restore), and once the cards
are known the font is parsed and every card's text geometry (number, holder, expiry, CVV) is
built one text per tick, after interactions, into a shared refcounted cache
(`text-geometry.ts`, up to 48 entries, least recently used evicted). Measured on the Android
emulator in development: 50–110 ms per card the first time, 0 ms once cached; on Chrome 2–8 ms.
All cards then mounts its eight cards within a frame or two of the first one showing.

## Card freeze (shipped)

Design: [`card-freeze/project.mgm.json`](card-freeze/project.mgm.json), built by
`PROJECTS['card-freeze']` in `scripts/build.mjs`; renders in `card-freeze/renders/`, timing spec in
`card-freeze/exports/timing-spec/main.timing.json`. Code: `FROST_MOTION` in
[`card-frost-motion.ts`](../src/presentation/components/cards/card-3d/card-frost-motion.ts).

The 3D card freezes under ice when the server says it is frozen (`POST /cards/:id/freeze`,
`/unfreeze`; the card DTO carries `status`). The animation never runs ahead of the server:

- **Freeze pressed:** the edges ice over to 32 % in 900 ms (easeOutCubic), mist rolls off the
  edges and ice motes drift in; it creeps on to 42 % if the answer is slow. **Confirmed:** the rest
  freezes in 1.5 s (easeOutQuad), fine stress cracks settle in, glints pop, success haptic; the
  tile says "Frozen". **Failed:** the ice retreats in 650 ms, error toast.
- **Unfreeze pressed:** cracks run out from where the ice breaks (380 ms, rigid haptic).
  **Confirmed:** they reach the edges (260 ms) with shards thrown off, then the ice melts middle
  first over 1.7 s (easeInOutSine), the crystals blurring, droplets running off and vapour rising.
  **Failed:** the cracks close again.
- **Reduce Motion:** each step is a 200 ms cross-fade; no particles, no crackle ticks.

The ice is a shader over a shell of the card's own mesh
([`card-frost-material.ts`](../src/presentation/components/cards/card-3d/card-frost-material.ts)),
driven by the data atlas `assets/models/card/card-frost.png`; the card's own materials shift to
icy blue with it, so the printed details stay readable. The design draws the same tracks with 2D
stand-ins (the frost image behind a shrinking clear window, the cracks inside a growing circle)
and plots them, with the two requests, under the card.

Assets: AssetSeeker found no frost texture that is free for commercial use and carries the data
the shader needs (Poly Haven: snow and winter HDRIs only; Openverse: non-seamless Flickr photos
under BY / BY-SA / BY-ND), and its generation brief became
[`scripts/frost-textures.py`](scripts/frost-textures.py): a deterministic generator for the atlas,
the particle sprites and the design overlays (`frost/source/`); `--preview` writes the separate
channels and the freeze front at four moments to `frost/lookdev/`.

QA: [`qa/maestro/card-freeze.yaml`](qa/maestro/card-freeze.yaml) freezes and unfreezes the signed-in
card with screenshots through both. To test the rollback, start the mock API with
`MOCK_FREEZE_FAIL=1` (every freeze / unfreeze answers 503).

## README banner

[`scripts/readme-banner.py`](scripts/readme-banner.py) builds `assets/demo/banner.png` from three
iOS Simulator frames in `assets/demo/banner-frames/` (Home, the hand's firm grip, the Cards tab):
`python3 motion/scripts/readme-banner.py`. When a screen changes, replace its frame with a
1206 × 2622 one and rerun. It needs Pillow and macOS, for Helvetica Neue.

## Conventions

- Commit `project.mgm.json`, `exports/`, `reports/` and the small renders. `.mgm/` (revision
  history) and `renders/previews/` are ignored.
- Colours in `theme.json` must match `src/shared/config/theme.ts`; update both together.
- A design that changes timing must regenerate the timing spec and update the constants module
  that quotes it, in the same change.
