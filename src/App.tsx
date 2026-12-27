import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';

import { auth } from './lib/firebase';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setReady(true);
    });
    return unsub;
  }, []);

  if (!ready) {
    return (
      <div className="center-screen">
        <div className="spinner" aria-label="Cargando" />
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  // key por uid para reiniciar el estado al cambiar de usuario.
  return <HomePage key={user.uid} user={user} onSignOut={() => { void signOut(auth).catch(() => {}); }} />;
}
