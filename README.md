# Max Tareas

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

## Sincronización con Notion

La integración con [Cloudflare Workers y D1](cloudflare/README.md) está en `main`. Ejecuta `npm run dev:cloudflare` para probar la interfaz con datos ficticios. Cloudflare Pages sigue usando Firebase por defecto.

La [aplicación privada](https://max-tareas-cloudflare-test.mariomax55.workers.dev) está protegida por Cloudflare Access y utiliza D1. La sincronización con Notion se ejecuta cada diez minutos desde Cloudflare. La interfaz comprueba cambios cada minuto mientras está visible y al recuperar el foco. El workflow anterior de GitHub carece de horario automático. Pages sigue usando Firebase y sus cambios ya no se sincronizan con Notion. Usa la aplicación privada para editar las tareas.

La aplicación privada guarda tareas y cambios pendientes en el dispositivo para trabajar sin conexión tras la primera entrada en línea. Al recuperar internet envía los cambios cuando la aplicación está abierta. Consulta [la guía de Cloudflare](cloudflare/README.md) para conocer los límites y la recuperación.

El sincronizador consulta principalmente las páginas editadas, con dos minutos de solapamiento. Hace una revisión completa cada 24 horas y después de fallos o cambios de configuración. Los archivos de Notion pueden tardar hasta esa revisión en reflejarse en la app.

## Recuperación con Firebase

El código anterior de `tools/notion-sync` permite recuperar la sincronización con Firebase. Su workflow de GitHub solo admite ejecuciones manuales. Antes de usarlo, detén el cron del Worker, espera a que termine cualquier ejecución y reconcilia D1 con Firebase y Notion. Consulta [la guía de Cloudflare](cloudflare/README.md).

Se sincronizan título, completada, importante, Mi día, categoría, lugar y proyecto. Las notas, los pasos, el orden y la fecha de vencimiento permanecen en la app. Si ambos lados editan el mismo campo entre pasadas, gana Notion. Los borrados se propagan con los límites de seguridad del sincronizador.

Para ejecutar las pruebas, usa `npm run test:cloudflare` y `npm test` dentro de `tools/notion-sync`.
