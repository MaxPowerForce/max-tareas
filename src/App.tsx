import { useEffect, useState } from 'react';
import { HomePage } from './pages/HomePage';
import { changeState, forgetDevice, notifyState, offlineSessionValid, readState } from './data/offlineStore';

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

export function App() {
  const [user, setUser] = useState<{ uid: string; email: string } | null>(null);
  const [error, setError] = useState(false);
  const [showCheck, setShowCheck] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  useEffect(() => {
    let active = true;
    const boot = async () => {
      try {
        const res = await fetch('/api/session', { cache: 'no-store', redirect: 'manual' });
        if (res.type === 'opaqueredirect' || !res.ok || !res.headers.get('content-type')?.includes('application/json')) {
          if (active) { setAuthRequired(true); setError(true); } return;
        }
        const session: { uid: string; email: string } = await res.json();
        const sameAccount = await changeState(s => {
          if (s.session && s.session.email !== session.email) return false;
          s.session = { ...session, verifiedAt: Date.now() };
          return true;
        });
        if (!sameAccount) { if (active) setError(true); return; }
        if (active) setUser(session);
        if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {});
      } catch {
        const local = await readState().catch(() => null);
        if (active && local && offlineSessionValid(local) && local.server) setUser(local.session);
        else if (active) setError(true);
      }
    };
    void boot();
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const update = () => { void readState().then(s => {
      setPending(s.operations.length); setBlocked(!!s.operations[0]?.blocked);
      if (!s.session) setUser(null);
    }).catch(() => {}); };
    const updateFromStatus = (event: Event) => {
      const detail = (event as CustomEvent<{ pending: number; blocked: boolean; hasSession: boolean }>).detail;
      if (!detail) return;
      setPending(detail.pending);
      setBlocked(detail.blocked);
      if (!detail.hasSession) setUser(null);
    };
    const checkExpiry = () => { void readState().then(s => {
      if (s.session && !offlineSessionValid(s)) { setUser(null); setError(true); }
    }).catch(() => {}); };
    const connection = () => setOnline(navigator.onLine);
    const auth = () => setAuthRequired(true);
    update();
    const expiryCheck = window.setInterval(checkExpiry, 60000);
    document.addEventListener('visibilitychange', checkExpiry);
    window.addEventListener('cloud-sync-status', updateFromStatus);
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    window.addEventListener('cloud-auth-required', auth);
    return () => {
      window.clearInterval(expiryCheck);
      document.removeEventListener('visibilitychange', checkExpiry);
      window.removeEventListener('cloud-sync-status', updateFromStatus);
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      window.removeEventListener('cloud-auth-required', auth);
    };
  }, []);
  const resolveConflict = async (overwrite: boolean) => {
    if (!window.confirm(overwrite ? '¿Quieres aplicar este cambio local sobre el servidor?' :
      '¿Quieres descartar este cambio local?')) return;
    await changeState(s => {
      if (!s.operations[0]?.blocked) return;
      if (overwrite) { s.operations[0].overwrite = true; s.operations[0].blocked = false; }
      else s.operations.shift();
      s.etag = null;
      s.revision = (s.revision ?? 0) + 1;
    });
    notifyState();
    window.dispatchEvent(new Event('cloud-retry-sync'));
  };
  const signOut = async () => {
    const state = await readState();
    if (state.operations.length && !window.confirm('Hay cambios sin subir. ¿Quieres borrarlos de este dispositivo y cerrar sesión?')) return;
    await forgetDevice();
    location.href = '/cdn-cgi/access/logout';
  };
  const login = <a href="/">Volver a iniciar sesión</a>;
  if (error) return <div className="center-screen"><p>No se pudo verificar el acceso privado. Conéctate para entrar. Si tienes otras pestañas abiertas, ciérralas y vuelve a intentarlo.</p>{login}
    <button onClick={() => {
      if (window.confirm('¿Borrar los datos locales y los cambios pendientes de este dispositivo?')) {
        void forgetDevice().then(() => location.reload());
      }
    }}>Borrar datos locales</button></div>;
  if (!user) return <div className="center-screen"><div className="spinner" aria-label="Cargando" /></div>;
  if (showCheck) return <NotionCheck onBack={() => setShowCheck(false)} />;
  return <>
    {(!online || pending > 0 || authRequired) && <div role="status" className="offline-status">
      {!online && <span>Sin conexión. Los cambios se guardan en este dispositivo. </span>}
      {pending > 0 && <span>{pending} cambios pendientes. </span>}
      {authRequired && <span>La sesión necesita renovarse. {login}. </span>}
      {blocked && <span>Hay un conflicto. <button onClick={() => void resolveConflict(true)}>Conservar cambio local</button>{' '}
        <button onClick={() => void resolveConflict(false)}>Descartar cambio local</button></span>}
    </div>}
    <HomePage key={user.uid} user={user} onCheckNotion={() => setShowCheck(true)}
      onSignOut={() => { void signOut(); }} />
  </>;
}
