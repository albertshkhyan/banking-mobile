# Visual QA report: Balance ticker

- Target: `main`
- Generated: 2026-12-10T19:57:58.825Z
- Score: **68/100**
- Errors: 0 · Warnings: 0 · Recommendations: 46

![contact sheet](qa-main-r60.png)

## Timeline validation

No issues.


## Assets

No issues.


## Framing / clipping

No clipping detected.


## Motion analysis

Time to first motion: 0.40s

| Layer | Moves | Peak speed (diag/s) | Abrupt starts | Constant-speed moves | Overshoot |
| --- | --- | --- | --- | --- | --- |
| strip-9-digit-1 | 2 | 0.87 | 2 | 0 | no |
| strip-9-digit-2 | 2 | 0.87 | 2 | 0 | no |
| strip-9 | 2 | 0.87 | 2 | 0 | no |
| column-9 | 2 | 0.87 | 2 | 0 | no |
| strip-9-digit-0 | 2 | 0.87 | 2 | 0 | no |
| strip-8-digit-5 | 2 | 0.84 | 2 | 0 | no |
| strip-8-digit-6 | 2 | 0.84 | 2 | 0 | no |
| strip-8-digit-7 | 2 | 0.84 | 2 | 0 | no |
| strip-8 | 2 | 0.84 | 2 | 0 | no |
| column-8 | 2 | 0.84 | 2 | 0 | no |
| strip-2-digit-2 | 2 | 0.43 | 2 | 0 | no |
| strip-2-digit-3 | 2 | 0.43 | 2 | 0 | no |
| strip-2 | 2 | 0.43 | 2 | 0 | no |
| column-2 | 2 | 0.43 | 2 | 0 | no |
| strip-6-digit-0 | 2 | 0.43 | 0 | 0 | no |
| strip-6-digit-1 | 2 | 0.43 | 0 | 0 | no |
| strip-6 | 2 | 0.43 | 0 | 0 | no |
| column-6 | 2 | 0.43 | 0 | 0 | no |
| strip-4-digit-5 | 2 | 0.43 | 0 | 0 | no |
| strip-4-digit-6 | 2 | 0.43 | 0 | 0 | no |
| strip-4 | 2 | 0.43 | 0 | 0 | no |
| column-4 | 2 | 0.43 | 0 | 0 | no |
| strip-5-digit-0 | 2 | 0.42 | 2 | 0 | no |
| strip-5-digit-1 | 2 | 0.42 | 2 | 0 | no |
| strip-5 | 2 | 0.42 | 2 | 0 | no |
| column-5 | 2 | 0.42 | 2 | 0 | no |
| label | 0 | 0.00 | 0 | 0 | no |
| balance-card | 0 | 0.00 | 0 | 0 | no |
| total-balance | 0 | 0.00 | 0 | 0 | no |
| char-0 | 0 | 0.00 | 0 | 0 | no |
| char-1-6 | 0 | 0.00 | 0 | 0 | no |
| char-3 | 0 | 0.00 | 0 | 0 | no |
| char-7 | 0 | 0.00 | 0 | 0 | no |

## Motion design recommendations

- **minor** [staggering]: 5 layers start moving at 0.40s simultaneously (strip-9-digit-0, strip-9-digit-1, strip-9-digit-2, strip-9, column-9) → Offset their start times by 40–80 ms in order of importance (staging / visual hierarchy).
- **minor** [staggering]: 5 layers start moving at 0.43s simultaneously (strip-8-digit-5, strip-8-digit-6, strip-8-digit-7, strip-8, column-8) → Offset their start times by 40–80 ms in order of importance (staging / visual hierarchy).
- **minor** [staggering]: 4 layers start moving at 0.47s simultaneously (strip-6-digit-0, strip-6-digit-1, strip-6, column-6) → Offset their start times by 40–80 ms in order of importance (staging / visual hierarchy).
- **minor** [staggering]: 4 layers start moving at 0.52s simultaneously (strip-5-digit-0, strip-5-digit-1, strip-5, column-5) → Offset their start times by 40–80 ms in order of importance (staging / visual hierarchy).
- **minor** [staggering]: 4 layers start moving at 0.55s simultaneously (strip-4-digit-5, strip-4-digit-6, strip-4, column-4) → Offset their start times by 40–80 ms in order of importance (staging / visual hierarchy).
- **minor** [staggering]: 4 layers start moving at 0.60s simultaneously (strip-2-digit-2, strip-2-digit-3, strip-2, column-2) → Offset their start times by 40–80 ms in order of importance (staging / visual hierarchy).
- **suggestion** [follow-through] `strip-9-digit-1`: The 176px move ending at 0.97s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-9-digit-1`: Fast movement (0.87 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-9-digit-1`: The 176px move ending at 2.47s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-9-digit-1`: Fast movement (0.87 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-9-digit-2`: The 176px move ending at 0.97s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-9-digit-2`: Fast movement (0.87 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-9-digit-2`: The 176px move ending at 2.47s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-9-digit-2`: Fast movement (0.87 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-9`: The 176px move ending at 0.97s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
  - Suggested call: `set_easing {"compositionId":"main","layerId":"strip-9","property":"transform.position","time":0,"easing":{"type":"spring","stiffness":180,"damping":14,"mass":1,"velocity":0}}`
- **suggestion** [squash-stretch] `strip-9`: Fast movement (0.87 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-9`: The 176px move ending at 2.47s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
  - Suggested call: `set_easing {"compositionId":"main","layerId":"strip-9","property":"transform.position","time":1,"easing":{"type":"spring","stiffness":180,"damping":14,"mass":1,"velocity":0}}`
- **suggestion** [squash-stretch] `strip-9`: Fast movement (0.87 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `column-9`: The 176px move ending at 0.97s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `column-9`: Fast movement (0.87 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `column-9`: The 176px move ending at 2.47s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `column-9`: Fast movement (0.87 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-9-digit-0`: The 176px move ending at 0.97s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-9-digit-0`: Fast movement (0.87 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-9-digit-0`: The 176px move ending at 2.47s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-9-digit-0`: Fast movement (0.87 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-8-digit-5`: The 176px move ending at 1.02s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-8-digit-5`: Fast movement (0.84 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-8-digit-5`: The 176px move ending at 2.52s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-8-digit-5`: Fast movement (0.84 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-8-digit-6`: The 176px move ending at 1.02s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-8-digit-6`: Fast movement (0.84 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-8-digit-6`: The 176px move ending at 2.52s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-8-digit-6`: Fast movement (0.84 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-8-digit-7`: The 176px move ending at 1.02s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-8-digit-7`: Fast movement (0.84 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-8-digit-7`: The 176px move ending at 2.52s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `strip-8-digit-7`: Fast movement (0.84 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-8`: The 176px move ending at 1.02s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
  - Suggested call: `set_easing {"compositionId":"main","layerId":"strip-8","property":"transform.position","time":0,"easing":{"type":"spring","stiffness":180,"damping":14,"mass":1,"velocity":0}}`
- **suggestion** [squash-stretch] `strip-8`: Fast movement (0.84 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `strip-8`: The 176px move ending at 2.52s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
  - Suggested call: `set_easing {"compositionId":"main","layerId":"strip-8","property":"transform.position","time":1.04,"easing":{"type":"spring","stiffness":180,"damping":14,"mass":1,"velocity":0}}`
- **suggestion** [squash-stretch] `strip-8`: Fast movement (0.84 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `column-8`: The 176px move ending at 1.02s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `column-8`: Fast movement (0.84 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [follow-through] `column-8`: The 176px move ending at 2.52s stops dead without follow-through → Add a small overshoot-and-settle with easeOutBack or a spring easing for a livelier landing.
- **suggestion** [squash-stretch] `column-8`: Fast movement (0.84 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.

## Render verification (ffprobe)

```json
{
  "ok": true,
  "problems": [],
  "probe": {
    "file": "renders/balance-ticker.mp4",
    "container": "mov,mp4,m4a,3gp,3g2,mj2",
    "codec": "h264",
    "width": 390,
    "height": 300,
    "fps": 60,
    "frames": 192,
    "duration": 3.2,
    "pixelFormat": "yuv420p",
    "hasAlpha": false,
    "audioCodec": null,
    "sizeBytes": 62470
  },
  "decodedFrames": 192,
  "expected": {
    "width": 390,
    "height": 300,
    "fps": 60,
    "frames": 192
  }
}
```
