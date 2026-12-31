# Max Tareas

Aplicación web de tareas con React, TypeScript y Vite. El Worker privado de Cloudflare sirve la interfaz y la API. D1 guarda las tareas, proyectos, opciones y vínculos de sincronización. Cloudflare Access controla el acceso.

## Desarrollo

Se necesita Node.js 22.13 o posterior.

| Objetivo | Comando |
| --- | --- |
| Instalar dependencias | `npm ci` |
| Abrir la app local con datos de ejemplo | `npm run dev` |
| Comprobar tipos | `npm run lint` |
| Ejecutar pruebas de interfaz | `npm test` |
| Probar API, acceso y sincronización en D1 local | `npm run test:cloudflare` |
| Probar la lógica de sincronización | `npm run test:sync` |
| Compilar la interfaz | `npm run build` |
| Compilar el Worker | `npm run build:worker` |

El desarrollo local utiliza SQLite en `.cloudflare-local/`. No conecta con Notion ni requiere credenciales. La aplicación necesita conexión para guardar en D1.

## Estructura

- `src/` contiene la interfaz y el repositorio de acceso a la API.
- `cloudflare/worker.mjs` atiende peticiones y ejecuta la sincronización programada.
- `cloudflare/api.mjs` valida operaciones sobre D1.
- `cloudflare/auth.mjs` verifica los tokens de Cloudflare Access.
- `cloudflare/sync-store.mjs` adapta D1 al sincronizador.
- `cloudflare/incremental-sync.mjs` coordina las pasadas incrementales y completas.
- `tools/notion-sync/` contiene el núcleo bidireccional, el cliente de Notion y sus pruebas.
- `cloudflare/schema.sql` y `cloudflare/snapshot-version.sql` definen las tablas y la versión de los datos visibles.

## Notion

El Worker compara los cambios de Notion y D1 mediante los vínculos guardados en `syncState`. Se sincronizan título, estado, importante, Mi día, categoría, lugar y proyecto. Las notas, los pasos, el orden y la fecha de vencimiento permanecen en la app.

Si ambos lados cambian el mismo campo, gana Notion. Archivar una página vinculada puede eliminar la tarea en D1. Borrar una tarea vinculada puede archivar su página en Notion. La sincronización guarda un punto de control, usa un solapamiento de dos minutos y hace una revisión completa cada 24 horas o cuando corresponde recuperar una pasada fallida.

**Comprobar Notion** en la interfaz muestra una comparación de solo lectura. La programación y las escrituras se configuran por separado.

## Cloudflare

La configuración está en `cloudflare.config.ts`. Antes de desplegar, revisa el nombre del Worker y los recursos existentes. Define `CLOUDFLARE_D1_ID` con el identificador de la base correcta. El identificador de ceros se reserva para desarrollo local. Aplica los dos archivos SQL al destino antes de usar la API.

Configura Cloudflare Access para proteger el Worker. El servidor requiere `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` y `ACCESS_EMAIL` y deniega el acceso si faltan. Mantén el correo y las credenciales fuera del repositorio. Revisa la política de acceso y los enlaces de recursos después de cada despliegue.

Configura `NOTION_TOKEN`, `NOTION_DATABASE_ID` y, si hace falta, `NOTION_DATA_SOURCE_ID` como secretos del Worker. `TZ_NAME` permite elegir la zona horaria. `NOTION_LIVE=true` habilita escrituras. `ENABLE_NOTION_CRON=true` en la configuración de despliegue habilita el cron cada diez minutos. Revisa la configuración existente antes de cambiar estos valores. Las pruebas locales no ejecutan sincronizaciones reales.

Antes de habilitar escrituras, usa la comprobación de solo lectura, revisa los recuentos y conserva una copia de seguridad. Evita ejecutar dos sincronizadores sobre la misma tabla. La última ejecución programada se registra en `sync_runs`.

## Uso sin conexión

Después de iniciar sesión y cargar los datos, la app guarda una copia local y una cola de cambios en IndexedDB. La compilación genera un trabajador de servicio para abrir la interfaz sin conexión. Al recuperar la conexión, los cambios se envían en orden. Si hay un conflicto, la interfaz permite conservar o descartar el cambio local.

La sesión local tiene una validez máxima de 30 días desde su última verificación. Cerrar sesión borra la copia del dispositivo y solicita confirmación si quedan cambios pendientes. Usa un dispositivo de confianza.
