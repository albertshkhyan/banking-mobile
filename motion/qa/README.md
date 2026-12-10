# Bottom tab bar: QA evidence

For the cold-start intro, see [intro.md](intro.md).

Run on 2026-12-10 against `src/core/navigation/banking-tab-bar.tsx` with the mock API and Metro
from `npm run dev`. Flows live in `maestro/`; `run-tab-bar-qa.sh` reruns them with screen recording
and prints the duration of every transition it finds in the recording.

## Sink and rise (current motion)

On 2026-12-10 the tab bar moved to the sink-and-rise motion (see
[motion/README.md](../README.md#bottom-navigation-shipped)). Checked again on both platforms:

| Check | iOS simulator | Android emulator |
| --- | --- | --- |
| Circle sinks out of sight under the pill, cutout travels alone, circle rises at the new tab | pass | pass |
| Circle stays under the pill (Android `elevation` would have lifted it) | pass | pass |
| Interrupted: Settings → Accounts, then Cards about 0.1 s later | not run (Maestro too slow) | pass: the sink carries on, the circle rises at Cards |
| Reduce Motion | not re-run | not verified (the code path assigns the end values directly) |

## Brush-drawn selection

Checked on 2026-12-11 on both platforms, after slowing the drawing to 550 ms and starting it 60 ms
after the circle settles. Recorded at 60 fps (`simctl io recordVideo`, `adb shell screenrecord`)
and read frame by frame; the Accounts tab was also watched at normal playback speed. Android times
are from Cards → Accounts, counted from the start of the recording; iOS times are from Home →
Accounts, counted from the first frame of the evidence sheet (just before the circle appears).

| Check | iOS simulator | Android emulator |
| --- | --- | --- |
| The drawing starts about 60 ms after the circle settles | pass: circle at rest about 270 ms, first stroke 333 ms | pass: circle at rest about 2015 ms into the recording, first stroke 2050–2065 ms |
| Wallet: outline in one gesture (about 400 ms), a lift, then the clasp | pass: outline whole at about 717 ms, clasp 767–850 ms | pass: outline whole about 370 ms into the drawing, clasp after the lift |
| Midway: a partly drawn wallet, a round tip and empty outline ahead | pass | pass |
| Finished glyph hidden until the end; fill floods in over the last 90 ms | pass: fill whole at 967 ms (634 ms after the first stroke) | pass: fill whole at 2665 ms |
| A press mid-drawing (Home, then Cards while the roof draws) | not caught (Maestro taps ≥ 1.4 s apart) | pass: the house shows whole at once and sinks, Cards rises, settles and draws from the start |
| A press during the 60 ms wait (Settings risen, then Accounts) | not caught (as above) | pass: the gear shows whole and sinks, the wallet draws after its circle settles |
| Only the destination draws; bar icons static | pass | pass |
| Cutout stretch on long jumps | unchanged since the 230 ms pass | unchanged: leading shoulder 14 px longer during travel, symmetric again by the rise |
| The finished icon matches the font icon it replaces | unchanged (0.02 / 0.16 px) | unchanged (0.03 / 0.02 px) |
| Reduce Motion | not run | not run (the code path sets the finished value directly) |
| Dark mode | not run | not run |

| File | Shows |
| --- | --- |
| `evidence/ios-brush-reveal-60fps.png` | Home → Accounts: the circle rises and settles, then the wallet draws, lifts, adds the clasp and fills |
| `evidence/android-brush-reveal-60fps.png` | Cards → Accounts on Android from the first stroke, zoomed on the circle |
| `evidence/android-accounts-brush-realtime.gif` | Cards → Accounts at normal speed, 30 fps |
| `evidence/android-brush-interrupted-60fps.png` | Home cut off mid-drawing by Cards: whole at once, sinks, Cards draws after it settles |
| `evidence/android-brush-jump-60fps.png` | Home → Settings: the stretched cutout travels, only the gear draws (from the earlier 230 ms pass) |
| `brush/stroke-order.png`, `brush/reveal-frames.png`, `brush/wallet-frames.png` | The generator's preview: brush shapes and speed, the drawing frame by frame |

The sections below are from the first pass, when the bubble travelled on an arc through the notch;
their recordings show that earlier motion.

## What was tested

| Check | iOS simulator | Android emulator | Web (Chrome) |
| --- | --- | --- | --- |
| All 12 ordered tab pairs | pass | pass | not run |
| Rapid presses, interrupted animation | pass (Maestro cadence ≈ 1 s) | pass | pass, 150 ms cadence |
| Navigation state after the last press | pass (`selected` asserted) | pass | pass (`/settings`) |
| Light / dark theme | both | both | dark |
| Reduced motion | pass: single-frame snaps | not verified | not verified |
| Notch and bubble stay in sync | visual | visual | measured: max drift 0.005 px over 94 frames |
| Screen widths | 402 pt (iPhone 17 Pro) | 412 dp (1080×2400) | 1485 px viewport |

Devices: iPhone 17 Pro simulator, iOS 26.5, Expo Go. Android `purgatory_qa_api36` emulator,
API 36, Expo Go 54.0.8. Chrome with react-native-web.

## Evidence

| File | Shows |
| --- | --- |
| `evidence/ios-light.png`, `evidence/ios-dark.png` | Rest state, both themes |
| `evidence/ios-home-to-accounts-24fps.png` | Adjacent transition, 18 frames at 24 fps |
| `evidence/ios-home-to-cards-24fps.png` | Non-adjacent transition: the bubble dips through the notch and stretches |
| `evidence/ios-tab-bar.gif` | 5 s of the recording (Home → Accounts → Home → Cards) |
| `evidence/android-light.png`, `evidence/android-dark.png` | Rest state, both themes |
| `evidence/ios-tab-bar-sink-30fps.png` | Sink and rise: Cards → Settings |
| `evidence/android-tab-bar-sink-30fps.png` | Sink and rise: Cards → Home |
| `evidence/android-tab-bar-sink-interrupted-30fps.png` | Sink and rise, interrupted: Settings → Accounts, then Cards |
| `evidence/android-home-to-cards-24fps.png`, `evidence/android-cards-to-home-24fps.png` | Non-adjacent transitions both ways |
| `evidence/android-tab-bar.gif` | 5 s of the recording |

## Measurements

Transition durations were measured from the recordings by sampling the tab-bar strip at 12 fps and
flagging frames whose luma changed (`signalstats` YDIF > 0.5). The spec's travel is 450 ms; the
spring settles visibly within that and finishes its last few percent below the detection threshold.

| Platform | Transitions detected | Duration of each |
| --- | --- | --- |
| iOS, motion on | 23 (19 presses, 4 split by a still frame) | 0.25–0.42 s |
| iOS, reduce motion on | 19 | 0.08 s (one frame) each |
| Android | 20 | 0.33–0.42 s |

Web sync test (JavaScript in the page, requestAnimationFrame sampling while four presses landed
150 ms apart and a fifth 2.2 s later):

| Metric | Value |
| --- | --- |
| Frames sampled | 94 in 3.22 s (Chrome tab ran at 29 fps) |
| Max distance between notch centre and bubble centre | 0.005 px |
| Position during the four interrupting presses | continuous, no jump; overshoot to 57.8 px then settle at 68 px (Home) |
| Final state | notch at 1420 px (Settings), URL `/settings` |

## Performance findings

- Every animated value (notch path, bubble transform, icon and label opacity) is computed in
  worklets on the UI thread from one shared `progress` value. The JS thread only runs on a press:
  it emits the navigation event and starts the spring.
- Android emulator, `dumpsys gfxinfo` over 10 transitions in Expo Go (debug bundle, software GPU):
  360 frames, 6.1 % janky, p50 16 ms, p90 27 ms, p95 32 ms, p99 53 ms. The emulator is not a
  performance reference; the numbers are recorded for comparison with a physical device.
- Web ran at 29 fps because of the Chrome tab, not the component; the native platforms rendered
  at their displays' rates.
- **Not measured: physical devices.** No iPhone or Android phone was connected. The next run on a
  device should use `run-tab-bar-qa.sh` plus Xcode Instruments (Core Animation FPS) or
  `dumpsys gfxinfo` on a release build.

## Known gaps and notes

- Reduce motion was verified on iOS only (the simulator's accessibility default was set, Expo Go
  relaunched, then restored). Android relies on the same Reanimated `ReduceMotion.System` path.
- Landscape and tablets were not exercised. Slot positions derive from the measured bar width, so
  the geometry adapts, but it has not been looked at.
- Maestro on the Android emulator cannot press faster than about once per second, so the true
  interruption test is the web measurement above; on device, tap quickly by hand.
- Unrelated to the tab bar: the Android emulator cannot reach the mock API on `localhost`, so the
  Home screen shows a network error there, and `EXPO_PUBLIC_MOCK_AUTH=logged_in` did not skip the
  welcome screen in Expo Go. The flows enter the tabs through "View Components".
