import { useEffect } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { env } from '../shared/config/env';
import type { DeviceFrameProps } from './device-frame';

/**
 * The web demo runs on the screen of a 3D iPhone (showcase/), in an iframe. The page draws the
 * notch, status bar and home indicator over it, so the app lays out with an iPhone 13 Pro's safe
 * areas, and tells the page whether the status bar should be light or dark for what is on screen.
 * Opened on its own (not framed) the app is a normal web page.
 */
const FRAMED = env.browserMocks && typeof window !== 'undefined' && window.parent !== window;
const IPHONE_INSETS = { top: 47, right: 0, bottom: 34, left: 0 };

export function DeviceFrame({ children, lightStatusBar }: DeviceFrameProps) {
  useEffect(() => {
    if (!FRAMED) return;
    window.parent.postMessage(
      { source: 'banking-mobile', statusBar: lightStatusBar ? 'light' : 'dark' },
      window.location.origin,
    );
  }, [lightStatusBar]);

  if (!FRAMED) return <>{children}</>;
  return (
    <SafeAreaInsetsContext.Provider value={IPHONE_INSETS}>{children}</SafeAreaInsetsContext.Provider>
  );
}
