# Cloudflare Worker y D1

El repositorio mantiene Firebase como opción predeterminada para Pages. El Worker privado utiliza una API y D1 como almacén y sincroniza con Notion.

La integración está incorporada en `main`. Para usar la aplicación con D1 se necesita el Worker independiente. Pages sigue desplegando la versión Firebase desde `main`.

## Estado remoto

Se ha desplegado [la aplicación privada](https://max-tareas-cloudflare-test.mariomax55.workers.dev) en `max-tareas-cloudflare-test`, con una base D1 en la jurisdicción de la UE. Cloudflare Access protege todo el Worker y permite únicamente el correo propietario mediante un código enviado por correo. Las vistas previas están desactivadas. El cron de Notion está activo cada diez minutos.

Se verificó el acceso privado y se probó crear, editar, recargar y borrar una tarea ficticia. Se copiaron los datos de Firebase a D1 y se verificó su igualdad antes del cambio. El workflow de sincronización de GitHub quedó desactivado, sin ejecuciones pendientes. La primera ejecución registrada en Cloudflare incorporó una tarea nueva de Notion, con 246 tareas sin cambios y cero errores. D1 contiene 247 tareas y 247 vínculos tras esa ejecución.

Usa la aplicación privada para editar las tareas. Pages sigue usando Firebase y sus cambios ya no se sincronizan con Notion. Firebase conserva la copia anterior al cambio.

Antes de volver a publicar, configura las variables de Access y el identificador de D1 del entorno de prueba. Verifica los enlaces de recursos del Worker y la política de Access después de cada publicación. Mantén el correo propietario fuera del repositorio y guárdalo como secreto en Cloudflare. El Worker deniega el acceso si faltan los valores de Access.

La interfaz consulta la versión de los datos cada minuto mientras está visible y al recuperar el foco. Si no hay cambios, la API responde 304 sin leer todas las tareas. Los disparadores de `snapshot-version.sql` actualizan la versión al cambiar tareas, proyectos u opciones, incluidos los cambios procedentes de Notion. Los vínculos de sincronización no cambian la versión.

El sincronizador consulta las páginas editadas desde la última pasada correcta, con un solapamiento de dos minutos. Los cambios locales se contrastan con sus páginas de Notion. Cada 24 horas se revisan todas las tareas, incluidos los archivos y borrados que no aparecen en la consulta incremental. También se hace una revisión completa tras un fallo, un cambio de proyectos o de configuración y cuando hay muchas ediciones locales. El estado se guarda en `sync_checkpoint`. Aplica el esquema de esa tabla antes de desplegar esta versión.

## Uso sin conexión

Abre la aplicación privada con internet al menos una vez en cada dispositivo. La interfaz se guarda mediante un trabajador de servicio y los datos y cambios pendientes se guardan en IndexedDB. Después puedes crear, editar y borrar tareas, proyectos y opciones sin conexión. Al volver la conexión con la aplicación abierta, los cambios se envían en orden. Si la cierras, se enviarán al abrirla de nuevo. Si caduca la sesión, inicia sesión otra vez para continuar.

Si un campo cambió también en el servidor, la aplicación pide elegir si conservar el cambio local o descartarlo. Cerrar sesión borra los datos locales y solicita confirmación si quedan cambios pendientes. El acceso local caduca 30 días después de la última verificación en línea. El navegador puede eliminar sus datos si falta espacio o se borra el perfil. Los datos locales no están cifrados por la aplicación. Usa un dispositivo personal protegido y evita borrar los datos del sitio mientras haya cambios pendientes.

La compilación `npm run build:worker` genera `sw.js` junto a los archivos de la interfaz. Publica esos archivos con el Worker. La versión de Pages con Firebase conserva su comportamiento anterior.

## Probar la interfaz sin una cuenta

Con Node 22.13 o posterior, ejecuta `npm install` y `npm run dev:cloudflare`. Abre la dirección local indicada. Este modo usa SQLite local con datos ficticios y simula la API del Worker. Los datos se guardan en `.cloudflare-local/`, excluido de Git.

## Probar el entorno de Cloudflare

Ejecuta `npm run build:worker` para compilar el Worker y la interfaz. Para iniciar el simulador oficial, ejecuta `npm run dev:worker -- --host 127.0.0.1 --port 4173` y después `npm run init:worker:local` en otra terminal. El segundo comando inicializa únicamente D1 local mediante el explorador del simulador.

El Worker real rechaza las peticiones sin un token válido de Access. Por eso la interfaz del simulador oficial devuelve 403 si no se configura Access. La prueba de interfaz anterior utiliza el simulador de SQLite y no verifica un inicio de sesión real.

Las pruebas automáticas se ejecutan con `npm run test:cloudflare`. Incluyen validación de datos, referencias, almacenamiento del sincronizador y verificación de firmas y permisos.

## Preparar una prueba remota aislada

1. Crea una base D1 exclusiva para pruebas. Define su identificador en `CLOUDFLARE_D1_ID`. El valor de ceros del repositorio sirve para desarrollo local.
2. Configura Cloudflare Access para el Worker `max-tareas-cloudflare-test`, con una política que permita únicamente tu correo. Protege producción y vistas previas. Configura `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` y `ACCESS_EMAIL` en el entorno de compilación y despliegue. Si faltan, el Worker deniega el acceso.
3. Inicializa la base de pruebas con `schema.sql` y `snapshot-version.sql` antes de publicar la API. Comprueba con una sesión autorizada y otra sin autorizar antes de importar datos personales. No publiques el Worker sin revisar su política de Access.
4. Notion permanece desactivado sin sus secretos. Configura `NOTION_TOKEN`, `NOTION_DATABASE_ID` y, si hace falta, `NOTION_DATA_SOURCE_ID` como secretos del Worker. El modo predeterminado es prueba. `NOTION_LIVE=true` habilita escrituras. El cron está desactivado por defecto. Tras revisar la migración, define `ENABLE_NOTION_CRON=true` al desplegar para programarlo cada diez minutos.
5. Antes de activar escrituras de Notion, detén el workflow anterior para evitar dos sincronizadores sobre la misma tabla. Revisa los recuentos en modo prueba y conserva una copia de seguridad.

Cloudflare Access requiere una organización Zero Trust. La organización de prueba ya está creada. La aplicación rechaza el acceso mientras falten los valores de Access. No cargues datos personales hasta verificar la política.

La sincronización actual lee las tablas completas. Revisa CPU y consumo de D1 antes de reducir el intervalo. La tabla `sync_runs` registra el inicio, fin y resumen de la última ejecución. La duración de una prueba HTTP no mide CPU facturable.

## Copia de datos desde Firebase

`cloudflare/export-firestore.mjs` lee las cuatro colecciones del usuario y escribe una copia local con sus identificadores. Requiere instalar las dependencias de `tools/notion-sync` y proporcionar `FIREBASE_SERVICE_ACCOUNT` y `FIREBASE_UID` en el entorno local. No modifica Firebase. Guarda la copia en un dispositivo protegido.

Con `node cloudflare/prepare-import.mjs RUTA_AL_JSON` se genera un archivo SQL local. Revísalo y aplícalo únicamente a una base de pruebas vacía. Las inserciones fallan si ya existe un identificador. No se realiza ninguna importación remota automáticamente.

## Comparación de Notion

El workflow `cloudflare-notion-dry-run.yml` usa los secretos existentes de GitHub para leer Notion y Firebase. Compara los datos con el adaptador D1 sobre SQLite en memoria, sin escribir en Notion ni Firebase. Se ejecuta al cambiar el script o el workflow en la rama experimental.

La primera ejecución en GitHub tardó 3,35 segundos. Una prueba posterior en el Worker con D1 remota tardó aproximadamente 2,9 segundos. Ambas encontraron 246 tareas sin cambios. La duración mostrada es aproximada y no mide el tiempo de CPU facturable.

El Worker dispone de **Comprobar Notion** en el menú lateral. Requiere `NOTION_TOKEN` y `NOTION_DATABASE_ID` en los secretos del Worker. Añade `NOTION_DATA_SOURCE_ID` si la tabla lo necesita. Usa los valores de la integración existente y comprueba que tenga acceso a las tablas necesarias.

La comprobación compara los datos de D1 con Notion y muestra duración y recuentos. No escribe en D1 ni en Notion, incluso si `NOTION_LIVE` estuviera activado. No compartas el token en el chat ni lo guardes en Git.

Para volver a Firebase, detén primero las escrituras del Worker, retira el cron y espera a que se propague el cambio. Comprueba las últimas ejecuciones y reconcilia los datos antes de reactivar el workflow anterior. No mantengas ambos sincronizadores activos.

## Alcance de la prueba

La interfaz Cloudflare requiere conexión. No incorpora aún la caché y la cola de escritura sin conexión de Firestore. Antes de sustituir la versión actual hay que decidir cómo conservar ese comportamiento y medir el consumo real. Firebase y el workflow existente siguen disponibles.
