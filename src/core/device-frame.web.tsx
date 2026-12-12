import { useEffect, useState } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { env } from '../shared/config/env';
import type { DeviceFrameProps } from './device-frame';

/**
 * The web demo runs on the screen of a 3D iPhone (showcase/), in an iframe. The page draws the
 * notch, status bar and home indicator over it, so the app lays out with an iPhone 13 Pro's safe
 * areas, and tells the page whether the status bar should be light or dark for what is on screen.
 *
 * The page reveals the phone back first and wakes the screen as it turns to face the visitor. So
 * the app boots, says it is ready, and holds its first screen (and with it the launch animation)
 * until the page says the screen is on.
 *
 * Opened on its own (not framed) the app is a normal web page.
 */
const FRAMED = env.browserMocks && typeof window !== 'undefined' && window.parent !== window;
const IPHONE_INSETS = { top: 47, right: 0, bottom: 34, left: 0 };
/** If the page never answers (its script failed), show the app anyway. */
const SCREEN_ON_TIMEOUT_MS = 8000;

function tellPage(message: Record<string, unknown>) {
  window.parent.postMessage({ source: 'banking-mobile', ...message }, window.location.origin);
}

export function DeviceFrame({ children, lightStatusBar }: DeviceFrameProps) {
  const [screenOn, setScreenOn] = useState(!FRAMED);

  useEffect(() => {
    if (!FRAMED) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.source === 'banking-mobile-showcase' && event.data.type === 'screen-on') {
        setScreenOn(true);
      }
    };
    window.addEventListener('message', onMessage);
    const timeout = setTimeout(() => setScreenOn(true), SCREEN_ON_TIMEOUT_MS);
    tellPage({ type: 'ready' });
    return () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    if (!FRAMED) return;
    tellPage({ statusBar: lightStatusBar ? 'light' : 'dark' });
  }, [lightStatusBar]);

  if (!FRAMED) return <>{children}</>;
  if (!screenOn) return null;
  return (
    <SafeAreaInsetsContext.Provider value={IPHONE_INSETS}>{children}</SafeAreaInsetsContext.Provider>
  );
}
