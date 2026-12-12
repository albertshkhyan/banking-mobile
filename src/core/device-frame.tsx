import type { ReactNode } from 'react';

export type DeviceFrameProps = { children: ReactNode; lightStatusBar: boolean };

/** Native: the device has its own status bar and safe areas, so there is nothing to add. */
export function DeviceFrame({ children }: DeviceFrameProps) {
  return <>{children}</>;
}
