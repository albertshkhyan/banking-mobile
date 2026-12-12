import { startBrowserMocks } from '../mocks/start-browser-mocks';
import { env } from '../shared/config/env';

/**
 * App init before the first screen. With mocks in development the app uses the local mock server
 * (npm run dev or mock:server), so there is nothing to do. The web demo build starts the mock API
 * in the browser instead (env.browserMocks).
 * Auth is token-based: login stores access/refresh in SecureStore; protected routes and /auth/me require Bearer.
 */
export async function bootstrap(): Promise<void> {
  if (!env.useMocks) return;
  await startBrowserMocks();
}
