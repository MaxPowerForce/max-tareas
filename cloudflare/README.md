# Prueba de Cloudflare

La rama mantiene Firebase como opción predeterminada. El modo Cloudflare usa una API de Worker y una base D1. La prueba remota contiene una copia de datos reales y mantiene Notion desactivado automáticamente.

La rama `experimento/cloudflare-d1` genera una vista previa de Pages sin conexión a Firebase. Para una prueba funcional remota se necesita el Worker independiente y su base D1. La aplicación de producción de Pages permanece en `main`.

## Estado remoto

Se ha desplegado [la prueba privada](https://max-tareas-cloudflare-test.mariomax55.workers.dev) en `max-tareas-cloudflare-test`, con una base D1 en la jurisdicción de la UE. Cloudflare Access protege todo el Worker y permite únicamente el correo propietario mediante un código enviado por correo. El propietario confirmó el inicio de sesión. Las vistas previas y el cron están desactivados.

Se verificó que la página y las rutas de datos redirigen al inicio de sesión sin una sesión válida. Se probó crear, editar, recargar y borrar una tarea ficticia. Se copiaron 246 tareas, 5 proyectos, 28 opciones y 246 vínculos de sincronización desde Firebase. Los recuentos y las referencias coinciden. La producción sigue en Firebase. Los secretos de Notion ya están configurados en el Worker y el cron sigue desactivado.

Antes de volver a publicar, configura las variables de Access y el identificador de D1 del entorno de prueba. Verifica los enlaces de recursos del Worker y la política de Access después de cada publicación. Mantén el correo propietario fuera del repositorio y guárdalo como secreto en Cloudflare. El Worker deniega el acceso si faltan los valores de Access.

## Probar la interfaz sin una cuenta

Con Node 22.13 o posterior, ejecuta `npm install` y `npm run dev:cloudflare`. Abre la dirección local indicada. Este modo usa SQLite local con datos ficticios y simula la API del Worker. Los datos se guardan en `.cloudflare-local/`, excluido de Git.

## Probar el entorno de Cloudflare

Ejecuta `npm run build:worker` para compilar el Worker y la interfaz. Para iniciar el simulador oficial, ejecuta `npm run dev:worker -- --host 127.0.0.1 --port 4173` y después `npm run init:worker:local` en otra terminal. El segundo comando inicializa únicamente D1 local mediante el explorador del simulador.

El Worker real rechaza las peticiones sin un token válido de Access. Por eso la interfaz del simulador oficial devuelve 403 si no se configura Access. La prueba de interfaz anterior utiliza el simulador de SQLite y no verifica un inicio de sesión real.

Las pruebas automáticas se ejecutan con `npm run test:cloudflare`. Incluyen validación de datos, referencias, almacenamiento del sincronizador y verificación de firmas y permisos.

## Preparar una prueba remota aislada

1. Crea una base D1 exclusiva para pruebas. Define su identificador en `CLOUDFLARE_D1_ID`. El valor de ceros del repositorio sirve para desarrollo local.
2. Configura Cloudflare Access para el Worker `max-tareas-cloudflare-test`, con una política que permita únicamente tu correo. Protege producción y vistas previas. Configura `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` y `ACCESS_EMAIL` en el entorno de compilación y despliegue. Si faltan, el Worker deniega el acceso.
3. Inicializa la base de pruebas con `schema.sql`. Comprueba con una sesión autorizada y otra sin autorizar antes de importar datos personales. No publiques el Worker sin revisar su política de Access.
4. Notion permanece desactivado sin sus secretos. Configura `NOTION_TOKEN`, `NOTION_DATABASE_ID` y, si hace falta, `NOTION_DATA_SOURCE_ID` como secretos del Worker. El modo predeterminado es prueba. `NOTION_LIVE=true` habilita escrituras. El cron está desactivado por defecto. Tras revisar la migración, define `ENABLE_NOTION_CRON=true` al desplegar para programarlo cada cinco minutos.
5. Antes de activar escrituras de Notion, detén el workflow anterior para evitar dos sincronizadores sobre la misma tabla. Revisa los recuentos en modo prueba y conserva una copia de seguridad.

Cloudflare Access requiere una organización Zero Trust. La organización de prueba ya está creada. La aplicación rechaza el acceso mientras falten los valores de Access. No cargues datos personales hasta verificar la política.

La sincronización actual lee las tablas completas. Hay que medir CPU y consumo de D1 en Cloudflare antes de reducir el intervalo. El plan gratuito de Workers tiene un límite de CPU de 10 ms por ejecución. La prueba local no demuestra que la sincronización completa quepa en esa cuota.

## Copia de datos desde Firebase

`cloudflare/export-firestore.mjs` lee las cuatro colecciones del usuario y escribe una copia local con sus identificadores. Requiere instalar las dependencias de `tools/notion-sync` y proporcionar `FIREBASE_SERVICE_ACCOUNT` y `FIREBASE_UID` en el entorno local. No modifica Firebase. Guarda la copia en un dispositivo protegido.

Con `node cloudflare/prepare-import.mjs RUTA_AL_JSON` se genera un archivo SQL local. Revísalo y aplícalo únicamente a una base de pruebas vacía. Las inserciones fallan si ya existe un identificador. No se realiza ninguna importación remota automáticamente.

## Comparación de Notion

El workflow `cloudflare-notion-dry-run.yml` usa los secretos existentes de GitHub para leer Notion y Firebase. Compara los datos con el adaptador D1 sobre SQLite en memoria, sin escribir en Notion ni Firebase. Se ejecuta al cambiar el script o el workflow en la rama experimental.

La primera ejecución en GitHub tardó 3,35 segundos. La prueba posterior en el Worker con D1 remota tardó aproximadamente 2,9 segundos. Ambas encontraron 246 tareas sin cambios, sin creaciones, borrados ni conflictos. La duración mostrada es aproximada y no mide el tiempo de CPU facturable. Aún falta evaluar el consumo y planificar el cambio antes de activar escrituras automáticas.

El Worker dispone de **Comprobar Notion** en el menú lateral. Para usarlo, añade `NOTION_TOKEN` y `NOTION_DATABASE_ID` en los secretos del Worker de prueba. Añade `NOTION_DATA_SOURCE_ID` si la tabla lo necesita. Usa los valores de la integración existente y comprueba que tenga acceso a las tablas necesarias.

La comprobación compara los datos de D1 con Notion y muestra duración y recuentos. No escribe en D1 ni en Notion, incluso si `NOTION_LIVE` estuviera activado. El cron sigue desactivado. No compartas el token en el chat ni lo guardes en Git.

## Alcance de la prueba

La interfaz Cloudflare requiere conexión. No incorpora aún la caché y la cola de escritura sin conexión de Firestore. Antes de sustituir la versión actual hay que decidir cómo conservar ese comportamiento y medir el consumo real. Firebase y el workflow existente siguen disponibles.
