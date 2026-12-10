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

const EntranceSkipContext = createContext(false);

type SkipEntrancesProps = {
  /** True shows every Reveal below it finished, at once. */
  skip: boolean;
  children: ReactNode;
};

/**
 * For a screen that brings its content in some other way (Home's hand-pull entrance moves the
 * content itself), so the usual rise-and-fade does not play on top of it. Read when a Reveal
 * mounts; turning it off later does not replay anything.
 */
export function SkipEntrances({ skip, children }: SkipEntrancesProps) {
  return <EntranceSkipContext.Provider value={skip}>{children}</EntranceSkipContext.Provider>;
}

export function useEntrancesSkipped(): boolean {
  return useContext(EntranceSkipContext);
}
