# Visual QA report: Card freeze

- Target: `main`
- Generated: 2026-12-11T23:59:28.804Z
- Score: **84/100**
- Errors: 0 · Warnings: 0 · Recommendations: 9

![contact sheet](qa-main-r72.png)

## Timeline validation

No issues.


## Assets

No issues.


## Framing / clipping

No clipping detected.


## Motion analysis

Time to first motion: 0.00s

| Layer | Moves | Peak speed (diag/s) | Abrupt starts | Constant-speed moves | Overshoot |
| --- | --- | --- | --- | --- | --- |
| value-cracks | 4 | 12.39 | 4 | 0 | no |
| value-melt | 2 | 12.39 | 1 | 0 | no |
| value-frost | 2 | 0.22 | 2 | 0 | no |
| playhead | 1 | 0.06 | 1 | 1 | no |
| glint-3 | 0 | 0.00 | 0 | 0 | no |
| glint-1 | 0 | 0.00 | 0 | 0 | no |
| card-body | 0 | 0.00 | 0 | 0 | no |
| chip | 0 | 0.00 | 0 | 0 | no |
| number | 0 | 0.00 | 0 | 0 | no |
| holder | 0 | 0.00 | 0 | 0 | no |
| frost | 0 | 0.00 | 0 | 0 | no |
| cracks-2 | 0 | 0.00 | 0 | 0 | no |
| card | 0 | 0.00 | 0 | 0 | no |
| status-active-0 | 0 | 0.00 | 0 | 0 | no |
| track-label-frost | 0 | 0.00 | 0 | 0 | no |
| track-frost | 0 | 0.00 | 0 | 0 | no |
| track-label-cracks | 0 | 0.00 | 0 | 0 | no |
| track-cracks | 0 | 0.00 | 0 | 0 | no |
| track-label-melt | 0 | 0.00 | 0 | 0 | no |
| track-melt | 0 | 0.00 | 0 | 0 | no |
| track-label-server | 0 | 0.00 | 0 | 0 | no |
| request-freeze | 0 | 0.00 | 0 | 0 | no |
| request-unfreeze | 0 | 0.00 | 0 | 0 | no |
| status-freezing-1 | 0 | 0.00 | 0 | 0 | no |
| chill-colour-shift | 0 | 0.00 | 0 | 0 | no |
| status-frozen-2 | 0 | 0.00 | 0 | 0 | no |
| glint-2 | 0 | 0.00 | 0 | 0 | no |
| glint-4 | 0 | 0.00 | 0 | 0 | no |
| glint-5 | 0 | 0.00 | 0 | 0 | no |
| status-unfreezing-3 | 0 | 0.00 | 0 | 0 | no |
| status-active-4 | 0 | 0.00 | 0 | 0 | no |

## Motion design recommendations

- **major** [slow-in-slow-out] `playhead`: Movement at 0.00–7.28s has constant speed with abrupt start and stop (mechanical, linear feel) → Ease the move: easeOutCubic for entrances, easeInCubic for exits, easeInOutCubic for on-screen moves.
  - Suggested call: `set_easing {"compositionId":"main","layerId":"playhead","property":"transform.position","time":0,"easing":"easeInOutCubic"}`
- **minor** [timing] `value-cracks`: A 296px move at 6.77s lasts only 17 ms and will read as a jump → Stretch the move to at least 150–250 ms.
- **minor** [timing] `value-melt`: A 296px move at 6.77s lasts only 17 ms and will read as a jump → Stretch the move to at least 150–250 ms.
- **minor** [natural-timing] `status-active-0`: "Active" is readable for 0.38s but 1 words need ~1.0s → Hold the text longer or shorten the copy.
- **minor** [reduced-motion]: Large movement or camera zoom without a reduced-motion alternative → duplicate_scene, replace slides/zooms with short cross-fades, and set reducedMotionCompositionId on the original composition.
- **suggestion** [squash-stretch] `value-cracks`: Fast movement (12.39 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `value-melt`: The 295px move ending at 6.75s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
  - Suggested call: `set_easing {"compositionId":"main","layerId":"value-melt","property":"transform.position","time":0,"easing":{"type":"spring","stiffness":180,"damping":14,"mass":1,"velocity":0}}`
- **suggestion** [follow-through] `value-frost`: The 201px move ending at 2.78s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
  - Suggested call: `set_easing {"compositionId":"main","layerId":"value-frost","property":"transform.position","time":0.4,"easing":{"type":"spring","stiffness":180,"damping":14,"mass":1,"velocity":0}}`
- **suggestion** [anticipation] `playhead`: Large move (591px) at 0.00s starts without anticipation → Precede it with a 5–15% counter-move or use easeInOutBack.

## Render verification (ffprobe)

```json
{
  "ok": true,
  "problems": [],
  "probe": {
    "file": "renders/card-freeze.mp4",
    "container": "mov,mp4,m4a,3gp,3g2,mj2",
    "codec": "h264",
    "width": 390,
    "height": 600,
    "fps": 60,
    "frames": 438,
    "duration": 7.3,
    "pixelFormat": "yuv420p",
    "hasAlpha": false,
    "audioCodec": null,
    "sizeBytes": 300022
  },
  "decodedFrames": 438,
  "expected": {
    "width": 390,
    "height": 600,
    "fps": 60,
    "frames": 438
  }
}
```
