# AGENTS.md — Max Tareas

Guía para agentes de IA y colaboradores. Si cambias la arquitectura, el esquema de datos o los comandos, actualiza este archivo.

## Visión general

- App web (PWA) de gestión de tareas personales llamada **Max Tareas**, **costo \$0**.
- Autenticación con email/contraseña (Firebase Auth) y datos en Cloud Firestore con caché persistente multi-pestaña (offline-first).
- Despliegue automático en **Cloudflare Pages** (`https://max-tareas.pages.dev`) desde GitHub (`MaxPowerForce/max-tareas`, rama `main`).
- Toda la interfaz, los mensajes al usuario y los comentarios están en **español**. El código (tipos, funciones, variables) está en inglés. Mantén esa convención.

## Stack

- **React 19**, **TypeScript 5.8** (`strict: true`), **Vite 6**.
- **Firebase JS SDK** (`firebase ^11.10.0`): Auth + Cloud Firestore con `persistentLocalCache` y `persistentMultipleTabManager`.
- **lucide-react** para iconos.
- CSS propio con variables custom (`src/index.css`), tema claro/oscuro según `prefers-color-scheme`, color semilla `#2564CF`.
- **Vitest** para tests unitarios.
- Sincronización activa de Notion mediante el Worker privado y D1. El código compartido está en `tools/notion-sync`. El workflow de Firebase se conserva para recuperación manual.

## Comandos

| Objetivo | Comando |
|---|---|
| Dependencias | `npm install` |
| Desarrollo local | `npm run dev` |
| Comprobar tipos | `npm run lint` (`tsc --noEmit`) |
| Tests unitarios | `npm test` (`vitest run`) |
| Build producción | `npm run build` (`tsc -b && vite build`, salida en `dist/`) |
| Previsualizar build | `npm run preview` |

## Estructura

```
src/
  main.tsx                    Punto de entrada
  App.tsx                     Auth gate (LoginPage / HomePage con key={user.uid})
  index.css                   Estilos y tema Material 3 claro/oscuro (#2564CF)
  vite-env.d.ts               Tipos de Vite (import.meta.env)
  lib/
    firebase.ts               Inicialización Firebase + caché offline persistente
  types/
    models.ts                 SubTask, Task, Project, OptionItem, mappers y findOption
    models.test.ts            Tests unitarios de modelos
  data/
    repository.ts             Único punto de acceso a Firestore
  utils/
    utils.ts                  dayKey, dateOnly, fmtDate, isOverdue, kPalette, argbToCss, norm
    utils.test.ts             Tests unitarios de utilidades
  components/
    OptionChip.tsx            Etiqueta de color (categoría o lugar)
    OptionDialogs.tsx         OptionPickerDialog y EditOptionDialog (con aria-label)
    ConfirmDialog.tsx         Diálogo de confirmación
    TextPromptDialog.tsx      Diálogo para pedir texto
  pages/
    LoginPage.tsx             Login, registro y recuperar contraseña
    HomePage.tsx              Lista, sidebar/drawer, filtros, drag & drop, ?nueva=1
    TaskDetail.tsx            Detalle lateral o pantalla completa (debounce 800 ms)
public/
  _redirects                  Fallback SPA para Cloudflare Pages (/* /index.html 200)
  _headers                    Cabeceras de caché para assets estáticos
  manifest.json, icons/       Metadatos e iconos PWA (shortcut ?nueva=1)
```

## Modelo de datos (Firestore)

Proyecto Firebase: **`todo-app-max-5c304`** (mismo esquema que la versión Flutter original). Todo el acceso pasa por `Repository(uid)` en `src/data/repository.ts`:

- `users/{uid}/tasks/{taskId}`
- `users/{uid}/projects/{projectId}`
- `users/{uid}/options/{optionId}`

Las reglas de seguridad de Firestore se gestionan en la consola de Firebase.

### `Task` (`tasks`)

`title`, `projectId` (`''` = sin proyecto), `categoryId`, `placeId`, `done`, `important`, `dueDate` (`Timestamp?`, aún sin UI de edición), `myDay` (`yyyy-MM-dd`), `notes`, `steps` (`[{ title, done }]`), `createdAt` (`Timestamp`), `order` (`number?`, menor = más arriba).

- `taskSortKey(t)` usa `order ?? -createdAt.getTime()`.
- `taskFromMap` tolera campos ausentes con valores por defecto.

### `Project` (`projects`)

`name` (`string`), `createdAt` (`Timestamp`). Se ordenan por `createdAt` ascendente.

### `OptionItem` (`options`)

`kind` (`'category' | 'place'`), `name` (`string`), `color` (`number` ARGB de `kPalette`), `createdAt` (`Timestamp`).

## Reglas e invariantes

- **Firestore solo se toca desde `src/data/repository.ts`.** No añadas llamadas a Firestore en páginas o componentes.
- **Escrituras sin `await` en UI (offline-first):** `addTask`, `addProject` y `addOption` son fire-and-forget; el resto devuelven promesas que la UI encadena con `.catch(() => {})`.
- **`updateTask` elimina `order` y `createdAt`** antes de actualizar para no pisar reordenamientos ni la fecha de creación. Para cambios puntuales usa `patchTask(id, {...})`.
- **Borrar proyecto u opción no borra tareas:** `deleteProject` y `deleteOption` limpian la referencia (`''`) en batch junto con el borrado del documento.
- **"Mi día" conserva las marcas:** muestra tareas pendientes con `myDay` no vacío hasta que el usuario las quite. Se conserva la fecha original por compatibilidad.
- **Navegación:** la sección seleccionada se guarda en el almacenamiento local del navegador por cuenta.
- **`TaskDetail`:** título y notas se guardan con debounce de 800 ms y al desmontar/cerrar. `deletedRef` evita guardar tras eliminar.
- **No cambies rutas de colecciones ni nombres de campos sin migración:** hay datos de usuarios reales en esas rutas.
- **Nunca subas secretos, claves privadas ni tokens al repo.** Las claves de `src/lib/firebase.ts` son identificadores públicos de cliente (la seguridad real depende de las reglas de Firestore/Auth).
- El sincronizador usa `users/{uid}/syncState` para guardar vínculos. Mantén el modo prueba por defecto y no ejecutes sincronizaciones reales durante las pruebas.

## Cloudflare Pages

- Proyecto: `max-tareas` (`https://max-tareas.pages.dev`).
- Build command: `npm run build` | Output directory: `dist`.
- Rama de producción: `main`. Previews automáticos en todas las ramas.
- Variables de entorno opcionales (`VITE_FIREBASE_*`) si se desea sobreescribir los valores por defecto de `src/lib/firebase.ts`.

## Cloudflare Worker y D1

- La integración está en `cloudflare/`, `cloudflare.config.ts` y `src/data/cloudRepository.ts`. Consulta `cloudflare/README.md`.
- Firebase sigue siendo la opción predeterminada. El modo `cloudflare-worker` utiliza la API privada y D1.
- No publiques datos reales ni actives Notion sin verificar Access y detener el sincronizador anterior. Mantén `NOTION_LIVE` desactivado durante las pruebas.
- Para comprobar la integración ejecuta `npm run test:cloudflare` y `npm run build:worker`.
- Pages sigue compilando con Firebase por defecto. El Worker privado sirve la interfaz conectada a D1. Pages no proporciona la API del Worker.
- Publica el Worker por separado. Cloudflare Access debe estar habilitado y limitado al correo propietario antes de importar datos. No actives dos sincronizadores.
- El Worker privado y D1 están en Cloudflare. Access permite únicamente el correo propietario. Las vistas previas están desactivadas. Verifica Access después de publicar. Consulta el estado en `cloudflare/README.md`.
- El cron de Cloudflare está activo cada diez minutos y el workflow anterior está desactivado. Conserva los secretos y el cron al desplegar. `ENABLE_NOTION_CRON=true` configura el cron desde el proyecto. Nunca actives ambos sincronizadores.
- La interfaz comprueba cambios cada 60 segundos mientras está visible y al recuperar el foco. D1 mantiene la versión de los datos visibles mediante los disparadores de `cloudflare/snapshot-version.sql`. Aplica esa migración antes de publicar la API.
- La interfaz privada guarda una copia y una cola en IndexedDB. El trabajador de servicio generado por `cloudflare/build-offline.mjs` permite abrirla sin conexión. Conserva la comprobación de sesión, la resolución de conflictos y el borrado local al cerrar sesión. No guardes respuestas de la API en Cache Storage.
- Notion se consulta incrementalmente con dos minutos de solapamiento. `sync_checkpoint` guarda la última pasada correcta. Se realiza una revisión completa cada 24 horas y tras fallos o cambios de proyectos y configuración. Los archivos de Notion pueden tardar hasta la revisión completa en reflejarse en la app.
- La última ejecución se registra en `sync_runs`. Pages sigue usando Firebase y sus datos no se sincronizan con Notion. Usa la URL privada del Worker para editar los datos actuales.

## Convenciones para cambios

1. Nuevas operaciones de datos → método en `Repository` + tipos/mappers en `src/types/models.ts`.
2. Textos visibles y comentarios nuevos en español; identificadores de código en inglés.
3. Al terminar un cambio, ejecuta `npm run lint`, `npm test` y `npm run build`.
4. Para cambios del sincronizador, ejecuta también `npm test` en `tools/notion-sync`.
