# Element motions: QA evidence

Run on 2026-12-10 against `src/shared/motion/` and the screens that use it, with Metro and the
mock API from `npm run dev`. Flows: `maestro/elements.yaml` (logs in with throwaway values the mock
accepts, then home and cards) and `maestro/elements-cards.yaml` (cards only, for the Android
emulator, which cannot reach the mock API).

## What was tested

| Check | iOS simulator (iPhone 17 Pro) | Android emulator (API 36) | Web (Chrome) |
| --- | --- | --- | --- |
| Welcome entrance waits for the intro, then staggers in | ✅ | seen, not frame-checked | ✅ |
| Home entrance after the intro (stored session, logged-in cold start) | ✅ | not run (no mock API) | not run |
| Balance reveal: dots out, amount rises and counts up (first pass) | ✅ | not run (no mock API) | not run |
| Balance reveal: dots out, amount rises, digits roll up from 0 | ✅ | ✅ | not run |
| Balance ticker on pull to refresh: roll + green tint up, roll + red tint down | ✅ | ✅ | not run |
| Cards entrance below the 3D card | ✅ | ✅ | ✅ |
| Toggle: stretch, colour blend, lock and label pop | ✅ | ✅ | ✅ |
| Copy confirmation: check pops, holds, returns | ✅ | ✅ | not run (would overwrite the clipboard) |
| Reduce Motion: fades only, balance appears at its final value | ✅ | not run | n/a |
| Console errors | none seen | none seen | none |

## Evidence

| File | Shows |
| --- | --- |
| `evidence/ios-elements.gif` | logged-in cold start: intro, home, balance reveal, cards, toggle, copy |
| `evidence/ios-welcome-entrance-10fps.png` | welcome content rising in as the intro's gradient fades |
| `evidence/ios-home-entrance-10fps.png` | intro hand-off to home, header, card and rows in order |
| `evidence/ios-balance-reveal-10fps.png` | dots shrink, amount counts up to $62,500.50 in about 0.9 s |
| `evidence/ios-balance-reveal-reduced-10fps.png` | the same with Reduce Motion: final value fades in |
| `evidence/ios-toggle-60fps.png` | thumb stretch at mid-travel and the track colour blend |
| `evidence/ios-toggle-status-20fps.png` | the closed lock popping in with "Inactive" |
| `evidence/ios-copy-confirm-8fps.png` | press, check pop, hold, return |
| `evidence/android-cards-elements-2fps.png` | Android: cards entrance, toggle both ways, copy |
| `evidence/android-balance-ticker-10fps.png` | Android: reveal rolling up from 0; refresh up (green) and down (red) |
| `evidence/ios-balance-ticker-30fps.png` | iOS: reveal rolling up from 0; refresh down (red) and up (green) |

## Notes

- The toggle's visible travel is short (about 70 ms of the 300 ms spring at 60 fps); the rest is
  the settle. That matches the spring, but it reads quicker than the design's easeOutBack. If it
  feels abrupt on a device, lower the damping ratio rather than lengthening the duration.
- The flow declines iOS's "Save Password?" sheet for the throwaway QA login.
- Not run on a physical device. The first pass could not load Home on Android; the ticker pass
  ran the mock API on the host, forwarded with `adb reverse tcp:3099 tcp:3099`, and signed in with a
  throwaway login. The balance changes came from a scratch copy of the mock server whose summary
  alternates by $1,111.22; the repo's mock was not changed.
- The emulator records at about 10 fps, so the Android sheet samples the roll coarsely.
- The ticker's Reduce Motion path (digits change in place) was not run on a device.
