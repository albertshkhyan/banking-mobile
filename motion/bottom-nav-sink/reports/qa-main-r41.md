# Visual QA report: Bottom nav: sink and rise

- Target: `main`
- Generated: 2026-12-10T19:26:06.513Z
- Score: **98/100**
- Errors: 0 · Warnings: 0 · Recommendations: 1

![contact sheet](qa-main-r41.png)

## Timeline validation

No issues.


## Assets

No issues.


## Framing / clipping

No clipping detected.


## Motion analysis

Time to first motion: 0.12s

| Layer | Moves | Peak speed (diag/s) | Abrupt starts | Constant-speed moves | Overshoot |
| --- | --- | --- | --- | --- | --- |
| circle | 8 | 0.53 | 4 | 0 | yes |
| active-circle | 8 | 0.53 | 4 | 0 | yes |
| active-swap | 2 | 0.53 | 1 | 0 | yes |
| active-list | 2 | 0.51 | 1 | 0 | yes |
| active-grid | 2 | 0.51 | 1 | 0 | yes |
| active-profile | 2 | 0.48 | 1 | 0 | yes |
| phone-body | 0 | 0.00 | 0 | 0 | no |
| screen | 0 | 0.00 | 0 | 0 | no |
| island | 0 | 0.00 | 0 | 0 | no |
| title | 0 | 0.00 | 0 | 0 | no |
| hero-card | 0 | 0.00 | 0 | 0 | no |
| row-1 | 0 | 0.00 | 0 | 0 | no |
| row-2 | 0 | 0.00 | 0 | 0 | no |
| row-3 | 0 | 0.00 | 0 | 0 | no |
| row-4 | 0 | 0.00 | 0 | 0 | no |
| nav-bar | 0 | 0.00 | 0 | 0 | no |
| icon-grid | 0 | 0.00 | 0 | 0 | no |
| icon-list | 0 | 0.00 | 0 | 0 | no |
| icon-wallet | 0 | 0.00 | 0 | 0 | no |
| icon-profile | 0 | 0.00 | 0 | 0 | no |
| phone | 0 | 0.00 | 0 | 0 | no |
| icon-swap | 0 | 0.00 | 0 | 0 | no |

## Motion design recommendations

- **minor** [staggering]: 3 layers start moving at 0.12s simultaneously (circle, active-swap, active-circle) → Offset their start times by 40–80 ms in order of importance (staging / visual hierarchy).

## Render verification (ffprobe)

```json
{
  "ok": true,
  "problems": [],
  "probe": {
    "file": "renders/bottom-nav-sink.mp4",
    "container": "mov,mp4,m4a,3gp,3g2,mj2",
    "codec": "h264",
    "width": 540,
    "height": 960,
    "fps": 60,
    "frames": 252,
    "duration": 4.2,
    "pixelFormat": "yuv420p",
    "hasAlpha": false,
    "audioCodec": null,
    "sizeBytes": 76603
  },
  "decodedFrames": 252,
  "expected": {
    "width": 540,
    "height": 960,
    "fps": 60,
    "frames": 252
  }
}
```
