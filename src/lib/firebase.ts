import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

/**
 * Configuración web del proyecto Firebase `todo-app-max-5c304`.
 * Estos identificadores son públicos de cliente; la seguridad real reside
 * en las reglas de Firestore y Firebase Auth.
 */
const firebaseConfig = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY ||
    'AIzaSyBRQgCG1du7TYLJNDfChz5aSMhrqARhims',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    'todo-app-max-5c304.firebaseapp.com',
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID || 'todo-app-max-5c304',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    'todo-app-max-5c304.firebasestorage.app',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '370161967959',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    '1:370161967959:web:1b9512c2fa605c36c49412',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Persistencia offline-first en IndexedDB compatible con múltiples pestañas.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});
