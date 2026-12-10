import { createContext, useContext, type ReactNode } from 'react';

const EntranceGateContext = createContext(true);

type EntranceGateProps = {
  /** False holds every Reveal below it at its start state; true lets them play. */
  open: boolean;
  children: ReactNode;
};

/**
 * Holds entrance animations until something drawn over the screens has gone. The root layout
 * closes it while the cold-start intro covers the first screen, so that screen's entrance plays
 * as the intro leaves instead of unseen underneath. Without a gate, entrances play on mount.
 */
export function EntranceGate({ open, children }: EntranceGateProps) {
  return <EntranceGateContext.Provider value={open}>{children}</EntranceGateContext.Provider>;
}

export function useEntrancesOpen(): boolean {
  return useContext(EntranceGateContext);
}
