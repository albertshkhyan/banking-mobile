import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { env } from '../shared/config/env';
import { logger } from '../shared/lib/logger';
import { bootstrap } from './bootstrap';

type BootState = 'starting' | 'ready' | 'failed';

const FAILED_TITLE = "This demo can't start here";
const FAILED_BODY =
  "The demo answers its own requests with a service worker, and this browser didn't allow one " +
  "(private windows often don't). Try a regular window.";

/**
 * Holds the app until bootstrap() has finished. Only the web demo build has anything to wait for
 * (the in-browser mock API); everywhere else this renders its children straight away.
 */
export function BootstrapGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BootState>(env.browserMocks ? 'starting' : 'ready');

  useEffect(() => {
    if (!env.browserMocks) return;
    bootstrap().then(
      () => setState('ready'),
      (error: unknown) => {
        logger.error('Could not start the in-browser mock API', error);
        setState('failed');
      },
    );
  }, []);

  if (state === 'ready') return <>{children}</>;
  if (state === 'failed') {
    return (
      <View style={styles.centered}>
        <Text style={styles.title}>{FAILED_TITLE}</Text>
        <Text style={styles.body}>{FAILED_BODY}</Text>
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 8,
  },
  title: { fontSize: 18, fontWeight: '600', textAlign: 'center' },
  body: {
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    opacity: 0.7,
    maxWidth: 360,
  },
});
