# Arquitectura

## Visión general

```text
┌──────────────── iPhone ────────────────┐            ┌──────── Cloudflare ────────┐
│ SwiftUI (Features)                      │            │ Worker (TypeScript)         │
│   │ lee/escribe                         │   HTTPS    │   router → auth → handlers  │
│ Repositorios (@MainActor, protocolos)   │◀──────────▶│   rate limit (D1)           │
│   │ mismo save()                        │  push/pull │ D1: groups, devices,        │
│ SwiftData (SchemaV1) + Outbox           │            │     pairing_codes, records, │
│   ▲                                     │            │     mutation_results        │
│ SyncStore (@MainActor) ◀── SyncEngine (actor) ── URLSessionSyncAPI                │
│                      SyncCoordinator (@Observable) ── NWPathMonitor / BGAppRefresh│
└─────────────────────────────────────────┘            └─────────────────────────────┘
```

## Estructura

```text
HealthTracker/
  App/            Punto de entrada, raíz de composición (AppEnvironment), navegación
  Core/
    DesignSystem/ Tema, componentes y formateadores
    Persistence/  SchemaV1, plan de migración, contenedor, semillas
    Networking/   API de sincronización, modelos de red, Keychain, JSONValue
    Sync/         Outbox, payloads, SyncStore, SyncEngine, SyncCoordinator, backoff
    Utilities/    UUID v5, Decimal, fechas, validación
  Domain/
    Models/       Modelos @Model y enumeraciones de dominio
    Repositories/ Protocolos e implementaciones SwiftData
    Services/     Lógica pura: recomendación, progreso, medidas domésticas
  Features/       ProfileSelection, Home, Training, Diet, Progress, Settings
  Resources/      Seed/training.json, Seed/diet.json, Localizable.xcstrings, Assets
  Tests/          Pruebas unitarias (Swift Testing)
  UITests/        Pruebas de interfaz (XCTest)
backend/          Worker, migraciones D1 y pruebas Vitest
docs/             Este documento, SYNC.md y DECISIONS.md
```

## Capas

- **Features.** Vistas SwiftUI y modelos de vista `@Observable @MainActor`. Leen de los repositorios al aparecer y cuando cambia `SyncCoordinator.dataVersion`. Nunca esperan a la red.
- **Repositorios.** Los protocolos (`TrainingRepository`, `MetricsRepository`, …) desacoplan las vistas de SwiftData. Las implementaciones validan rangos, escriben el cambio y su entrada de outbox en el mismo contexto, guardan y avisan a la sincronización.
- **Servicios.** Funciones puras y deterministas (`WorkoutRecommender`, `ProgressMath`, `ProgressCalculator`, `HouseholdMeasure`), cubiertas por pruebas unitarias.
- **Sincronización.** Se describe en [SYNC.md](SYNC.md).

## Concurrencia (Swift 6)

- La interfaz, los repositorios y `SyncStore` son `@MainActor` y comparten `ModelContainer.mainContext`.
- `SyncEngine` es una `actor`: protege el estado compartido (ciclo en curso, reintento pendiente) frente a disparadores concurrentes, y hace la red fuera del hilo principal. Salta al `MainActor` solo para leer o escribir en SwiftData.
- Entre actores solo viajan valores `Sendable` (`MutationRequest`, `PushResult`, `RemoteChange`, `JSONValue`).
- `NWPathMonitor` se expone como `AsyncStream<Bool>`; la tarea en segundo plano usa `.backgroundTask(.appRefresh)` de SwiftUI.

## Persistencia

- `SchemaV1` (un `VersionedSchema`) contiene todos los modelos anidados. `HealthTrackerMigrationPlan` lista los esquemas y sus etapas.
- **Cómo añadir una versión:** copia los modelos a `SchemaV2`, apunta los `typealias` a V2, añade `SchemaV2.self` a `schemas` y una `MigrationStage.lightweight` o `.custom` a `stages`. Las etapas personalizadas nunca deben borrar registros de usuario.
- Los registros de usuario llevan `createdAt`, `updatedAt`, `deletedAt` (borrado lógico) y `serverRevision`. Las consultas de la interfaz filtran `deletedAt == nil`.
- **Semillas:** `SeedImporter` compara `AppSettings.trainingSeedVersion` y `dietSeedVersion` con el `seedVersion` del JSON. Hace upsert por UUID determinista derivado de claves estables y archiva lo que ya no está. Cambiar el nombre de un ejercicio conserva su clave, su UUID y, por tanto, su histórico.

## Arranque

`HealthTrackerApp` crea `AppEnvironment.makeLive()`:

1. Abre el almacén: estándar, `UITests` aislado con `-ui-testing`, o en memoria si se ejecutan las pruebas unitarias.
2. Importa las semillas solo si cambió su versión (normalmente es una consulta).
3. Restaura el perfil seleccionado y muestra la pantalla de inicio o el selector.
4. `SyncCoordinator.start()` lanza la vigilancia de conectividad y un primer ciclo, sin bloquear.

Si el almacén no puede abrirse, la app muestra un error en lugar de cerrarse y no borra nada.

## Diseño

Fondo negro o blanco puro según el sistema, un único acento rojo y tipografía del sistema con variantes monoespaciadas para cifras y etiquetas. Las tarjetas llevan borde fino y esquinas de 14 pt. Las animaciones son de 0,2 s y se desactivan con Reducir movimiento. Hay feedback háptico ligero al completar una serie y de éxito al finalizar. Los controles miden al menos 44×44 pt, las filas de series pasan a disposición vertical con tamaños de accesibilidad y no hay anchos fijos.

## Backend

`src/router.ts` resuelve la ruta y aplica rate limiting por IP (hasheada), autenticación Bearer y rate limiting por dispositivo, y después llama al handler:

- `routes/groups.ts`: creación de grupos.
- `routes/pairing.ts`: emisión y canje de códigos.
- `routes/devices.ts`: listado y revocación.
- `routes/sync.ts`: push y pull.

`validation.ts` define el esquema estricto de cada entidad. `maintenance.ts` limpia códigos, resultados de idempotencia y contadores de rate limiting desde el cron diario.
