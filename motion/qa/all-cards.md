# All cards carousel: QA evidence

Run on 2026-12-11 against `src/presentation/components/cards/card-carousel-3d/` with Metro and
the mock API (`npm run dev`) serving the app, signed in with the demo account. How it works:
[motion/README.md, "All cards carousel"](../README.md#all-cards-carousel-shipped) and
["Cards load from cache"](../README.md#cards-load-from-cache-shipped).

## Devices

| Platform | Device | Renderer |
| --- | --- | --- |
| iOS | iPhone 17 Pro simulator, Expo Go 54 | software (unlit, flat colours) |
| Android | `purgatory_qa_api36` emulator (1080 × 2400), Expo Go 54 | hardware GL, studio environment |
| Web | Chrome (Metro web build) | WebGL2, studio environment |

Flow: [`maestro/all-cards.yaml`](maestro/all-cards.yaml) (signs in when the welcome screen
shows, opens the Cards tab, taps "All cards", waits for the label "Blue card · ending in 4242",
swipes up one card and waits for "Black card · ending in 4444", taps the card above the front
twice (rose gold, then gold), presses "Set as active card" and checks that the Cards tab shows
the card ending in 8431). It passed on the simulator, on the emulator, and on the simulator with
Reduce Motion on; the web wheel was checked by hand.

## Evidence

- [`evidence/ios-all-cards-wheel.png`](evidence/ios-all-cards-wheel.png): iOS, the wheel at
  rest after opening: the blue card in front at full size, the forest card above and the black
  card below tilted away with the drum, the label and button under the wheel.
- [`evidence/ios-all-cards-gold-front.png`](evidence/ios-all-cards-gold-front.png): iOS, after
  the swipe and two taps: the gold card in front, "4 of 8".
- [`evidence/ios-all-cards-selected.png`](evidence/ios-all-cards-selected.png): iOS, the Cards
  tab after the button: the 3D card in the gold finish with dark ink.
- [`evidence/android-all-cards-wheel.png`](evidence/android-all-cards-wheel.png),
  [`evidence/android-all-cards-gold-front.png`](evidence/android-all-cards-gold-front.png),
  [`evidence/android-all-cards-selected.png`](evidence/android-all-cards-selected.png): the
  same three moments on Android with hardware GL: the finishes lit by the studio, the chip and
  labels on the right card, no z-fighting on the tilted neighbours.
- [`evidence/ios-all-cards-reduce-motion.png`](evidence/ios-all-cards-reduce-motion.png): iOS
  with Reduce Motion on, the gold card in front after the same swipe and taps.
- [`evidence/web-all-cards-wheel.png`](evidence/web-all-cards-wheel.png): Chrome, dark theme,
  opened with `?cardId=c4`: the gold card in front.

## What was checked

| Check | iOS simulator | Android emulator | Web |
| --- | --- | --- | --- |
| "All cards" opens the wheel with the active card in front | ✅ | ✅ | ✅ (`?cardId=`) |
| Neighbours tilted and receding, back cards hidden, no hairline from edge-on cards | ✅ | ✅ | ✅ |
| Swipe up one card: label and counter follow | ✅ | ✅ | ✅ (mouse drag) |
| Fling: at most three cards, settles on one | not run | not run | ✅ (1 → 4, 4 → 1) |
| Tap a neighbour: turns to it | ✅ rose gold, gold | ✅ | ✅ |
| Button: Cards tab shows the chosen card, URL carries it on web | ✅ | ✅ | ✅ `/cards?cardId=c8` |
| Reduce Motion: no nudge, drag tracks, release and tap land at once, label updates | ✅ | not run | not run |
| Opening the screen four times in a row | ✅ (three cold launches too) | ✅ no crash | n/a |
| Persisted cache holds no card number or CVV | | | ✅ (see below) |
| Warm-up timings logged | | ✅ 50–110 ms per card, then 0 | ✅ 2–8 ms per card |
| Typecheck, lint | clean | | |

## Cache check (web)

`localStorage['banking-query-cache']` after signing in and visiting the Cards tab: one query,
key `["cards"]`, buster `cards-v1`; every card's `fullNumber` and `cvv` are empty strings and
the only long digit runs are the `dataUpdatedAt` timestamps (no 15- or 16-digit numbers).

## Notes

- **Edge-on cards.** The first runs showed a dark hairline above or below the neighbours on
  both platforms: the card two steps from the front sits at exactly 90°, and its thickness
  still paints a line. Cards now hide a degree before edge-on (`isVisible`, cos θ > 0.02).
- **Reduce Motion and the label.** With the setting on, the first run's swipe left the label
  on the blue card: the front-card notification fired only from the render loop, and the
  simulator presents GL frames seconds late with Reduce Motion on (a known simulator quirk, see
  the single card). The motion now notifies the screen as it settles, so the label and button
  never wait for a frame. The run passed after that.
- **Warm-up chunking.** The first warm-up built a whole card's text per tick, which on the
  emulator in development took 0.5–1.2 s of JS time each; it now builds one text per tick.
- **One Expo Go crash, not reproduced.** During one cold launch on the simulator Expo Go
  crashed 5 s in, inside expo-image's async loader (`ImageLoader.load`, a dangling object in
  SDWebImage's completion), which the Home screen's hand-pull entrance uses for its atlases.
  Three further cold launches and the Reduce Motion run did not reproduce it. Unrelated to the
  carousel code; worth watching on devices, like the earlier `texSubImage2D` crash.
- **Not run.** A cold launch against a slowed mock server (to watch the cached cards draw before
  the network answers) was not run: the mock server in use belongs to the developer's `npm run
  dev` session and has no delay knob yet.
