/**
 * Environment config. Expo inlines EXPO_PUBLIC_* at build time.
 * With mocks (default in __DEV__): app uses the mock API on port 3099 of the machine running Expo.
 * Run the mock server first: npm run dev (or npm run mock:server in another terminal).
 * Sign in with a demo user from src/mocks/users.json.
 * EXPO_PUBLIC_API_URL overrides the address. EXPO_PUBLIC_MOCK_AUTH=logged_in for auth gate.
 */
import Constants from 'expo-constants';

const MOCK_API_PORT = 3099;

const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
/**
 * The web demo build (GitHub Pages) has no server: the mock API runs in the browser, in a service
 * worker (src/mocks/start-browser-mocks.web.ts). Set by scripts/build-web-demo.mjs.
 */
const browserMocks = process.env.EXPO_PUBLIC_BROWSER_MOCKS === 'true';
const useMocks =
  process.env.EXPO_PUBLIC_USE_MOCKS === 'true' ||
  browserMocks ||
  (isDev && process.env.EXPO_PUBLIC_USE_MOCKS !== 'false');
/** Path the web build is served under, such as /banking-mobile/app; empty at a domain's root. */
const baseUrl = process.env.EXPO_PUBLIC_BASE_URL ?? '';

/**
 * Host of the machine serving the JS bundle, as the device reached it: 10.0.2.2 from the Android
 * emulator, the LAN IP from a phone, 127.0.0.1 from the iOS simulator. The mock API runs on the
 * same machine, so this reaches it where `localhost` would mean the device itself. Falls back to
 * localhost (web, or a tunnel URL, which cannot reach port 3099).
 */
function devMachineHost(): string {
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host && /^(\d{1,3}\.){3}\d{1,3}$|^localhost$/.test(host) ? host : 'localhost';
}

function mockApiUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  // The service worker answers these before they reach the network.
  if (browserMocks) return `${baseUrl}/api`;
  return `http://${devMachineHost()}:${MOCK_API_PORT}`;
}

export const env = {
  apiUrl: useMocks
    ? mockApiUrl()
    : (process.env.EXPO_PUBLIC_API_URL ?? 'https://api.example.com'),
  useMocks,
  browserMocks,
  baseUrl,
} as const;
