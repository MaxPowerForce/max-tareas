# Cloudflare

El Worker sirve la aplicación y la API privada. La configuración de recursos está en `../cloudflare.config.ts`.

- `worker.mjs` atiende HTTP y el cron de Notion.
- `api.mjs` valida operaciones sobre D1.
- `auth.mjs` verifica los tokens de Access.
- `sync-store.mjs` adapta D1 al núcleo de sincronización.
- `incremental-sync.mjs` guarda el punto de control y decide cuándo revisar todos los datos.
- `local.mjs` simula D1 con SQLite para desarrollo y pruebas.
- `schema.sql` y `snapshot-version.sql` inicializan la base y sus disparadores.

Consulta el README principal para los comandos y la configuración. Las pruebas usan datos locales y no escriben en servicios externos.
