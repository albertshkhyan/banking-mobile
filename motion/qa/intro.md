# Cold-start intro: QA evidence

Run on 2026-12-10 against `src/presentation/components/intro/` with Metro and the mock API from
`npm run dev`, on a cold start of Expo Go each time. Frame sheets read left to right at the rate
in their name.

## What was tested

| Check | iOS simulator (iPhone 17 Pro, iOS 26.5) | Android emulator (API 36) | Web (Chrome) |
| --- | --- | --- | --- |
| Full sequence: tile, ripple, base, columns, roof, pulse, words | ✅ | ✅ | static mark by design ✅ |
| Hand-off to the first screen, no double logo | ✅ | ✅ | ✅ |
| Reduced motion (fade only, no draw, no rise) | ✅ | not run | n/a |
| Dark appearance | ✅ (intro identical, brand gradient) | not run | not run |
| Tap to skip (`maestro/intro-skip.yaml`) | ✅ | not run | not run |
| Console errors | none seen | none seen | none |

## Evidence

| File | Shows |
| --- | --- |
| `evidence/ios-intro.gif` | iOS cold start, intro to welcome screen |
| `evidence/ios-intro-10fps.png` | iOS intro frame by frame |
| `evidence/ios-intro-exit-10fps.png` | the two-step exit: lockup fades, one empty gradient frame, welcome fades in |
| `evidence/ios-intro-reduced-10fps.png` | iOS with Reduce Motion: plain fade, exit at about 0.9 s |
| `evidence/ios-intro-dark-2fps.png` | iOS dark appearance, whole cold start |
| `evidence/android-intro.gif`, `android-intro-10fps.png` | Android cold start |

## Measurements

- Intro length on iOS, from the first gradient frame to the start of the exit: about 2.2 s, as
  specified. The exit then takes 0.4 s.
- With Reduce Motion: the lockup is complete after 0.3 s and the exit starts at about 0.9 s.
- Tap to skip: Maestro needs about 1.1 s to find the overlay and then waits for the screen to
  settle, so its tap lands late. In the recording the exit started 1.9 s into the mark instead of
  2.2 s. The flow proves the overlay goes away and the first screen works after a tap; an early
  skip is best checked by hand.

## Known gaps

- Not run on a physical device. Lottie playback cost on low-end Android is unmeasured.
- Reduced motion, dark mode and tap to skip were not repeated on Android; they use the same code
  paths as iOS.
- Only the logged-out path (welcome screen) was seen. With a stored session the overlay waits for
  the tabs the same way, but that path was not exercised in Expo Go.
