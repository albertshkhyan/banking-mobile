# Hand-pull entrance: QA evidence

Design and pipeline: [../README.md#hand-pull-entrance-home](../README.md#hand-pull-entrance-home).

## Devices

| Platform | Device | Opening |
| --- | --- | --- |
| iOS | iPhone 17 Pro simulator (Dynamic Island), Expo Go 54 | island centre line, 29.5 dp from the top |
| Android | `purgatory_qa_api36` emulator (1080 × 2400, density 2.625), Expo Go 54 | top of the app's content (bottom of the status bar) |

Both were run at normal speed from a cold start, signed in to the mock API with the demo account.
Recordings: `xcrun simctl io booted recordVideo` and `adb shell screenrecord`, resampled with
ffmpeg to a fixed frame rate before cutting frames.

## Evidence

- [`evidence/ios-hand-pull-30fps.png`](evidence/ios-hand-pull-30fps.png): the whole v2 entrance on
  iOS, one frame every 33 ms (the simulator's recording now includes the island).
- [`evidence/android-hand-pull-20fps.png`](evidence/android-hand-pull-20fps.png): the whole v2
  entrance on Android, one frame every 50 ms.
- [`evidence/android-hand-pull-leave-10fps.png`](evidence/android-hand-pull-leave-10fps.png): top
  row, Accounts tapped during the entrance; bottom row, back to Home. Recorded with v1's hand; the
  entrance component has not changed since.
- [`../hand-pull/lookdev/`](../hand-pull/lookdev/): the v2 comparison sheets (v1 vs v2, the three
  looks, views, topology and rig, the eleven poses in Home, close-ups).

## v2 hand (re-run)

The hand is now a sculpted, realistic hand (`motion/hand-pull/source/hand.glb`, made with Meshy AI),
rigged by the script, in a navy sleeve and white cuff. The entrance component did not change; only
the atlases and `hand-pull-data.ts` were regenerated.

| Check | iOS | Android |
| --- | --- | --- |
| Hand comes out of the opening, clipped at its edge | yes, from under the island, sleeve cut at the centre line | yes, from the status bar's bottom edge |
| Fingers close pinky first, then the fist grips | yes | yes |
| Folds gather at the fist, then stretch towards the opening | yes | yes |
| Release opens index first, then the hand withdraws | yes | yes |
| Content holds, then moves on the pull beat | holds until about 500 ms of the clock, then rises | yes |
| Frame rate | 30 fps in both cold launches after `pack` had finished | 20 fps sheet, every frame advances |

Checked in Blender, on the skinned mesh (self-intersecting faces, counted with a BVH overlap test):
on the open hand there is one pair; on the fist and through the pull about 170 to 195 pairs remain,
all in the fold of skin under the middle finger's knuckle on the palm side, inside the fist. An
earlier tighter fist pushed fingertips through the palm and the thumb into the index finger; both
showed as dark specks and were fixed (looser fist, thumb clearance, corrective smooth).

The previous run's note still applies: if Metro serves the atlases while `pack` is rewriting them
("Empty file" in its log), the next launch can hold a frame at the first folds cell. Content
offsets were not measured frame by frame.

## What was checked (v1 hand)

| Check | iOS | Android |
| --- | --- | --- |
| Hand comes out of the opening, clipped at its edge | yes, from under the island | yes, from the status bar's bottom edge |
| Grip frames: folds start at the fingertips | yes (from about 400 ms, radial creases around the fist) | yes |
| Content holds through reach and grip | 110 dp until about 500 ms | 110 dp until about 500 ms |
| Content starts moving on the pull beat | from 517 ms | from about 533 ms |
| Release: folds stretched towards the opening, then relaxed | yes; flat by about 1200 ms | yes |
| Content at rest | −5.7 dp at about 950 ms, 0 by about 1183 ms | −5.7 dp at about 933 ms, 0 by about 1133 ms |
| Tab bar | stays put | stays put |
| Back to Home later in the session | ready from the first frame (Accounts → Home, at most 44 px differ from the resting screen) | ready from the first frame |
| Leaving during the entrance | not run | Accounts tapped 756 ms in: finished in 17 ms, atlases released, Accounts showed with no layers left, Home at rest on return |
| Atlas seams | none after the shadow feathering | none after the 4 dp gutters |

The content offsets were measured from the header's position frame by frame. They follow the
offset curve in `hand-pull-data.ts` within a frame of recording latency.

## Found and fixed during QA

- **Replay after leaving during the intro hand-over.** A tap during the intro's uncover left Home
  waiting, so the entrance played on the next visit. Leaving now finishes the entrance once Home's
  content has been ready while focused. Re-run: Accounts was tapped while the recording still showed
  Home's loading spinner, and the return showed Home at rest. A logged run showed why: Android
  draws the spinner for up to about 0.7 s after the data has arrived on the JS side, so Home already
  counts as shown.
- **Light line under the hand on Android.** Bilinear filtering pulled in the neighbouring atlas
  cell. Fixed with transparent gutters between cells.
- **Shadow window seams on iOS.** Fixed by feathering the shadow cells' edges.
- **The hand window jumped as the fingers curled.** It is now anchored to the wrist's track.

## Not tested

- Reduce Motion and dark mode. Both need simulator or emulator system settings that were left
  unchanged. In code, Reduce Motion renders Home at rest. The folds are shading only, so in dark
  mode they darken or lighten whatever the header shows.
- Notched iPhones without an island (opening = `insets.top`, as on Android) and physical devices.
- The atlas-timeout fallback, which eases the content up with no hand. It needs the atlases to
  fail or stall.
