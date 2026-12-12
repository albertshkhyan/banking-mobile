/**
 * Native (and the static web render in Node): there is no service worker, so nothing starts here.
 * The app talks to the local mock server in development, or a real API. See the .web.ts twin.
 */
export async function startBrowserMocks(): Promise<void> {}
