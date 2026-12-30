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

## Sincronización con Notion

La rama `experimento/cloudflare-d1` contiene una [prueba con Cloudflare Workers y D1](cloudflare/README.md). Ejecuta `npm run dev:cloudflare` para probar la interfaz con datos ficticios. La versión de producción sigue usando Firebase.

La [aplicación privada](https://max-tareas-cloudflare-test.mariomax55.workers.dev) está protegida por Cloudflare Access y utiliza D1. La sincronización con Notion se ejecuta cada diez minutos desde Cloudflare. La interfaz comprueba cambios cada minuto mientras está visible y al recuperar el foco. El workflow anterior de GitHub está desactivado. Pages sigue usando Firebase y sus cambios ya no se sincronizan con Notion. Usa la aplicación privada para editar las tareas. La versión de Cloudflare requiere conexión. Consulta la guía para revisar el estado y la recuperación.

El sincronizador consulta principalmente las páginas editadas, con dos minutos de solapamiento. Hace una revisión completa cada 24 horas y después de fallos o cambios de configuración. Los archivos de Notion pueden tardar hasta esa revisión en reflejarse en la app.

El proceso de GitHub Actions en `tools/notion-sync` sincroniza la tabla de tareas de Notion con las tareas de un usuario de Firebase. La app web sigue funcionando sin configurar Notion. El vínculo y la última versión sincronizada se guardan en `users/{uid}/syncState`, igual que en `max-tareas-sync`.

Se sincronizan título, completada, importante, Mi día, categoría, lugar y proyecto. Las notas, los pasos, el orden y la fecha de vencimiento permanecen en la app. Mi día conserva la marca hasta que se quite manualmente. Si ambos lados editan el mismo campo entre pasadas, gana Notion. Borrar una tarea en la app la archiva en Notion. Archivar o borrar una página de Notion elimina definitivamente la tarea de Firestore.

### Configuración

1. Crea una integración interna en Notion con permisos de lectura, actualización e inserción. Comparte con ella las tablas de tareas y proyectos. Los nombres de las columnas se configuran en `tools/notion-sync/config.mjs`.
2. En **Settings → Secrets and variables → Actions** de este repositorio, crea los secretos `NOTION_TOKEN`, `NOTION_DATABASE_ID`, `FIREBASE_SERVICE_ACCOUNT` (JSON completo de una cuenta de servicio del proyecto Firebase) y `FIREBASE_UID` (UID del usuario). Si la tabla tiene varias fuentes y no se puede elegir automáticamente, añade `NOTION_DATA_SOURCE_ID`. Nunca guardes claves en el código.
3. Si ya usabas el repositorio de sincronización, utiliza la misma tabla, proyecto Firebase y UID para conservar los vínculos. Desactiva su workflow antes de activar este para evitar ejecuciones simultáneas. Los secretos de GitHub no se trasladan entre repositorios.
4. Una vez disponible el workflow en la rama predeterminada, ejecuta **Actions → Sincronizar Notion → Run workflow → prueba**. Revisa los recuentos antes de ejecutar **aplicar**. El modo prueba no escribe datos. Hay un límite de 25 creaciones y 10 borrados o archivados por pasada. La opción de lote manual permite superarlo tras revisar el plan.
5. Para aplicar cambios automáticamente cada cinco minutos, crea la variable de repositorio `SYNC_LIVE` con valor `true`. Sin ella, las ejecuciones programadas solo prueban. Puedes pausar las escrituras quitando la variable. GitHub puede retrasar o desactivar las ejecuciones programadas.

Para comprobar la lógica sin credenciales, ejecuta `npm test` dentro de `tools/notion-sync`. Para ejecutar una pasada local se necesitan las variables de entorno indicadas en el workflow y las dependencias de esa carpeta. Por defecto, una ejecución local usa modo prueba.
