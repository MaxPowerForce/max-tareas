# Max Tareas (Web — React + Firebase + Cloudflare Pages)

App web de gestión de tareas personales, offline-first y **costo \$0**.

## Stack
- **React 19** + **TypeScript** + **Vite**
- **Firebase Auth** (email/contraseña) y **Cloud Firestore** con caché persistente multi-pestaña (`persistentLocalCache`)
- **Cloudflare Pages** (plan gratuito, ancho de banda ilimitado, SPA fallback en `public/_redirects`)
- **Vitest** para tests unitarios

## Comandos
| Objetivo | Comando |
|---|---|
| Instalar dependencias | `npm install` |
| Desarrollo local | `npm run dev` |
| Comprobar tipos | `npm run lint` |
| Tests unitarios | `npm test` |
| Build producción | `npm run build` (salida en `dist/`) |
| Previsualizar build | `npm run preview` |

## Estructura
```
src/
  main.tsx                    Punto de entrada
  App.tsx                     Auth gate (LoginPage / HomePage)
  index.css                   Tema Material 3 claro/oscuro (#2564CF)
  lib/firebase.ts             Inicialización Firebase + persistencia offline
  types/models.ts             Modelos, mappers Firestore y findOption
  data/repository.ts          Único punto de acceso a Firestore
  utils/utils.ts              Fechas, paleta kPalette, argbToCss, norm
  components/
    OptionChip.tsx            Etiqueta de color
    OptionDialogs.tsx         Selector y editor de categoría/lugar
    ConfirmDialog.tsx         Confirmación
    TextPromptDialog.tsx      Prompt de texto
  pages/
    LoginPage.tsx             Login, registro y recuperación
    HomePage.tsx              Lista, sidebar, filtros, drag & drop, ?nueva=1
    TaskDetail.tsx            Detalle lateral o pantalla completa (debounce 800ms)
public/
  _redirects                  Fallback SPA para Cloudflare Pages
  _headers                    Cabeceras de caché para assets estáticos
  manifest.json, icons/       Metadatos e iconos PWA
```

## Despliegue en Cloudflare Pages (\$0)
1. En el panel de Cloudflare → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Selecciona `MaxPowerForce/max-tareas` y la rama que vayas a desplegar.
3. Configuración de build:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. (Opcional) Variables de entorno si no usas los valores por defecto de `src/lib/firebase.ts`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`.
5. Añade el dominio `*.pages.dev` a **Firebase Console → Authentication → Settings → Authorized domains** para permitir el inicio de sesión.

## Compatibilidad de datos
Comparte el **mismo esquema de Firestore** que la versión Flutter (`users/{uid}/tasks`, `users/{uid}/projects`, `users/{uid}/options`), sin migración de datos.
