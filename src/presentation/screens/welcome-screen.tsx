import { useRouter } from 'expo-router';

import { Reveal } from '../../shared/motion';
import {
  AuthActions,
  GradientScreenLayout,
  HeroSection,
  SecurityHighlightCard,
} from '../components/welcome';

export function WelcomeScreen() {
  const router = useRouter();

  // On a cold start the intro covers this screen; the entrance waits for it (see EntranceGate).
  return (
    <GradientScreenLayout>
      <Reveal index={0}>
        <HeroSection />
      </Reveal>
      <Reveal index={1}>
        <SecurityHighlightCard />
      </Reveal>
      <Reveal index={2}>
        <AuthActions
          onLogin={() => router.push('/login')}
          onCreateAccount={() => router.push('/create-account')}
          onViewComponents={() => router.push('/(tabs)/settings')}
        />
      </Reveal>
    </GradientScreenLayout>
  );
}
