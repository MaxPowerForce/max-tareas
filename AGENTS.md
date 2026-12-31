# Guía de Max Tareas

La aplicación usa React, TypeScript, Vite, Cloudflare Workers, D1 y Cloudflare Access. El Worker sincroniza con Notion mediante el núcleo de `tools/notion-sync`.

- La interfaz y los comentarios nuevos se escriben en español. Los identificadores de código se escriben en inglés.
- Centraliza las llamadas de la interfaz a la API en `src/data/repository.ts`.
- Valida las escrituras en `cloudflare/api.mjs` y conserva la verificación de identidad en el Worker.
- Conserva los identificadores y vínculos de sincronización. Borrar tareas o archivar páginas puede propagarse al otro lado.
- Las pruebas deben usar datos simulados. No ejecutes sincronizaciones reales para comprobar cambios.
- No guardes secretos ni datos personales en Git.
- Ejecuta `npm run lint`, `npm test`, `npm run test:cloudflare`, `npm run test:sync` y `npm run build` al terminar cambios.
- Consulta README.md para la configuración y las precauciones de despliegue.
