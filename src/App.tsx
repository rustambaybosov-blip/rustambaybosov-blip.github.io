import { useState } from 'react';
import { MotionConfig } from 'motion/react';
import { AuthScreen } from './components/AuthScreen';
import { HomeWorkspace } from './components/HomeWorkspace';
import type { PublicUser } from './types';

interface SessionState {
  token: string;
  user: PublicUser;
  justRegistered: boolean;
}

export default function App() {
  const [session, setSession] = useState<SessionState | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  return (
    <MotionConfig reducedMotion="user">
      {session ? (
        <HomeWorkspace
          token={session.token}
          user={session.user}
          justRegistered={session.justRegistered}
          onUserUpdated={(updatedUser) =>
            setSession((prev) => (prev ? { ...prev, user: updatedUser } : prev))
          }
          onSignedOut={(notice) => {
            setSession(null);
            setAuthNotice(notice ?? null);
          }}
        />
      ) : (
        <AuthScreen
          key={authNotice ?? 'default'}
          initialNotice={authNotice}
          onAuthenticated={(nextSession) => {
            setAuthNotice(null);
            setSession(nextSession);
          }}
        />
      )}
    </MotionConfig>
  );
}
