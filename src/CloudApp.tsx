import { useEffect, useState } from 'react';
import { HomePage } from './pages/HomePage';

type CheckResult = {
  milliseconds: number; unchanged: number; merges: number; createInApp: number;
  createInNotion: number; deleteInApp: number; archiveInNotion: number; conflicts: number;
};

function NotionCheck({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CheckResult | null>(null);
  const run = async () => {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const response = await fetch('/api/notion-check', { method: 'POST', cache: 'no-store' });
      if (response.status === 503) {
        setError('Falta configurar Notion en Cloudflare.');
        return;
      }
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error();
      setResult(await response.json() as CheckResult);
    } catch { setError('No se pudo completar la prueba de Notion.'); }
    finally { setBusy(false); }
  };
  return (
    <main className="center-screen">
      <section className="login-card">
        <h1>Comprobar Notion</h1>
        <p>Compara los datos sin modificar Notion ni las tareas.</p>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run()}>
          {busy ? 'Comprobando…' : 'Ejecutar prueba'}
        </button>
        {error && <p role="alert" className="alert-error">{error}</p>}
        {result && <div role="status">
          <p>Duración aproximada: {result.milliseconds} ms</p>
          <p>Sin cambios: {result.unchanged} · Modificaciones: {result.merges}</p>
          <p>Crear en la app: {result.createInApp} · Crear en Notion: {result.createInNotion}</p>
          <p>Borrar en la app: {result.deleteInApp} · Archivar en Notion: {result.archiveInNotion}</p>
          <p>Conflictos: {result.conflicts}</p>
        </div>}
        <button type="button" className="btn" onClick={onBack}>Volver</button>
      </section>
    </main>
  );
}

export function CloudApp() {
  const [user, setUser] = useState<{ uid: string; email: string } | null>(null);
  const [error, setError] = useState(false);
  const [showCheck, setShowCheck] = useState(false);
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
  if (showCheck) return <NotionCheck onBack={() => setShowCheck(false)} />;
  return <HomePage key={user.uid} user={user} onCheckNotion={() => setShowCheck(true)}
    onSignOut={() => { location.href = '/cdn-cgi/access/logout'; }} />;
}
