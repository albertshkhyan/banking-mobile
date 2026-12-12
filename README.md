<div align="center">

<img src="assets/demo/banner.png" width="100%" alt="Banking Mobile: a React Native banking app with a real 3D card and a dashboard pulled into place by hand. Three iPhone screens: Home, Home with a hand gripping the dashboard, and the Cards screen with the 3D card" />

# Banking Mobile

**Pick up your card. Watch your dashboard get pulled into place.**

A React Native banking app where the payment card is a real 3D object you can flip and turn, and
the dashboard arrives with a hand that reaches out from under the Dynamic Island. Built with Expo
on Clean Architecture, with a mock API so it runs with no backend.

![Expo SDK 54](https://img.shields.io/badge/Expo-SDK%2054-000020?logo=expo&logoColor=white)
![React Native 0.81](https://img.shields.io/badge/React%20Native-0.81-61DAFB?logo=react&logoColor=black)
![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-r187-000000?logo=threedotjs&logoColor=white)
![Reanimated 4](https://img.shields.io/badge/Reanimated-4-6E56CF)
![Blender](https://img.shields.io/badge/motion-Blender%205-E87D0D?logo=blender&logoColor=white)
![Platforms](https://img.shields.io/badge/platforms-iOS%20%C2%B7%20Android%20%C2%B7%20Web-555555)

**[▶ Try the live demo in your browser](https://albertshkhyan.github.io/banking-mobile/)**: the real app, running on a 3D iPhone, with sample data.

**[Demos](#demos)** &nbsp;·&nbsp; **[Why it stands out](#why-it-stands-out)** &nbsp;·&nbsp; **[Try it in a minute](#try-it-in-a-minute)** &nbsp;·&nbsp; **[Features](#highlights)** &nbsp;·&nbsp; **[Docs](#documentation)**

</div>

---

## Demos

<table>
  <tr>
    <th width="33%">🎬 The 41-second tour</th>
    <th width="67%">What it shows</th>
  </tr>
  <tr>
    <td align="center"><a href="assets/demo/app-tour.mp4"><img src="assets/demo/app-tour-poster.png" width="240" alt="Poster for the tour video: the hand grips the Home dashboard under the caption 'grabs your dashboard,', with a play button over the balance card" /></a></td>
    <td valign="top">
      A narrated tour of what makes the app different: the hand reaching out and pulling Home
      into place (again in slow motion), the balance counting up, the 3D card flipping and
      turning, every card on one wheel, and the tab bar. With music, word-by-word captions,
      in 9:16.
      <br /><br />
      <a href="assets/demo/app-tour.mp4"><b>▶ Watch the tour (MP4, 6.6 MB)</b></a>
      <br /><br />
      <sub>Recorded from the app on an Android emulator and an iPhone simulator. Voice by the
      Kokoro neural TTS model; music and sound effects are synthesized for this video.</sub>
    </td>
  </tr>
</table>

<table>
  <tr>
    <th width="33%">✨ Launch</th>
    <th width="33%">✋ First look at Home</th>
    <th width="33%">🧭 Tab bar</th>
  </tr>
  <tr>
    <td align="center"><img src="assets/demo/launch-intro-demo.gif" width="240" alt="Cold-start intro: a tile ripples in, the bank icon is drawn base, columns and roof, then the SecureBank wordmark and tagline rise in" /></td>
    <td align="center"><img src="assets/demo/home-hand-pull-demo.gif" width="240" alt="A hand reaches out from the top of the screen, grips the dashboard so it folds around the fingers, pulls it up into place and lets go" /></td>
    <td align="center"><img src="assets/demo/tab-bar-demo.gif" width="240" alt="Switching between Accounts, Cards, Settings and Home with the sink-and-rise tab bar" /></td>
  </tr>
  <tr>
    <td>The SecureBank mark draws itself in (tile, base, columns, roof), then the wordmark rises and hands over to the first screen.</td>
    <td>A hand reaches out from the top of the screen (from under the Dynamic Island on iPhone), grips the dashboard like fabric and pulls it into place, with soft folds and a contact shadow.</td>
    <td>The selected circle sinks into the bar, rises under the new tab, and its icon is drawn in with a tapered brush stroke.</td>
  </tr>
</table>

<table>
  <tr>
    <th width="33%">💳 3D card</th>
    <th width="67%">🔍 The tab bar up close</th>
  </tr>
  <tr>
    <td align="center"><img src="assets/demo/cards-3d-demo.gif" width="240" alt="The 3D card flips to its back, reveals the security code, flips back to the full card number, hides it again and turns as it is dragged" /></td>
    <td align="center"><img src="assets/demo/tab-bar-closeup-demo.gif" width="520" alt="Close-up of the tab bar: the circle sinks, the bar closes behind it, the circle rises under the next tab and its icon is brushed in" /></td>
  </tr>
  <tr>
    <td>Tap to flip, drag to turn, tap the eye to reveal the number.</td>
    <td>Sink, rise, brush: every tab switch, at normal speed.</td>
  </tr>
</table>

<table>
  <tr>
    <th width="33%">🎡 All cards</th>
    <th width="67%">What you are seeing</th>
  </tr>
  <tr>
    <td align="center"><img src="assets/demo/all-cards-wheel-demo.gif" width="240" alt="Eight 3D cards on a vertical wheel: a slow drag turns it one card, a fling spins it three and snaps, and a tap on the card above brings it to the front, with the label naming the card in front each time" /></td>
    <td valign="top">
      Every card as a 3D model on one wheel. Drag and it follows your finger; fling and it spins
      with momentum and snaps to a card, with a haptic tick at each one. The label names the card
      in front, a tap on a neighbour turns to it, and <b>Set as active card</b> takes you back to
      the Cards tab with it. The cards come from a cache, so the wheel is there the moment the
      screen opens.
    </td>
  </tr>
</table>

<table>
  <tr>
    <th width="33%">🧊 Freeze card</th>
    <th width="67%">What you are seeing</th>
  </tr>
  <tr>
    <td align="center"><img src="assets/demo/card-freeze-demo.gif" width="240" alt="Freeze card is tapped: frost forms at the card's edges, then spreads over the whole card with fine cracks and the tile reads Frozen. Unfreeze card is tapped: the ice cracks, melts from the middle out and the card is back to Active" /></td>
    <td valign="top">
      <b>Freeze card</b> ices the card over while the request is on its way: frost grows in from
      the edges and waits there. When the server confirms, the ice spreads across the whole
      card, settles with fine cracks and catches the light, and the tile reads <b>Frozen</b>.
      <b>Unfreeze card</b> cracks the ice, breaks it into shards and melts it from the middle
      out, and the card is back to Active. The number and name stay readable under the ice,
      and if the request fails the ice goes back to where it was.
    </td>
  </tr>
</table>

<sub>The GIF demos are recorded at normal speed on an Android emulator with host GPU (Pixel-class, API 36), from the app as it is in this repo. The cards are lit and reflect the studio environment, as they are on any phone with a GPU.</sub>

---

## Why it stands out

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>💳 A card you can hold</h3>
      A real 3D model rendered with three.js, reflecting a studio baked in Blender. Flip it, fling
      it, tilt your phone and watch the light slide across the chip. Freeze it, and it ices over.
    </td>
    <td width="50%" valign="top">
      <h3>✋ Motion with weight</h3>
      A rigged hand and a cloth simulation, rendered in Blender and played over the real UI on one
      Reanimated clock. The dashboard moves exactly when the hand pulls.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🔐 Private by default</h3>
      Balances and card numbers stay masked until you tap the eye. Biometric sign-in, tokens in
      secure storage, VoiceOver labels and Reduce Motion respected throughout.
    </td>
    <td width="50%" valign="top">
      <h3>🧱 Built to grow</h3>
      Clean Architecture (domain → data → presentation), dependency injection, typed routes,
      TanStack Query, and a mock API that starts with the app.
    </td>
  </tr>
</table>

---

## Try it in a minute

```bash
npm install
npm run dev        # mock API + Expo; press i (iOS), a (Android) or w (web)
```

Or skip the install: the [live demo](https://albertshkhyan.github.io/banking-mobile/) runs the web
build on a 3D iPhone in your browser.

On the login screen, tap **Use demo account**. Home greets you with the hand-pull entrance, and
the **Cards** tab has the 3D card (tap **Freeze card** to ice it over). More options are under [Get started](#get-started).

---

## Contents

- [Demos](#demos) · [Why it stands out](#why-it-stands-out) · [Try it in a minute](#try-it-in-a-minute)
- [Highlights](#highlights) · [Tech stack](#tech-stack) · [Get started](#get-started) · [Scripts](#scripts) · [Environment](#environment)
- [Project structure](#project-structure) · [Auth flow](#auth-flow) · [Documentation](#documentation) · [Credits](#credits) · [Learn more](#learn-more)

---

## Highlights

### A 3D card, not a picture of one

- **A real 3D model.** The card is a GLB model rendered with three.js through React Three Fiber
  and expo-gl. It reflects a studio baked in Blender, so the chip catches the light as it turns.
- **Moves with the phone.** Tilting the phone turns the card a few degrees, sliding the
  reflections across it (off when Reduce Motion is on).
- **The card's own details.** The number, name, expiry and security code were painted out of the
  model's texture. The app draws them as 3D text, with an embossed number like a physical card.
- **Private by default.** The number and security code stay masked until you tap the eye.
- **Tap to flip, drag to turn.** A fling carries its momentum, and on release the card springs to
  the nearest face. The spring physics run in fixed time steps, so the motion is the same at any
  frame rate.
- **Feels native.** A light haptic tap with every flip; vertical drags still scroll the screen.
- **Accessible.** VoiceOver reads the last four digits, or the full number once revealed, and a
  double-tap flips the card. With Reduce Motion on, the card turns instantly and without haptics.
- **Idle when still.** The card renders only while it moves, so the GPU rests with it.
- **Smooth in the iOS Simulator too.** The Simulator draws GL on the CPU. The card detects that
  and switches to unlit materials without multisampling, with one frame in flight. That makes it
  about 55 fps there, instead of about one frame per second.
- **Never a blank space.** If WebGL or the model fails to load, a 2D flip card takes its place.

### Freeze the card under ice

- **Follows the server.** Freezing isn't optimistic. While the request is on its way, frost forms
  at the edges and holds. Once the server confirms, the ice covers the whole card and the status
  reads **Frozen**. If the request fails, the ice retreats and a toast says why. Unfreezing works
  the same way in reverse: the cracks spread, then close up again if it fails.
- **Real ice, not a fade.** A shader on a shell over the card grows crystals from the edges
  along a generated arrival map, lights them with glints, and lays fine cracks over them. Cold
  mist, ice motes and glints drift past. On unfreeze, the ice breaks into shards and melts from
  the middle out, with droplets and vapour. The card's own colours turn icy blue underneath.
- **Details stay readable.** The number, name and expiry show through the ice.
- **Felt as well as seen.** Small haptic ticks as the ice forms, a success tap when it's frozen,
  a firm tap when it cracks.
- **Everywhere the card is.** A frozen card opens frozen without replaying the animation, and it
  sits under ice on the All cards wheel too. With Reduce Motion on, each step is a short
  cross-fade with no particles.

### Every card on a wheel

- **A picker, in 3D.** "All cards" puts all eight cards on a vertical drum in one canvas: the
  card in front faces you full size, the ones above and below tilt away with the wheel.
- **Swipe, fling, snap.** The drum follows your finger one for one, carries a fling up to three
  cards and settles on one with the same spring as the single card. A tap on a neighbour turns
  to it; **Set as active card** makes it the card on the Cards tab.
- **Instant.** The cards are cached on the device (never the number or security code) and the 3D
  text is built before the screen opens, so the wheel appears at once, even offline.
- **Accessible.** Each card is a button with its finish and last four digits, the label is a live
  region, and with Reduce Motion on the wheel lands on a card at once instead of springing.

### Motion with a physical feel

- **A hand pulls the dashboard in.** On the first visit to Home in a session, a hand reaches out
  from under the Dynamic Island (or the top of the screen on other phones). It grips the
  dashboard's surface, which folds around its fingers, then pulls the balance card and
  transactions up into place and lets go.
- **Made in Blender.** The hand is rigged, the surface is a cloth simulation, and the hand, its
  soft contact shadow and the folds are rendered as separate passes. They are drawn over the real
  UI, so the app's own colours and text show through the folds.
- **One clock.** A single Reanimated timeline drives the sprite frames and the real content's
  offset, so the content moves exactly when the hand pulls. The whole entrance is 1.25 s and
  about 1 MB of WebP.
- **Polite.** It plays once per session and stops cleanly if you switch tabs mid-pull. It is
  skipped with Reduce Motion, and it is invisible to touches and screen readers.
- **And the rest of the app:**
  - a drawn SecureBank intro on cold start;
  - a tab bar whose selection sinks and rises, with the icon drawn in by a tapered brush;
  - a balance that rolls like an odometer when it changes;
  - gentle entrances and press feedback throughout.

### Everyday banking

- **Sign in** with email and password, or with biometrics (Face ID, Touch ID). Tokens are kept in
  the device's secure storage.
- **Create an account** from the welcome screen. On launch, an auth gate opens either the welcome
  screen or the app.
- **Home:** your balance with a one-tap hide, a notification badge with the unread count, and
  recent transactions. While it loads, a skeleton of the screen shimmers in its place and fades
  out over the content as it arrives.
- **Accounts:** the total across your accounts (hidden until you tap the eye) with a bar showing
  each account's share, a card per account, and the latest transactions, filtered by account
  with chips or by tapping a card. Pull to refresh, a skeleton while it loads, and a retry when it
  fails.
- **Cards:** the 3D card, **Freeze / Unfreeze card**, one-tap copy of the card number with a toast, and
  the card's recent transactions. "All cards" opens every card on a 3D wheel to pick the active
  one.

### Built to grow

- **Clean Architecture:** domain → data → presentation, wired together by dependency injection.
  Screens never talk to the API directly.
- **Mock-first:** `npm run dev` starts a local mock API next to the app, so no backend is needed.
- **Modern React Native:** New Architecture, React Compiler, typed routes with Expo Router, and
  TanStack Query for server state.

---

## Tech stack

| Area | Libraries |
|------|-----------|
| App | Expo SDK 54, React Native 0.81, React 19.1, TypeScript 5.9 |
| Navigation | Expo Router 6 (typed routes) |
| 3D | three.js 0.187, React Three Fiber 9, expo-gl |
| Motion & gestures | Reanimated 4, Gesture Handler 2, expo-haptics, lottie-react-native (intro), expo-image (sprite atlases) |
| Motion assets | Blender 5 (Cycles, cloth simulation), scripted and run headless (`motion/blender/`) |
| Data | TanStack Query 5, a local mock API (`scripts/mock-server.js`), MSW 2 handlers |
| Security | expo-secure-store, expo-local-authentication |

---

## Get started

**1. Install dependencies**

```bash
npm install
```

**2. Run the app (recommended):** mock API + Expo in one terminal

```bash
npm run dev
```

The mock API runs on port 3099 of your machine, and in `__DEV__` the app uses it automatically. It
finds the machine the same way it loads the JavaScript bundle (`10.0.2.2` from the Android
emulator, your LAN IP from a phone in Expo Go), so no port forwarding is needed. Press `i` for the
iOS Simulator, `a` for Android or `w` for the web.

**Sign in** with a demo account, or tap **Use demo account** on the login screen (shown only with
the mock API):

| Email | Password | Name |
| --- | --- | --- |
| `demo@securebank.test` | `Demo1234!` | Alex Morgan |
| `jordan@securebank.test` | `Demo1234!` | Jordan Lee |

The accounts live in [`src/mocks/users.json`](src/mocks/users.json), shared by the mock server and
the MSW handlers. A wrong password gets "Invalid email or password". **Create Account** adds a user
you can sign in with until the mock server stops. Every user sees the same mock accounts and
transactions; only the name differs.

To skip the sign-in and go straight to the app, start it signed in:

```bash
EXPO_PUBLIC_MOCK_AUTH=logged_in npm run dev
```

Then open the **Cards** tab to try the 3D card.

**3. Run without mocks**

```bash
npm start
```

To disable mocks: `EXPO_PUBLIC_USE_MOCKS=false`. The app then uses `EXPO_PUBLIC_API_URL` (default `https://api.example.com`).

---

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Mock server + Expo (one terminal) |
| `npm start` | Expo only |
| `npm run ios` / `android` / `web` | Expo, opening that platform |
| `npm run mock:server` | Mock API only (port 3099) |
| `npm run build:pages` | Build the web demo for GitHub Pages into `dist-pages/`: the showcase page and the app, with the mock API in a service worker |
| `npm run preview:pages` | Serve `dist-pages/` at http://localhost:4173/banking-mobile/, the way GitHub Pages does |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint (Expo config) |

---

## Environment

| Variable | Purpose |
|---------|---------|
| `EXPO_PUBLIC_USE_MOCKS` | `true` / `false`. In `__DEV__`, mocks default **on** unless set to `false`. |
| `EXPO_PUBLIC_API_URL` | API base URL. With mocks, default is port 3099 on the machine running Expo (taken from the dev server address). Set it if that is not reachable, e.g. over a tunnel. |
| `EXPO_PUBLIC_MOCK_AUTH` | Set to `logged_in` so `GET /auth/me` returns 200 and the app opens on (tabs) instead of the welcome screen. |
| `EXPO_PUBLIC_LOG_LEVEL` | `debug` \| `info` \| `warn` \| `error`. Default: `info` in dev, `warn` otherwise. |
| `MOCK_FREEZE_FAIL` | Mock server only: `1` makes freeze and unfreeze fail with a 503, to try the ice rolling back. Example: `MOCK_FREEZE_FAIL=1 npm run mock:server`. |

---

## Project structure

| Folder | Role |
|--------|------|
| **`app/`** | Expo Router routes: `_layout.tsx`, index auth gate, welcome, login, create account, `(tabs)`. |
| **`assets/`** | Static assets. `assets/icons/`: SVG icons (via `react-native-svg-transformer`), see [assets/icons/README.md](assets/icons/README.md). |
| **`assets/models/card/`** | The 3D card: geometry, base colour and metal/roughness textures, the studio reflection map, and the generated frost textures. See [assets/models/card/README.md](assets/models/card/README.md). |
| **`assets/fonts/`** | Inter Bold as a three.js typeface, for the text drawn on the card. |
| **`src/`** | Application code (Clean Architecture). See [src/README.md](src/README.md) for folder tree and layer roles. The 3D card lives in `src/presentation/components/cards/card-3d/`. |
| **`showcase/`** | The live demo page: the web build on a 3D iPhone (three.js). `iphone.glb` and `iphone.json` come from `motion/scripts/iphone-model.py`. Deployed to GitHub Pages by `.github/workflows/pages.yml`. |
| **`motion/`** | Motion design sources, renders, timing specs and QA evidence, built with motion-graphics-mcp. See [motion/README.md](motion/README.md). |

**Flow:** **domain** (entities, use cases, repository interfaces) → **data** (API client, repository implementations) → **presentation** (screens, components, hooks). **shared**: config, theme, logger, UI primitives. **src/core**: DI (`getRepos`, `getUseCases`, `getAuthStatus`), providers, navigation. **src/mocks**: MSW handlers for Node tests; the app uses the local mock server in `scripts/mock-server.js`.

---

## Auth flow

- On launch the app calls `GET /auth/me`. **401** → Welcome screen; **2xx** → (tabs).
- With the mock server, 401 is default. To simulate logged in:

```bash
EXPO_PUBLIC_MOCK_AUTH=logged_in npm run dev
```

---

## Documentation

| Doc | Description |
|-----|-------------|
| [src/README.md](src/README.md) | Clean Architecture folder tree and layer roles |
| [assets/models/card/README.md](assets/models/card/README.md) | The 3D card model's files, and what to re-measure if you replace it |
| [motion/README.md](motion/README.md) | Motion design pipeline: MCP setup, build script, how a design's timing spec becomes Reanimated code, and the card freeze timing |
| [motion/qa/README.md](motion/qa/README.md) | Bottom tab bar QA evidence: Maestro flows, recordings, measurements, performance notes |
| [motion/qa/intro.md](motion/qa/intro.md) | Cold-start intro QA evidence: iOS, Android, web, reduced motion, tap to skip |
| [motion/qa/elements.md](motion/qa/elements.md) | Element motions QA evidence: entrances, press, toggle, balance reveal, copy confirmation |
| [motion/qa/card.md](motion/qa/card.md) | 3D card studio QA evidence: reflections, colour calibration, device tilt |
| [motion/qa/hand-pull.md](motion/qa/hand-pull.md) | Hand-pull entrance QA evidence: Dynamic Island and Android openings, beat timing, leaving mid-pull |
| [motion/qa/all-cards.md](motion/qa/all-cards.md) | All cards wheel QA evidence: iOS, Android, web, Reduce Motion, cache check, frame times |
| [docs/msw-setup.md](docs/msw-setup.md) | MSW and mock-first setup (app uses local mock server) |
| [docs/migration-clean-architecture.md](docs/migration-clean-architecture.md) | Migration plan: Clean Architecture + mocks |
| [docs/refinement-clean-arch.md](docs/refinement-clean-arch.md) | Refinements and boundaries |
| [docs/migration-root-to-src.md](docs/migration-root-to-src.md) | Moving code into `src/` |
| [docs/refactor-fsd-to-clean-arch.md](docs/refactor-fsd-to-clean-arch.md) | Refactor from FSD to Clean Architecture |

---

## Credits

- 3D card model generated with [Meshy AI](https://www.meshy.ai/), then edited: the baked-in card
  number, security code and labels were removed.
- The iPhone in the live demo was generated with [Meshy AI](https://www.meshy.ai/), then trimmed
  to one phone and resized to the iPhone 13 Pro's proportions. iPhone is a trademark of Apple Inc.
- [Inter](https://github.com/rsms/inter) by The Inter Project Authors, under the SIL Open Font
  License 1.1 ([assets/fonts/inter-OFL-LICENSE.txt](assets/fonts/inter-OFL-LICENSE.txt)).

---

## Learn more

- [Expo documentation](https://docs.expo.dev/)
- [Expo Router](https://docs.expo.dev/router/introduction/)
- [React Three Fiber](https://r3f.docs.pmnd.rs/)
