# Visual QA report: Element motions

- Target: `main`
- Generated: 2026-12-10T18:04:33.702Z
- Score: **91/100**
- Errors: 0 · Warnings: 0 · Recommendations: 4

![contact sheet](qa-main-r59.png)

## Timeline validation

No issues.


## Assets

No issues.


## Framing / clipping

- `outside-safe-area` from 0.00s: Text layer "label-reveal-16-dp-rise-420-ms-60-ms-sta" enters the 5% title-safe margin

## Motion analysis

Time to first motion: 0.32s

| Layer | Moves | Peak speed (diag/s) | Abrupt starts | Constant-speed moves | Overshoot |
| --- | --- | --- | --- | --- | --- |
| toggle-thumb | 2 | 0.75 | 1 | 0 | no |
| reveal-2 | 1 | 0.11 | 1 | 0 | no |
| reveal-3 | 1 | 0.11 | 1 | 0 | no |
| reveal-1 | 1 | 0.11 | 1 | 0 | no |
| amount-native-in-app-counts-up | 1 | 0.03 | 1 | 0 | no |
| checkmark | 1 | 0.01 | 1 | 0 | no |
| label-reveal-16-dp-rise-420-ms-60-ms-sta | 0 | 0.00 | 0 | 0 | no |
| label-press-0-97-in-90-ms-spring-back-30 | 0 | 0.00 | 0 | 0 | no |
| button | 0 | 0.00 | 0 | 0 | no |
| label-toggle-300-ms-spring-4-dp-stretch | 0 | 0.00 | 0 | 0 | no |
| toggle-track | 0 | 0.00 | 0 | 0 | no |
| label-value-dots-out-150-ms-rise-6-dp-70 | 0 | 0.00 | 0 | 0 | no |
| balance-card | 0 | 0.00 | 0 | 0 | no |
| mask-dot-1 | 0 | 0.00 | 0 | 0 | no |
| mask-dot-2 | 0 | 0.00 | 0 | 0 | no |
| mask-dot-3 | 0 | 0.00 | 0 | 0 | no |
| mask-dot-4 | 0 | 0.00 | 0 | 0 | no |
| mask-dot-5 | 0 | 0.00 | 0 | 0 | no |
| mask-dot-6 | 0 | 0.00 | 0 | 0 | no |
| label-copied-check-pops-250-ms-holds-1-2 | 0 | 0.00 | 0 | 0 | no |
| copy-back | 0 | 0.00 | 0 | 0 | no |
| copy-front | 0 | 0.00 | 0 | 0 | no |
| copy-icon | 0 | 0.00 | 0 | 0 | no |

Idle spans (>1s without motion): 3.30–5.10s

## Motion design recommendations

- **major** [ui-accessibility] `amount-native-in-app-counts-up`: Text contrast against the background is 1.05:1 (WCAG AA needs 4.5:1) → Lighten/darken the text fill or add a backing shape.
  - Suggested call: `update_layer {"compositionId":"main","layerId":"amount-native-in-app-counts-up","patch":{"fill":"#ffffff"}}`
- **minor** [cinematic-composition] `label-reveal-16-dp-rise-420-ms-60-ms-sta`: Text layer "label-reveal-16-dp-rise-420-ms-60-ms-sta" enters the 5% title-safe margin → Move or scale the text inside the title-safe area.
- **suggestion** [squash-stretch] `toggle-thumb`: Fast movement (0.75 diagonals/s) with no squash/stretch → Stretch along the motion axis at peak speed (e.g. scale [0.9, 1.12]) and squash on landing.
- **suggestion** [natural-timing]: Nothing moves between 3.30s and 5.10s → Add subtle secondary motion (slow drift, camera push-in) or tighten the timeline.

## Render verification (ffprobe)

```json
{
  "ok": true,
  "problems": [],
  "probe": {
    "file": "renders/elements.mp4",
    "container": "mov,mp4,m4a,3gp,3g2,mj2",
    "codec": "h264",
    "width": 390,
    "height": 844,
    "fps": 60,
    "frames": 306,
    "duration": 5.1,
    "pixelFormat": "yuv420p",
    "hasAlpha": false,
    "audioCodec": null,
    "sizeBytes": 85231
  },
  "decodedFrames": 306,
  "expected": {
    "width": 390,
    "height": 844,
    "fps": 60,
    "frames": 306
  }
}
```
