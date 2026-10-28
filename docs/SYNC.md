# Sincronización

La app es **local primero**: toda lectura y escritura va a SwiftData y la red solo replica. La sincronización es **eventual**, porque iOS no garantiza ejecución en segundo plano.

## Qué se sincroniza

| Entidad (`entity`) | Origen | Notas |
| --- | --- | --- |
| `workoutSession` | `WorkoutSession` | estado, fechas de inicio y fin |
| `exerciseLog` | `ExerciseLog` | id determinista (sesión + ejercicio), uso de alternativa |
| `setLog` | `SetLog` | id determinista (registro + nº de serie), peso como cadena decimal |
| `bodyMetric` | `BodyMetric` | id determinista (perfil + día) |
| `preferences` | `AppSettings` | solo `sealEquivalentKg`; id fijo `StableID.sharedPreferences` |

No se sincronizan las plantillas (van versionadas en la app), el perfil seleccionado ni la unidad de peso (son preferencias del dispositivo).

## Vinculación

1. El primer dispositivo llama a `POST /v1/groups` y recibe `groupId`, `deviceId` y un `token` aleatorio de 256 bits.
2. Desde Ajustes genera un código (`POST /v1/pairing-codes`): `XXXX-XXXX`, de un solo uso y válido 10 minutos.
3. El segundo dispositivo canjea el código (`POST /v1/pairing-codes/redeem`) y recibe **su propio** token.
4. El servidor guarda `SHA-256(token)` y `SHA-256(código)`. El iPhone guarda las credenciales en Keychain (`AfterFirstUnlockThisDeviceOnly`).
5. Cualquier dispositivo puede revocar a otro o a sí mismo (`DELETE /v1/devices/:id`). Un token revocado recibe `401` de inmediato.

Al vincularse, el cliente vacía la outbox, pone el cursor a 0 y reencola **todos** sus registros locales sin revisión. Lo que ya existía en el grupo con el mismo UUID genera un conflicto y gana la versión del servidor.

## API

Todas las rutas devuelven JSON con `cache-control: no-store`. Las autenticadas usan `Authorization: Bearer <token>`.

| Método | Ruta | Auth | Cuerpo | Respuesta |
| --- | --- | --- | --- | --- |
| GET | `/health` | no | — | `{status, version, time}` |
| POST | `/v1/groups` | no | `{deviceName}` | `201 {groupId, deviceId, token}` |
| POST | `/v1/pairing-codes` | sí | — | `201 {code, expiresAt}` |
| POST | `/v1/pairing-codes/redeem` | no | `{code, deviceName}` | `201 {groupId, deviceId, token}` |
| GET | `/v1/devices` | sí | — | `{devices:[{id,name,createdAt,lastSeenAt,revokedAt,current}]}` |
| DELETE | `/v1/devices/:id` | sí | — | `204` |
| POST | `/v1/sync/push` | sí | `{mutations:[…]}` | `{results:[…], serverTime}` |
| GET | `/v1/sync/pull?cursor=N&limit=M` | sí | — | `{changes:[…], nextCursor, hasMore, serverTime}` |

### Mutación

```json
{
  "idempotencyKey": "uuid",
  "entity": "setLog",
  "id": "uuid del registro",
  "baseRevision": 3,
  "deleted": false,
  "payload": { "...todos los campos de la entidad...": "..." }
}
```

- `baseRevision` es la última revisión del servidor que conocía el cliente, o `null` si el registro es nuevo.
- `deleted: true` es un tombstone. El payload sigue siendo obligatorio y se valida igual.
- El servidor valida estrictamente cada payload: claves exactas, UUID, fechas ISO 8601 en UTC, decimales como cadena y rangos (peso 0–1000 kg, repeticiones 0–100, RIR 0–10, peso corporal 20–400 kg, grasa 1–75 %, foca 1–5000 kg).

### Resultado por mutación

| `status` | Significado | Acción del cliente |
| --- | --- | --- |
| `applied` | escrito con `revision` y `cursor` nuevos | borra la entrada de la outbox y guarda `serverRevision` |
| `conflict` | `baseRevision` no coincide con la revisión actual | aplica `server` localmente, guarda una copia de diagnóstico (`SyncConflict`) y descarta las entradas pendientes de ese registro |
| `rejected` | payload inválido o `idempotencyKey` reutilizada para otro registro | guarda diagnóstico y descarta la entrada |

Repetir una `idempotencyKey` ya aplicada devuelve exactamente el mismo resultado `applied`, sin crear una revisión nueva.

### Pull

Devuelve el estado **actual** de cada registro modificado después de `cursor`, ordenado por cursor ascendente (por defecto 200 y como máximo 500 por página). `nextCursor` es el cursor del último cambio devuelto.

### Errores

`{"error": {"code": "...", "message": "..."}}` con códigos estables:

| HTTP | `code` |
| --- | --- |
| 400 | `invalid_json`, `invalid_request`, `invalid_pairing_code` |
| 401 | `unauthorized` (incluye `WWW-Authenticate: Bearer`) |
| 404 | `not_found` |
| 405 | `method_not_allowed` (incluye `Allow`) |
| 413 | `payload_too_large` (cuerpo > 512 KiB en push, > 4 KiB en el resto) |
| 415 | `unsupported_media_type` |
| 429 | `rate_limited` (incluye `Retry-After`) |
| 503 | `service_unavailable` (incluye `Retry-After`) |
| 500 | `internal_error` |

Límites: 100 mutaciones por push, 4 KiB por payload, 300 peticiones por minuto por IP, 120 por minuto por dispositivo, 10 grupos por hora por IP, 10 canjes cada 15 minutos por IP y 10 códigos por hora por dispositivo.

## Algoritmo del cliente

### Outbox

- Cada repositorio guarda el cambio de dominio y su entrada de outbox **en el mismo `save()`**.
- **Coalescencia:** mientras una entrada no se ha enviado (`sealedAt == nil`), los cambios siguientes del mismo registro sobrescriben su payload.
- **Sellado:** al enviarse por primera vez, la entrada fija su `baseRevision` y su payload. Los reintentos repiten exactamente esa mutación con la misma `idempotencyKey`. Los cambios posteriores crean una entrada nueva.
- Cada lote lleva como mucho **una entrada por registro**, la más antigua. Así la segunda entrada se sella después con la revisión que devolvió la primera.

### Ciclo

`SyncEngine.synchronize()` es de ejecución única: si llega otra petición durante un ciclo, se marca un reintento inmediato.

1. Push en lotes de 100 hasta vaciar la outbox (como máximo 20 rondas).
2. Pull paginado desde el cursor guardado (como máximo 50 páginas). Un cambio remoto se ignora si su revisión es ≤ la local o si el registro tiene cambios pendientes; en este último caso, el siguiente push detectará el conflicto.
3. Si algo cambió en local, `SyncCoordinator.dataVersion` aumenta y las pantallas recargan.

### Disparadores

| Disparador | Implementación |
| --- | --- |
| Abrir o volver a primer plano | `scenePhase == .active` → `appBecameActive()` |
| Después de guardar | `localChangeCommitted()` con debounce de 3 s |
| Recuperar la conectividad | `NWPathMonitor`: transición de sin red a con red |
| Segundo plano | `BGAppRefreshTask` (`dev.healthtracker.app.sync`), programada al pasar a segundo plano; iOS decide si se ejecuta y cuándo |

### Reintentos

Fallo n → espera `min(15 min, 5 s × 2^(n-1)) × aleatorio(0,5…1)`. Si el servidor envía `Retry-After`, se respeta como mínimo. Con un `401`, se espera el máximo. "Sincronizar ahora" en Ajustes ignora la espera.

### Estado visible

`Local` (sin vínculo o sin red, con los cambios guardados en el dispositivo), `Sincronizando`, `Sincronizado` y `Error de sincronización` (error del servidor). Nunca bloquea la captura de datos.

## App web

La app web (`webapp/`) usa la entidad `webRecord`, con payload `{store, key, data, updatedAt}`, donde `store` es `sessions`, `exerciseLogs`, `sets` o `metrics`. Un borrado se envía con `deleted: true` y `data: null`. El id es un UUID derivado de `store:key` con SHA-256. Los cambios locales esperan en el almacén IndexedDB `sync` hasta que el servicio los confirma. La web sincroniza:

- al abrirse;
- al volver a primer plano;
- al recuperar la conexión;
- 2 s después de cada cambio.

## Conflictos

El servidor resuelve con su **revisión**, no con la hora del dispositivo. Si dos dispositivos editan el mismo UUID, el primero en llegar crea la revisión N+1 y el segundo recibe `conflict` con ese estado. El cliente aplica el estado del servidor y guarda su versión local como `SyncConflict`, visible en el recuento de Ajustes → Estado técnico.

## Privacidad en logs

El Worker solo registra la ruta, el método, el estado HTTP y la duración. La app solo registra códigos de diagnóstico. Nunca se registran tokens, códigos, pesos ni grasa corporal.
