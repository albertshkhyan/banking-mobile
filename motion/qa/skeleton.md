# Skeleton loading and Accounts: QA evidence

Design and pipeline: [../README.md#skeleton-loading-shipped](../README.md#skeleton-loading-shipped).

## Devices

| Platform | Device |
| --- | --- |
| iOS | iPhone 17 Pro simulator, Expo Go 54 |
| Android | `purgatory_qa_api36` emulator (1080 × 2400), Expo Go 54 |

Both were signed in to the mock API with the demo account. The mock answers in a few
milliseconds, so for these runs a local proxy held each GET response for 2.5 s. With the mock's
2 s access tokens, Home made two round trips (401, refresh, retry), so its skeleton showed for
about 5 s. Recordings: `xcrun simctl io booted recordVideo` and `adb shell screenrecord`,
resampled with ffmpeg to a fixed frame rate before cutting frames. Accounts states were captured
with Maestro.

## Evidence

- [`evidence/ios-home-skeleton-handoff-6fps.png`](evidence/ios-home-skeleton-handoff-6fps.png):
  Home on iOS, the last sweeps of the skeleton, the hand-off and the start of the hand-pull.
- [`evidence/android-home-skeleton-handoff-4fps.png`](evidence/android-home-skeleton-handoff-4fps.png):
  the same on Android. The last frame is mid-fade.
- [`evidence/android-accounts-skeleton-handoff-5fps.png`](evidence/android-accounts-skeleton-handoff-5fps.png):
  Accounts on Android, opened with no cached data: the skeleton sweeps, then fades out over the
  content.
- [`evidence/ios-accounts-states.png`](evidence/ios-accounts-states.png): Accounts on iOS:
  skeleton, loaded (masked), balances shown, Savings selected, Savings with no transactions.
- [`evidence/ios-accounts-error-retry.png`](evidence/ios-accounts-error-retry.png): Accounts
  on iOS with its requests failing (the proxy answered them with a 500): the error state, the
  skeleton again after "Try again", then the content once they succeed.

## What was checked

| Check | iOS | Android |
| --- | --- | --- |
| Home shows the skeleton, not a spinner, while loading | yes | yes |
| Band sweeps across header, balance card and rows as one leaning band | yes | yes |
| Home hand-off: blocks and content in the same place | yes, after matching the masked balance card (it was 46 dp taller) | yes |
| First visit: skeleton waits 110 dp low with the content, then the hand-pull plays | yes | yes |
| Accounts skeleton → content in place | yes, after the same masked-card fix | yes |
| Total masked by default; eye shows total and account balances | yes | yes |
| Share bar and legend (Main 20 %, Savings 80 %) | yes | yes |
| Tapping a card selects it and its chip; "All" clears it | yes | not run (the Maestro tap matched the legend text) |
| Empty filter shows "No transactions on Savings yet" | yes | not run |
| Pull to refresh | not run | not run |
| Error state; "Try again" shows the skeleton, then the content | yes | not run |
| Reduce Motion (blocks breathe, no band) | not run | not run |
| Dark mode | not run | not run |
