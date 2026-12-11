# All cards stack: QA evidence

Run on 2026-12-11 against `src/presentation/components/cards/card-stack-3d/` with Metro and the
mock API (`npm run dev`) serving the app, signed in with the demo account. How it works:
[motion/README.md, "All cards stack"](../README.md#all-cards-stack-shipped).

## Devices

| Platform | Device | Renderer |
| --- | --- | --- |
| iOS | iPhone 17 Pro simulator, Expo Go 54 | software (unlit, flat colours) |
| Android | `purgatory_qa_api36` emulator (1080 × 2400), Expo Go 54 | hardware GL, studio environment |
| Web | Chrome (Metro web build) | WebGL2, studio environment |

Flow: [`maestro/all-cards.yaml`](maestro/all-cards.yaml) (signs in when the welcome screen
shows, opens the Cards tab, taps "All cards", waits for the deal, taps the gold card and checks
that the Cards tab shows the card ending in 8431). It passed on both the simulator and the
emulator; the web stack was checked by hand.

## Evidence

- [`evidence/ios-all-cards-stack.png`](evidence/ios-all-cards-stack.png): iOS, mid-deal. The
  cards closest to the featured one have landed; the farther ones are still on their way. The
  software renderer draws the eight-card scene at a few frames a second, so the deal takes
  seconds here (on a device it takes about a second).
- [`evidence/ios-all-cards-stack-dealt.png`](evidence/ios-all-cards-stack-dealt.png): iOS, the
  stack at rest: all eight finishes in order, each receding card showing its bottom strip.
- [`evidence/ios-all-cards-selected.png`](evidence/ios-all-cards-selected.png): iOS, the Cards
  tab after tapping the rose gold card in the stack: the 3D card in that finish with dark ink.
- [`evidence/android-all-cards-stack.png`](evidence/android-all-cards-stack.png): Android,
  hardware GL: the finishes lit by the studio, the metallic chip overlay on the classic card, no
  bleed between the overlapping cards.
- [`evidence/android-all-cards-selected.png`](evidence/android-all-cards-selected.png): Android,
  the Cards tab after tapping the gold card: gold body, tinted chip and labels, dark ink.
- [`evidence/ios-all-cards-reduce-motion.png`](evidence/ios-all-cards-reduce-motion.png): iOS with
  Reduce Motion on: the Cards tab, the stack right after opening, and the stack 20 s later. See
  the note below.

## What was checked

| Check | iOS simulator | Android emulator | Web |
| --- | --- | --- | --- |
| "All cards" link on the Cards tab opens the stack | ✅ | ✅ | ✅ |
| Eight cards in one canvas, finishes in order, featured card in front | ✅ | ✅ | ✅ |
| Overlays (chip, labels) on the right card, no z-fighting while dealing | ✅ flat | ✅ | ✅ |
| Deal: cards fan out from the featured card, nearest first | ✅ (slow renderer) | ✅ | ✅ |
| Tap a receding card: springs to the front, Cards tab shows it | ✅ gold, rose gold, navy | ✅ gold | ✅ |
| URL carries the selection (`?cardId=`) | n/a | n/a | ✅ |
| Hit targets: only the visible strip of each card is tappable | ✅ | ✅ | ✅ |
| Reduce Motion: stack at rest, tap returns at once | ✅ (see note) | not run | not run |
| Opening the screen four times in a row | ✅ no crash | ✅ | n/a |
| Typecheck, lint | clean | | |

## Notes

- **Hit targets.** The first run tapped the gold card's target and selected rose gold: every
  target covered its whole card, and the nearer card's target won where they overlapped. Maestro
  taps the centre of a target, which for a receding card was under its neighbour. Each target is
  now clipped to the strip of the card that shows (`visibleRectFor` in `card-stack-layout.ts`).
- **Reduce Motion on the simulator.** With the setting on, the stack and the single card on the
  Cards tab both stay blank for several seconds after loading, then appear. The springs never run,
  so after the card frames nothing else presents, and on the software renderer the trailing
  frames (`PresentLastFrame`) are not always enough to reveal the last one; the single card has
  the same behaviour. A device presents them at once. The stack now asks for a frame as each card's
  model appears, so the frames are at least drawn.
- **One crash, not reproduced.** On the first iOS run Expo Go crashed in expo-gl's
  `texSubImage2D` (a null pixel pointer on the GL thread) when the stack opened. Six later opens,
  including four in a row, did not reproduce it; the overlay PNGs decode with expo-gl's own
  stb_image and the loader downloads every asset before upload. Worth watching on devices.
