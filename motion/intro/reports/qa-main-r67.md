# Visual QA report: Banking intro

- Target: `main`
- Generated: 2026-12-10T17:37:29.986Z
- Score: **94/100**
- Errors: 0 · Warnings: 0 · Recommendations: 3

![contact sheet](qa-main-r67.png)

## Timeline validation

No issues.


## Assets

No issues.


## Framing / clipping

No clipping detected.


## Motion analysis

Time to first motion: 0.30s

| Layer | Moves | Peak speed (diag/s) | Abrupt starts | Constant-speed moves | Overshoot |
| --- | --- | --- | --- | --- | --- |
| bank-icon | 3 | 0.82 | 3 | 0 | no |
| title-native-in-app | 1 | 0.09 | 1 | 0 | no |
| tagline-native-in-app | 1 | 0.09 | 1 | 0 | no |
| base | 3 | 0.02 | 2 | 0 | no |
| roof | 2 | 0.01 | 1 | 0 | no |
| column-4 | 2 | 0.01 | 2 | 0 | no |
| column-1 | 2 | 0.01 | 2 | 0 | no |
| column-2 | 2 | 0.01 | 2 | 0 | no |
| column-3 | 2 | 0.01 | 2 | 0 | no |
| ripple | 0 | 0.00 | 0 | 0 | no |
| brand-gradient | 0 | 0.00 | 0 | 0 | no |
| tile | 0 | 0.00 | 0 | 0 | no |

## Motion design recommendations

- **minor** [timing] `bank-icon`: A 33px move at 0.43s lasts only 33 ms and will read as a jump → Stretch the move to at least 150–250 ms.
- **minor** [timing] `bank-icon`: A 27px move at 0.73s lasts only 33 ms and will read as a jump → Stretch the move to at least 150–250 ms.
- **minor** [staggering]: 5 layers start moving at 1.15s simultaneously (column-1, column-2, column-3, column-4, roof) → Offset their start times by 40–80 ms in order of importance (staging / visual hierarchy).

## Render verification (ffprobe)

```json
{
  "ok": true,
  "problems": [],
  "probe": {
    "file": "renders/intro.mp4",
    "container": "mov,mp4,m4a,3gp,3g2,mj2",
    "codec": "h264",
    "width": 540,
    "height": 960,
    "fps": 60,
    "frames": 144,
    "duration": 2.4,
    "pixelFormat": "yuv420p",
    "hasAlpha": false,
    "audioCodec": null,
    "sizeBytes": 74455
  },
  "decodedFrames": 144,
  "expected": {
    "width": 540,
    "height": 960,
    "fps": 60,
    "frames": 144
  }
}
```
