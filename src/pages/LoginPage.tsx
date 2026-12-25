import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import { CheckCircle2 } from 'lucide-react';

import { auth } from '../lib/firebase';

function errorMessage(code: string): string {
  switch (code) {
    case 'auth/invalid-email':
      return 'El email no es válido.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email o contraseña incorrectos.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta con ese email.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/network-request-failed':
      return 'Sin conexión a internet.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Prueba más tarde.';
    default:
      return `Error: ${code}`;
  }
}

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !password) {
      setError('Escribe tu email y contraseña.');
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (register) {
        await createUserWithEmailAndPassword(auth, trimmed, password);
      } else {
        await signInWithEmailAndPassword(auth, trimmed, password);
      }
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      setError(code ? errorMessage(code) : `Error: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setError('Escribe tu email para recuperar la contraseña.');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, trimmed);
      setError(null);
      setInfo('Te hemos enviado un email para restablecer la contraseña.');
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      setError(code ? errorMessage(code) : `Error: ${String(err)}`);
    }
  };

  return (
    <div className="center-screen">
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="login-brand">
          <CheckCircle2 size={60} color="var(--primary)" strokeWidth={1.6} />
          <h1>Max Tareas</h1>
        </div>

        <div className="field-group">
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="field-group">
          <label htmlFor="login-pass">Contraseña</label>
          <input
            id="login-pass"
            type="password"
            autoComplete={register ? 'new-password' : 'current-password'}
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error && <p className="alert-error">{error}</p>}
        {info && <p className="alert-info">{info}</p>}

        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy}
          style={{ marginTop: 6, height: 42 }}
        >
          {busy ? (
            <span className="spinner-sm" aria-label="Enviando" />
          ) : register ? (
            'Crear cuenta'
          ) : (
            'Entrar'
          )}
        </button>

        <button
          type="button"
          className="btn btn-text"
          disabled={busy}
          onClick={() => {
            setRegister((v) => !v);
            setError(null);
            setInfo(null);
          }}
        >
          {register
            ? 'Ya tengo cuenta: entrar'
            : 'No tengo cuenta: crear una'}
        </button>

        {!register && (
          <button
            type="button"
            className="btn btn-text"
            disabled={busy}
            onClick={handleReset}
          >
            He olvidado la contraseña
          </button>
        )}
      </form>
    </div>
  );
}
