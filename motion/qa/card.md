# 3D card studio: QA evidence

Run on 2026-12-10 against `src/presentation/components/cards/card-3d/` (studio environment, chip
metalness, device tilt) with Metro serving the app. How it works:
[motion/README.md, "3D card studio"](../README.md#3d-card-studio-shipped).

## What was tested

| Check | iOS simulator (iPhone 17 Pro) | Android emulator (API 36) | Web (Chrome) |
| --- | --- | --- | --- |
| Renderer | software (unlit) | hardware GL | hardware WebGL2 |
| Studio environment loads | not used (software renderer) | ✅ chip changes with tilt | ✅ |
| Face keeps its designed colours | ✅ unchanged path | ✅ | ✅ even sheen of about 0.02 linear, see below |
| Chip mirrors the studio | n/a | ✅ | ✅ 1.2× brighter, gold instead of brown |
| Reflections move as the card turns | n/a | ✅ | ✅ (mid-flip frame) |
| Gyroscope tilt: direction | not mounted (software renderer) | ✅ injected rates | not mounted (web) |
| Gyroscope tilt: re-centres when still | n/a | ✅ within 4 s | n/a |
| Tap to flip and back (gestures otherwise unchanged) | not re-run | ✅ | ✅ |
| Console / log errors | none seen | none new (see below) | none |

## How

- **Web.** Captured the card at rest with the studio, then again with the environment forced off
  in a temporary local edit (reverted), and compared the mean colour of the same regions. A tap
  flips the card; a frame caught mid-flip shows the key softbox's reflection sweeping the edge.
- **Android.** The emulator's virtual gyroscope was driven from its console:
  `adb emu sensor set gyroscope 0:0.6:0` (turn about the vertical axis), then `0.6:0:0` (tip),
  then `0:0:0`, with a screenshot after each. The card turns against the phone's rotation and
  is back flat 4 s after the rate returns to zero.
- **iOS.** The Simulator renders GL on the CPU, so the card stays on its unlit path: no
  environment, no tilt. The screenshot confirms the face and chip look exactly as before.

## Measurements (web, at rest, sRGB)

| Region | Old lighting | Studio | Ratio (R, G, B) |
| --- | --- | --- | --- |
| Face, top | 52, 81, 139 | 67, 90, 145 | 1.30, 1.11, 1.05 |
| Face, middle | 51, 91, 138 | 65, 99, 144 | 1.28, 1.09, 1.05 |
| Face, lower right | 48, 96, 138 | 60, 103, 144 | 1.24, 1.08, 1.04 |
| Chip | 192, 157, 81 | 234, 189, 95 | 1.22, 1.21, 1.17 |

The face's ratios fall from red to blue because the face gains about the same small amount of
light in each channel (about 0.02 linear, the key softbox's sheen). Its diffuse level is
unchanged. A brightness miscalibration would scale all three channels alike.

## Evidence

| File | Shows |
| --- | --- |
| `evidence/web-card-env-on.png` | web, at rest, with the studio |
| `evidence/web-card-env-off-baseline.png` | web, at rest, old lighting (temporary edit, reverted) |
| `evidence/web-card-flip-edge.png` | web, mid-flip: the softbox reflection sweeps the face |
| `evidence/web-card-flip-back.png` | web, the back as the flip settles; rim light on the top edge |
| `evidence/android-card-gyro-tilt.png` | Android: at rest; turned (gyro y); tipped (gyro x); re-centred |
| `evidence/ios-card-software-unlit.png` | iOS Simulator: unlit software path, unchanged |
| `../card/renders/card-hero.png` | Blender: the card in the same studio (transparent background) |
| `../card/renders/card-turntable.gif` | Blender: 360° turntable, 3 s |

## Known gaps

- **No physical device.** Lighting and tilt on real iOS and Android hardware are untested. The
  iOS Simulator cannot show lighting, and the Android emulator's gyroscope was driven by hand.
  On a device, check that the tilt feels calm when the phone is held still: sensor noise below
  the deadband renders nothing.
- **Android EGL log.** `EXGL: EGL error = 0x3009` (EGL_BAD_MATCH) is logged once as the card's
  GL view starts. It appears just the same with the environment off, so it predates this change.
- **Web tilt.** Off on web: Reanimated's sensors there need HTTPS and a device with motion sensors.
