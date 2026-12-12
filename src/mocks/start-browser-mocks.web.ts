/**
 * Web demo build: start the MSW service worker so the mock API (src/mocks/handlers.ts) answers
 * every request inside the browser. Nothing is sent to a server.
 *
 * The worker script is copied next to the app by scripts/build-web-demo.mjs. Under a sub-path
 * (GitHub Pages: /banking-mobile/app) both its URL and its scope need that path.
 */
import { env } from '../shared/config/env';

export async function startBrowserMocks(): Promise<void> {
  if (!env.browserMocks || typeof window === 'undefined') return;
  const { worker } = await import('./browser');
  await worker.start({
    serviceWorker: {
      url: `${env.baseUrl}/mockServiceWorker.js`,
      options: { scope: `${env.baseUrl}/` },
    },
    onUnhandledRequest: 'bypass',
    quiet: true,
  });
}
