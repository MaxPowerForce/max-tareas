# AGENTS.md — Max Tareas (`todo_app`)

Guía para agentes de IA y colaboradores. Si cambias la arquitectura, el esquema de datos o los comandos, actualiza este archivo.

## Visión general

- App Flutter de gestión de tareas personales llamada **Max Tareas**.
- Autenticación con email/contraseña (Firebase Auth) y datos en Cloud Firestore con persistencia offline (offline-first).
- Plataformas soportadas: **Android, Web y Windows**. iOS, macOS y Linux no están configurados (`DefaultFirebaseOptions.currentPlatform` lanza `UnsupportedError`).
- Toda la interfaz, los mensajes al usuario y los comentarios están en **español**. El código (clases, métodos, variables) está en inglés. Mantén esa convención.
- El proyecto es un repositorio git con rama `main` y remoto `origin` en `https://github.com/MaxPowerForce/max-tareas` (**privado**). No hay hooks, CI ni ramas adicionales. La identidad local de git usa el email noreply de GitHub (`358775856+MaxPowerForce@users.noreply.github.com`).
- `README.md` sigue siendo la plantilla genérica de Flutter; este archivo es la documentación de referencia.

## Stack

- Flutter 3.50.1 (stable), Dart SDK `^3.14.0`, Material 3.
- Tema claro/oscuro según el sistema, con `colorSchemeSeed = 0xFF2564CF`.
- Dependencias: `firebase_core ^5.2.0`, `firebase_auth ^7.1.0`, `cloud_firestore ^7.2.0`, `cupertino_icons`, `provider ^6.1.6` (declarado pero **sin uso** en `lib/`), `material_ui ^1.1.0` (resuelto `1.13.0`).
- `material_ui`: en Flutter 3.50 `package:flutter/material.dart` está deprecado. Todo `lib/` importa ya `package:material_ui/material_ui.dart`; usa siempre ese import en código nuevo (también en tests).
- Lints: `flutter_lints ^6.0.0` vía `analysis_options.yaml`. El analizador excluye `build/`, `android/`, `windows/` y `web/`.

## Comandos

Entorno: Windows, PowerShell 5.1. `flutter` está en el PATH (`C:\src\flutter\bin\flutter.bat`) y `firebase` también (instalación npm global).

| Objetivo | Comando |
|---|---|
| Dependencias | `flutter pub get` |
| Ejecutar en web | `flutter run -d chrome` |
| Ejecutar en Windows | `flutter run -d windows` |
| Ejecutar en Android | `flutter run -d <device-id>` |
| Análisis estático | `flutter analyze` |
| Tests | `flutter test` |
| Build web | `flutter build web` (salida en `build/web`) |
| Desplegar hosting | `firebase deploy --only hosting` (proyecto `todo-app-max-5c304`) |
| Formatear | `dart format lib test` |

No hay generación de código (`build_runner`, freezed, etc.).

## Estructura

```
lib/
  main.dart                  Arranque, Firebase, tema, auth gate
  models.dart                SubTask, Task, Project, OptionItem, findOption
  repository.dart            Único punto de acceso a Firestore
  utils.dart                 Fechas, paleta de colores, normalización de texto
  widgets.dart               confirmDialog, OptionChip, pickOption, EditOptionDialog
  firebase_options.dart      Generado por FlutterFire CLI (no editar a mano)
  pages/
    login_page.dart          Login / registro / recuperar contraseña
    home_page.dart           Pantalla principal (lista, filtros, menú lateral, panel)
    task_detail_page.dart    Detalle de tarea: panel lateral o pantalla completa
test/
  models_test.dart           Tests unitarios de modelos y findOption
  utils_test.dart            Tests unitarios de fechas, paleta y norm
android/, web/, windows/     Plataformas configuradas
firebase.json, .firebaserc   Configuración de FlutterFire CLI y Hosting
```

## Modelo de datos (Firestore)

Todo el acceso está en `Repository(uid)`. Rutas:

- `users/{uid}/tasks/{taskId}`
- `users/{uid}/projects/{projectId}`
- `users/{uid}/options/{optionId}`

Los IDs de documento se autogeneran. Las reglas de seguridad de Firestore no están versionadas en este repo (se gestionan en la consola de Firebase).

### `Task` (`tasks`)

| Campo | Tipo | Notas |
|---|---|---|
| `title` | `String` | Obligatorio en la práctica |
| `projectId` | `String` | `''` = sin proyecto |
| `categoryId` | `String` | `''` = sin categoría |
| `placeId` | `String` | `''` = sin lugar |
| `done` | `bool` | |
| `important` | `bool` | |
| `dueDate` | `Timestamp?` | Existe en el modelo, pero **la UI aún no permite editarlo** (`isOverdue` tampoco se usa) |
| `myDay` | `String?` | Día `yyyy-MM-dd` (`dayKey`) en que se añadió a "Mi día" |
| `notes` | `String` | `''` por defecto |
| `steps` | `List<Map>` | `[{title, done}]`; embebidos en la tarea, no en subcolección |
| `createdAt` | `Timestamp` | |
| `order` | `double?` | Posición manual (menor = más arriba). Si falta, se ordena por `createdAt` descendente |

- `Task.sortKey => order ?? -createdAt.millisecondsSinceEpoch.toDouble()`.
- Las tareas nuevas reciben `order = -now.millisecondsSinceEpoch.toDouble()` para quedar arriba.
- `Task.fromMap(id, data)` construye la tarea desde un mapa (testeable sin Firebase) y `Task.fromDoc` delega en él. Toleran campos ausentes con valores por defecto; mantenlo así al añadir campos.
- `copyWith` incluye `clearDueDate` y `clearMyDay` para borrar valores nulos.

### `Project` (`projects`)

`name` (`String`), `createdAt` (`Timestamp`). Se ordenan por `createdAt` ascendente.

### `OptionItem` (`options`)

`kind` (`'category'` o `'place'`), `name` (`String`), `color` (`int` ARGB), `createdAt` (`Timestamp`). Los colores disponibles están en `kPalette` (`lib/utils.dart`); para añadir colores edita esa lista.

## Reglas e invariantes

- **Firestore solo se toca desde `lib/repository.dart`.** No añadas llamadas a Firestore en páginas o widgets; amplía `Repository`.
- **Escrituras sin `await` a propósito**: Firestore aplica los cambios en local al instante y los sincroniza cuando hay conexión. Las páginas llaman a los métodos y encadenan `.catchError((_) {})`. En `Repository`, las escrituras fire-and-forget que no devuelven `Future` (`addTask`, `addProject`, `addOption`) usan `.ignore()` para no dejar errores asíncronos sin capturar. No las conviertas en `await` con spinners ni bloques al usuario.
- **Lecturas reactivas**: las listas se consumen con `watchTasks()`, `watchProjects()` y `watchOptions()` (streams + `StreamBuilder`). No uses `.get()` para listas reactivas.
- **`updateTask` guarda los campos editables y elimina `order` y `createdAt`** antes de actualizar, para no pisar un reordenamiento ni la fecha de creación. Para cambios puntuales (check, estrella, mi día, categoría, lugar, proyecto, orden) usa `patchTask(id, {...})`.
- **Reordenar** solo escribe `order` con el punto medio entre vecinos (`patchTask`). El orden se calcula en `_reorder` de `home_page.dart`.
- **Borrar proyecto u opción no borra tareas**: `deleteProject` y `deleteOption` consultan las tareas afectadas y, en un batch, limpian la referencia (`projectId`, `categoryId` o `placeId` a `''`) y borran el documento. Mantén esa semántica.
- **"Mi día" es por fecha**: solo se muestran tareas con `myDay == dayKey(DateTime.now())`. Las tareas de días anteriores no se borran; simplemente dejan de aparecer en esa sección.
- **`TaskDetail`**: título y notas se guardan con debounce de 800 ms (`_onText` → `_commit`), y `_commit` se ejecuta también en `dispose` y al cerrar. Los switches, pasos, proyecto, categoría y lugar se guardan al instante con `_change`. `_deleted` evita guardar cambios después de eliminar.
- **Fechas**: `dayKey` produce `yyyy-MM-dd`; `dateOnly` usa UTC para evitar problemas con el cambio de hora; `fmtDate` devuelve `Hoy`, `Mañana`, `Ayer` o `lun, 11 dic`; `norm` pasa a minúsculas y quita tildes (`áàäâéèëêíìïîóòöôúùüûñ`) para búsquedas y filtros.
- **Etiquetas de color**: `OptionChip` asume texto oscuro (`Colors.black87`) sobre fondos claros de `kPalette`.
- No cambies rutas de colecciones ni nombres de campos sin migración: hay datos de usuarios reales en esas rutas.

## UI y navegación

### `main.dart`

- Inicializa Firebase con `DefaultFirebaseOptions.currentPlatform` y activa `Settings(persistenceEnabled: true)`.
- `StreamBuilder` sobre `FirebaseAuth.instance.authStateChanges()`:
  - esperando → spinner;
  - `user == null` → `LoginPage`;
  - usuario → `HomePage(key: ValueKey(user.uid), user: user)` (la key reinicia el estado al cambiar de usuario).

### `LoginPage`

- Email + contraseña, botón que alterna entre iniciar sesión y crear cuenta, y "He olvidado la contraseña" (`sendPasswordResetEmail`).
- Los códigos de error de Firebase Auth se traducen en `_msg`; añade ahí los nuevos códigos que quieras mostrar.

### `HomePage`

- Selección `_sel`: `'myday'`, `'important'`, `'tasks'`, `'done'` o `'project:<id>'`.
- `_filterFor`: todas las secciones muestran solo tareas no hechas excepto `'done'`, que muestra las hechas.
- Filtros `_fCategory`, `_fPlace`, `_fProject`: `'*'` = todos, `'-'` = sin valor, otro = id concreto. Si un filtro apunta a una opción/proyecto borrado, se ignora (`'*'`).
- Búsqueda: `norm(query)` contenido en `norm(title)` o `norm(notes)`.
- Añadir tarea desde la barra superior: asigna `projectId` si estás en un proyecto, `myDay` = hoy si estás en "Mi día", `important: true` si estás en "Importante" y `order` arriba del todo; conserva el foco para añadir varias. En "Completadas" el campo no aparece.
- Drag & drop (`Draggable`/`DragTarget`):
  - soltar sobre otra fila → reordenar (punto medio);
  - soltar sobre "Mi día" / "Importante" / un proyecto del menú lateral → asigna `myDay` de hoy / `important: true` / `projectId`;
  - con ratón se arrastra directamente; en táctil (`touch`), pulsación larga. Al empezar a arrastrar con ratón se despliega la sección "Proyectos".
- Responsive:
  - `maxWidth >= 800`: menú lateral fijo de 260 px; si no, `Drawer`.
  - `maxWidth < 640`: modo táctil y compacto (sin columnas Categoría/Lugar; etiquetas bajo el título).
  - `listWidth < 640`: modo compacto de la tabla.
  - `maxWidth >= 1000`: el detalle se abre como panel lateral de 400 px; si no, se navega con `MaterialPageRoute` a pantalla completa.
- Acceso rápido `?nueva=1` (shortcut PWA "Nueva tarea" en `web/manifest.json`): al montar, abre el diálogo de nueva tarea y la añade a "Tareas".

### `TaskDetail`

- Recibe `task`, `projects`, `options`, `repo`, `embedded` y `onClose`.
- `embedded: true` → panel lateral con cabecera propia; `embedded: false` → `Scaffold` con AppBar.
- `didUpdateWidget` recoge cambios externos de la tarea (p. ej. estrella marcada en la lista) sin pisar el título/notas que se estén escribiendo.
- Edita: título, hecha, pasos (añadir/quitar/marcar), "Mi día" (switch; asigna `dayKey(ahora)` o `clearMyDay`), importante, proyecto, categoría, lugar y notas.

### `widgets.dart`

- `confirmDialog(context, title, message, {okLabel = 'Eliminar'})` → `Future<bool>`.
- `OptionChip` → etiqueta coloreada.
- `pickOption(...)` → abre selector de categoría/lugar; devuelve id elegido, `''` para "ninguna" o `null` si se cierra. Dentro se puede crear o editar una opción.
- `EditOptionDialog` → crear/editar/eliminar opción con nombre y color de `kPalette`; al crear devuelve el id.

## Firebase

- Proyecto: `todo-app-max-5c304` (`.firebaserc` → `projects.default`).
- `firebase.json`:
  - sección `flutter`: genera `lib/firebase_options.dart` y `android/app/google-services.json`;
  - `hosting`: `public: "build/web"`, ignora `firebase.json`, `**/.*`, `**/node_modules/**` y reescribe `**` → `/index.html` (SPA).
- Android tiene su propia app; **web y Windows comparten el `appId` web**. Si añades una plataforma o cambias de proyecto, regenera con FlutterFire CLI (`flutterfire configure`). No edites a mano `lib/firebase_options.dart` ni `android/app/google-services.json`.
- Las API keys de `firebase_options.dart` son identificadores de cliente (no secretos de servidor); la seguridad real depende de las reglas de Firestore/Auth. Nunca añadas JSON de cuentas de servicio, claves privadas ni tokens al repo.

## Tests y estado conocido

- **`flutter test` pasa** con 21 tests unitarios que no inicializan Firebase: `test/models_test.dart` (modelos, `fromMap`, `toMap`, `copyWith`, `sortKey`, `findOption`) y `test/utils_test.dart` (`dayKey`, `dateOnly`, `fmtDate`, `isOverdue`, `norm`). Los modelos exponen `fromMap(id, data)` para poder probarlos sin `DocumentSnapshot` (que es `sealed`).
- **`flutter analyze` termina sin issues** (`No issues found!`). Todo `lib/` usa `package:material_ui/material_ui.dart`.
- No hay tests de widgets/páginas ni de `Repository` (necesitarían mockear Firebase o extraer lógica); no hay tests de integración configurados.
- `dart format` (versión actual) marcaría cambios en casi todo `lib/`; no reformatees archivos completos para no ensuciar el diff. Formatea solo lo que toques si hace falta.
- Pendiente/no implementado: edición de `dueDate` en la UI, uso de `provider`, soporte iOS/macOS/Linux, documentación real en `README.md`, dividir `home_page.dart` (≈1000 líneas), accesibilidad con etiquetas en los selectores de color de `EditOptionDialog`.

## Convenciones para cambios

1. Nuevas operaciones de datos → método en `Repository` + campos/`fromMap`/`fromDoc`/`toMap`/`copyWith` en `models.dart` si aplica (`fromDoc` debe delegar en `fromMap`).
2. Mantén los textos visibles y comentarios nuevos en español; nombres de código en inglés.
3. No uses `await` en escrituras de Firestore salvo en las operaciones que ya lo hacen (borrados con batch y consultas previas); respeta el patrón offline-first.
4. Libera controladores, `Timer`, `FocusNode` y streams en `dispose`.
5. Al terminar un cambio, ejecuta `flutter analyze` y, si el test aplica, `flutter test`; comprueba manualmente en web o Windows cuando toques UI.
