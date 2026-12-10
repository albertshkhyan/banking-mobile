# Visual QA report: Banking bottom nav notch

- Target: `main`
- Generated: 2026-12-10T16:37:29.937Z
- Score: **91/100**
- Errors: 0 · Warnings: 0 · Recommendations: 13

![contact sheet](qa-main-r10.png)

## Timeline validation

No issues.


## Assets

No issues.


## Framing / clipping

No clipping detected.


## Motion analysis

Time to first motion: 0.90s

| Layer | Moves | Peak speed (diag/s) | Abrupt starts | Constant-speed moves | Overshoot |
| --- | --- | --- | --- | --- | --- |
| active-home | 2 | 2.86 | 1 | 0 | yes |
| bubble | 4 | 2.86 | 0 | 0 | yes |
| active-bubble | 4 | 2.86 | 0 | 0 | yes |
| active-user | 2 | 1.93 | 1 | 0 | yes |
| active-heart | 2 | 1.93 | 1 | 0 | yes |
| active-search | 2 | 1.02 | 1 | 0 | yes |
| content-card-1 | 0 | 0.00 | 0 | 0 | no |
| content-card-2 | 0 | 0.00 | 0 | 0 | no |
| content-card-3 | 0 | 0.00 | 0 | 0 | no |
| nav-bar | 0 | 0.00 | 0 | 0 | no |
| icon-search | 0 | 0.00 | 0 | 0 | no |
| icon-heart | 0 | 0.00 | 0 | 0 | no |
| icon-user | 0 | 0.00 | 0 | 0 | no |
| icon-home | 0 | 0.00 | 0 | 0 | no |

## Motion design recommendations

- **minor** [staggering]: 3 layers start moving at 0.90s simultaneously (bubble, active-home, active-bubble) → Offset their start times by 40–80 ms in order of importance (staging / visual hierarchy).
- **minor** [reduced-motion]: Large movement or camera zoom without a reduced-motion alternative → duplicate_scene, replace slides/zooms with short cross-fades, and set reducedMotionCompositionId on the original composition.
- **suggestion** [squash-stretch] `active-home`: Fast movement (2.86 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [squash-stretch] `active-home`: Fast movement (2.86 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [squash-stretch] `bubble`: Fast movement (2.86 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [squash-stretch] `bubble`: Fast movement (2.86 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [squash-stretch] `bubble`: Fast movement (2.86 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [squash-stretch] `bubble`: Fast movement (2.86 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [squash-stretch] `active-user`: Fast movement (1.93 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [squash-stretch] `active-user`: Fast movement (1.93 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [squash-stretch] `active-heart`: Fast movement (1.93 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [squash-stretch] `active-search`: Fast movement (1.02 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [squash-stretch] `active-search`: Fast movement (1.02 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.

## Render verification (ffprobe)

```json
{
  "ok": true,
  "problems": [],
  "probe": {
    "file": "renders/bottom-nav-notch.mp4",
    "container": "mov,mp4,m4a,3gp,3g2,mj2",
    "codec": "h264",
    "width": 540,
    "height": 960,
    "fps": 60,
    "frames": 276,
    "duration": 4.6,
    "pixelFormat": "yuv420p",
    "hasAlpha": false,
    "audioCodec": null,
    "sizeBytes": 65409
  },
  "decodedFrames": 276,
  "expected": {
    "width": 540,
    "height": 960,
    "fps": 60,
    "frames": 276
  }
}
```
