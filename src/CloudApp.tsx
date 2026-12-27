import { useEffect, useState } from 'react';
import { HomePage } from './pages/HomePage';

export function CloudApp() {
  const [user, setUser] = useState<{ uid: string; email: string } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    fetch('/api/session', { cache: 'no-store' }).then(async (res) => {
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) throw new Error();
      const session = await res.json();
      if (active) setUser(session);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);
  if (error) return <div className="center-screen"><p>No se pudo verificar el acceso privado.</p></div>;
  if (!user) return <div className="center-screen"><div className="spinner" aria-label="Cargando" /></div>;
  return <HomePage key={user.uid} user={user} onSignOut={() => { location.href = '/cdn-cgi/access/logout'; }} />;
}
