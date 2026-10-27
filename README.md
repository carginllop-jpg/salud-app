# Salud — entrenamiento, dieta y progreso

App nativa para iPhone (SwiftUI + SwiftData, iOS 17+) para dos perfiles, **CRISTIAN 🐀** y **CARLOS 🦭**. Permite registrar entrenamientos, consultar la dieta y analizar el progreso. Funciona sin cuenta y sin conexión. Opcionalmente sincroniza entre iPhones vinculados mediante un backend propio en Cloudflare Workers + D1.

- **ENTRENE:** plan de 4 días (PUSH, PULL, LEG, TORSO) transcrito de `ENTRENAMIENTO.pdf`, con día sugerido en ciclo 1→2→3→4→1, guardado automático, pesos anteriores por serie y edición del historial.
- **COMIDA:** las 4 comidas de `DIETA.pdf` con cantidades y alternativas, hidratación, postre, suplementación y pautas tal como figuran en el plan.
- **MEJORA:** e1RM estimado por ejercicio, volumen por sesión y por grupo muscular, peso y grasa corporal, y conversión recreativa a focas.

Documentación: [**Instalar en el iPhone sin Mac**](docs/INSTALAR_EN_IPHONE.md) · [Arquitectura](docs/ARCHITECTURE.md) · [Sincronización](docs/SYNC.md) · [Decisiones y ambigüedades](docs/DECISIONS.md).

## Instalar sin Mac

La app se compila en un Mac de GitHub Actions ([`.github/workflows/ios.yml`](.github/workflows/ios.yml)). El flujo genera una IPA sin firmar, que se descarga al escritorio con `scripts\descargar-ipa.ps1` y se instala desde Windows con Sideloadly. Las actualizaciones se instalan encima y conservan los datos. Paso a paso: [docs/INSTALAR_EN_IPHONE.md](docs/INSTALAR_EN_IPHONE.md).

## Estado de verificación

| Parte | Estado |
| --- | --- |
| Backend (TypeScript, D1) | `npm test` (Vitest + Miniflare): 30/30 pruebas pasan. `tsc --noEmit` sin errores. `wrangler deploy --dry-run` empaqueta los entornos de producción y dev. Hecho en Windows. |
| App iOS | Código y pruebas escritos, **sin compilar todavía**. La primera compilación real ocurre en GitHub Actions (macOS 26 / Xcode 26) al subir el repositorio. |
| Despliegue | **No desplegado**: no había sesión de Cloudflare (`wrangler whoami`). |

## Requisitos

- **App:** macOS con Xcode 16 o posterior (Swift 6, SDK de iOS 18) y deployment target iOS 17.0.
- **Backend:** Node.js 20+ y una cuenta de Cloudflare (solo para desplegar).

## Estructura

```text
HealthTracker.xcodeproj   Proyecto Xcode (carpetas sincronizadas; se abre tal cual)
project.yml               Alternativa XcodeGen para regenerar el proyecto
HealthTracker/            Código de la app, recursos y pruebas (ver docs/ARCHITECTURE.md)
backend/                  Worker, migraciones D1 y pruebas
docs/                     Arquitectura, sincronización y decisiones
```

## App iOS

### Abrir y ejecutar

```bash
open HealthTracker.xcodeproj
```

Elige el scheme **HealthTracker** y un simulador (p. ej., iPhone 14 Pro) y pulsa Run. En el simulador no hace falta equipo de firma.

Si Xcode no abriera el proyecto incluido, regéneralo con XcodeGen (sobrescribe `HealthTracker.xcodeproj`):

```bash
brew install xcodegen
xcodegen generate
```

### Pruebas

```bash
# Unitarias (Swift Testing) y de interfaz (XCTest)
xcodebuild test \
  -project HealthTracker.xcodeproj \
  -scheme HealthTracker \
  -destination 'platform=iOS Simulator,name=iPhone 16 Pro'

# Revisión de tamaños: repetir con iPhone SE (3rd generation) y un Pro Max
xcodebuild test -project HealthTracker.xcodeproj -scheme HealthTracker \
  -destination 'platform=iOS Simulator,name=iPhone SE (3rd generation)' \
  -only-testing:HealthTrackerUITests
```

Las pruebas de interfaz arrancan la app con `-ui-testing`: almacén separado, credenciales en memoria y sin red.

### Firma e instalación en un iPhone

1. En el target **HealthTracker** → *Signing & Capabilities*, elige tu *Team*.
2. Cambia `PRODUCT_BUNDLE_IDENTIFIER` (`dev.healthtracker.app`) por uno tuyo, p. ej. `com.tunombre.salud`. Haz lo mismo con los targets de pruebas (`.tests` y `.uitests`).
3. *Background Modes → Background fetch* ya está declarado en `HealthTracker/Info.plist` (`UIBackgroundModes`). El identificador de la tarea es `dev.healthtracker.app.sync`; si cambias el bundle id no hace falta tocarlo.
4. Conecta el iPhone y pulsa Run. Para TestFlight: *Product → Archive*.

### Modo de desarrollo

En compilaciones **Debug**, Ajustes → Desarrollo → *Recargar semillas* reimporta `training.json` y `diet.json` sin tocar tus registros. No aparece en Release.

## Backend (Cloudflare Workers + D1)

### Desarrollo local

```bash
cd backend
npm install
cp wrangler.toml.example wrangler.toml      # rellena los database_id (ver "Configurar D1")
cp .dev.vars.example .dev.vars              # opcional; no contiene secretos
npm run db:migrate:local
npm run dev                                 # http://127.0.0.1:8787
```

Desde el simulador, introduce `http://127.0.0.1:8787` en Ajustes → Sincronización. HTTP solo se admite para `localhost`, `127.0.0.1` y `*.local`; en cualquier otro caso se exige HTTPS.

### Pruebas

```bash
cd backend
npm test          # Vitest dentro del runtime de Workers con D1 real (Miniflare)
npm run typecheck
```

Cubren la creación de grupos; los códigos de vinculación válidos, usados, caducados e incorrectos; los tokens inválidos y revocados; el push/pull idempotente; el cursor incremental y la paginación; la edición concurrente (conflictos); los tombstones; la validación de payloads y límites; el rate limiting; el aislamiento entre grupos; y el mantenimiento programado.

### Configurar D1

```bash
cd backend
npx wrangler login
npx wrangler d1 create health_tracker
npx wrangler d1 create health_tracker_dev
```

Copia cada `database_id` en `wrangler.toml` (`[[d1_databases]]` y `[[env.dev.d1_databases]]`). `wrangler.toml` está en `.gitignore`.

### Desplegar

```bash
cd backend
npm run db:migrate:dev      # migraciones en la base de datos dev (remota)
npm run deploy:dev          # despliega health-tracker-sync-dev
curl https://health-tracker-sync-dev.<tu-subdominio>.workers.dev/health

# Producción
npm run db:migrate:prod
npx wrangler deploy --env=""
```

El Worker no necesita secretos: los tokens de dispositivo se generan en el servidor y solo se guarda su hash.

### Vincular dos iPhones

1. iPhone A → Ajustes → Sincronización: introduce la URL del Worker y pulsa **Crear grupo nuevo**.
2. iPhone A → **Generar código de vinculación** (válido 10 minutos y de un solo uso).
3. iPhone B → la misma URL y el código → **Unirse con código**.
4. Revoca dispositivos en **Dispositivos vinculados**.

La sincronización es eventual: se ejecuta al abrir la app, tras guardar, al recuperar la red y cuando iOS concede tiempo en segundo plano. Con la app cerrada, iOS puede no ejecutarla nunca.

## Privacidad

Los datos viven en el iPhone. El servidor solo recibe los registros de entrenamiento, las métricas corporales y la equivalencia de foca de los dispositivos que vinculas, y solo los entrega a tokens de ese mismo grupo. Ni la app ni el servidor registran en logs tokens, códigos, pesos ni grasa corporal. La app muestra el plan original: no diagnostica ni hace recomendaciones médicas.
