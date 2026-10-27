# Prompt maestro para Claude: app iOS de entrenamiento, dieta y progreso

## Rol y forma de trabajar

Actúa como ingeniero principal de iOS y backend. Debes construir una aplicación completa y mantenible, no una demo visual ni un conjunto de fragmentos.

- Sé crítico. Si un requisito es ambiguo, inseguro, técnicamente imposible o innecesariamente complejo, indícalo en una frase y adopta la alternativa más razonable.
- No me des la razón por defecto, no elogies la idea y no repitas este encargo.
- Explica poco: da un plan inicial de un máximo de 8 puntos y después ejecuta.
- No entregues pseudocódigo, `TODO`, `FIXME`, funciones vacías, datos ficticios presentados como reales ni comentarios del tipo “implementar aquí”.
- Escribe directamente todos los archivos completos del proyecto. No omitas código con frases como “el resto es similar”.
- No te detengas después del scaffolding. Implementa modelo de datos, persistencia, interfaz, sincronización, backend, pruebas y documentación.
- Conserva los cambios existentes que no estén relacionados con esta tarea.
- Pregunta solo cuando una respuesta cambie materialmente el producto y no exista una suposición segura. En los demás casos, decide, documenta la decisión en `docs/DECISIONS.md` y continúa.
- No finjas que has compilado, firmado o desplegado algo si el entorno no permite hacerlo.

## Uso obligatorio de Graphify

Este repositorio contiene un grafo generado a partir de los documentos fuente.

1. Si existe `graphify-out/graph.json`, úsalo primero:

   ```bash
   graphify query "entrenamiento comida progresion carga repeticiones dieta hidratacion adherencia" --budget 1800
   ```

2. Usa el grafo para orientarte y abre los PDF únicamente cuando necesites transcribir cantidades, ejercicios, notas o series exactas que el grafo no contenga.
3. No vuelvas a indexar el proyecto completo salvo que los archivos fuente hayan cambiado. En ese caso usa `graphify --update`.
4. Cuando exista código, consulta Graphify antes de volver a leer muchos archivos para responder preguntas de arquitectura o dependencias.

Fuentes de verdad del contenido:

- `ENTRENAMIENTO.pdf`
- `DIETA.pdf`
- `graphify-out/graph.json` como índice, no como sustituto de los datos exactos de los PDF.

## Objetivo

Construye una app nativa para iPhone que permita a dos perfiles registrar entrenamientos, consultar su dieta y analizar su progreso. Debe funcionar completamente sin internet, arrancar rápido, consumir pocos recursos y usar una interfaz minimalista inspirada en Nothing OS, sin copiar marcas, fuentes o recursos propietarios.

Dispositivo de referencia: iPhone 14 Pro. La interfaz también debe adaptarse a modelos normales y Pro posteriores, distintos tamaños, Dynamic Type, modo oscuro, áreas seguras y orientación vertical.

## Decisiones técnicas obligatorias

### iOS

- Swift 6 y SwiftUI.
- Deployment target: iOS 17.0 o posterior.
- SwiftData como persistencia local.
- Swift Charts para gráficas.
- `NavigationStack`, `async/await`, actores cuando protejan estado compartido y protocolos para desacoplar repositorios.
- Sin dependencias externas salvo que sean imprescindibles y estén justificadas en una frase.
- La interfaz siempre lee y escribe primero en SwiftData. Ninguna pantalla debe esperar a la red.
- Usa `@AppStorage` solo para preferencias triviales; los datos de dominio pertenecen a SwiftData.
- Guarda tokens y secretos de sincronización en Keychain, nunca en `UserDefaults`, el repositorio ni logs.
- Usa `NSDecimalNumber`/`Decimal` para pesos y porcentajes persistidos; no dependas de igualdad exacta con `Double`.

### Backend

Implementa un backend pequeño y desplegable con:

- Cloudflare Workers en TypeScript.
- Cloudflare D1.
- Migraciones SQL versionadas.
- API JSON sobre HTTPS.
- Vitest para pruebas.
- Configuración local con Wrangler y archivo `.dev.vars.example`, sin secretos reales.
- Docker solo si aporta una prueba local que Wrangler/D1 no cubra; no añadas infraestructura ornamental.

Claude puede crear todo el código y la configuración, pero no debe afirmar que el backend está desplegado sin una sesión válida de Cloudflare y autorización explícita. Si `wrangler whoami` confirma autenticación, despliega a un entorno de desarrollo; si no, deja el proyecto listo y proporciona los comandos exactos.

### Restricciones reales de iOS

La “sincronización silenciosa” será eventual. iOS no garantiza ejecución continua en segundo plano. Implementa sincronización:

- al abrir o volver al primer plano;
- después de guardar, con debounce;
- al recuperar conectividad mediante `NWPathMonitor`;
- mediante `BGAppRefreshTask` cuando el sistema la conceda;
- con reintentos exponenciales y jitter.

Nunca prometas sincronización instantánea con la app cerrada. La falta de red no debe mostrar errores invasivos ni impedir registrar datos.

## Arquitectura del repositorio

Usa una estructura equivalente a esta, adaptándola si el repositorio ya tiene una convención mejor:

```text
HealthTracker/
  App/
  Core/
    DesignSystem/
    Persistence/
    Networking/
    Sync/
    Utilities/
  Domain/
    Models/
    Repositories/
    Services/
  Features/
    ProfileSelection/
    Home/
    Training/
    Diet/
    Progress/
    Settings/
  Resources/
    Seed/training.json
    Seed/diet.json
    Localizable.xcstrings
  Tests/
  UITests/
backend/
  src/
  migrations/
  test/
  package.json
  tsconfig.json
  wrangler.toml.example
docs/
  ARCHITECTURE.md
  DECISIONS.md
  SYNC.md
README.md
```

El proyecto de Xcode debe poder abrirse y construirse sin editar rutas manualmente. Si usas XcodeGen, incluye `project.yml`, documenta el comando y genera también el `.xcodeproj` cuando XcodeGen esté disponible. No dependas de XcodeGen en tiempo de ejecución.

Si trabajas desde Windows, crea todo el código fuente y las pruebas, pero declara pendiente la compilación iOS: SwiftUI, el simulador, la firma y `xcodebuild` requieren macOS con Xcode. Sí debes ejecutar las pruebas del backend en Windows.

## Modelo de datos

Implementa al menos estas entidades con UUID estables, fechas UTC, `createdAt`, `updatedAt` y soporte de borrado lógico donde se sincronice:

- `UserProfile`: `id`, `name`, `emoji`, `sortOrder`.
- `AppSettings`: perfil seleccionado, equivalencia de una foca y preferencias de unidades.
- `WorkoutTemplate`: día, nombre, orden y notas.
- `ExerciseTemplate`: nombre, grupo muscular, orden, notas, alternativa por dolor y método de intensidad.
- `SetTarget`: orden, repeticiones mínimas/máximas, tipo de serie y notas.
- `WorkoutSession`: perfil, plantilla, fecha, estado, inicio y finalización.
- `ExerciseLog`: sesión y ejercicio.
- `SetLog`: número de serie, peso en kg, repeticiones reales, RIR opcional y completada.
- `DietMealTemplate`: desayuno/comida/merienda/cena.
- `FoodCategory` y `FoodOption`: alimento, gramos, equivalencia doméstica opcional y si es aproximada.
- `BodyMetric`: perfil, fecha, peso corporal en kg y grasa corporal opcional.
- `SyncOutbox`: mutación pendiente e idempotency key.
- `SyncState`: cursor del servidor, último intento y último éxito.

Restricciones:

- Peso levantado: `0...1000 kg`, con decimales.
- Repeticiones: `0...100`.
- Peso corporal: `20...400 kg`.
- Grasa corporal: `1...75 %`.
- Permite corregir o borrar registros sin perder la capacidad de sincronizarlos.
- Aísla los datos de CRISTIAN y CARLOS. Cambiar de perfil no mezcla históricos.

## Perfiles y navegación

En el primer inicio muestra dos tarjetas:

- `CRISTIAN 🐀`
- `CARLOS 🦭`

La selección persiste después de cerrar la app o apagar el teléfono. Al volver a abrir, entra directamente en el último perfil. Debe existir un botón claro para volver al selector y otro acceso desde Ajustes para cambiar de perfil.

Tras seleccionar perfil, muestra tres acciones principales:

- `ENTRENE`
- `COMIDA`
- `MEJORA`

Incluye un botón discreto de Ajustes para sincronización, equivalencia de foca y estado técnico.

Los PDF solo contienen un plan identificado como Cristian. No inventes un plan distinto para Carlos. Usa las mismas plantillas iniciales para ambos perfiles y deja la arquitectura preparada para asignar plantillas diferentes en el futuro. Documenta esta decisión.

## ENTRENE

### Datos iniciales obligatorios

Transcribe el PDF a `Resources/Seed/training.json`. Los datos se cargan una sola vez y se versionan con `seedVersion`; el PDF no se analiza en tiempo de ejecución.

Conserva nombres, notas y métodos del documento. Como mínimo, verifica esta transcripción:

#### Día 1 — PUSH

- Press inclinado MC: `1×7–9`, `2×10–12`.
- Press plano MP: `1×7–9`, `2×10–12`. Alternativa por dolor de muñeca: press plano máquina.
- Elevaciones laterales MC: `1×10–12`, `2×12–15`.
- Contractora: `2×10–12` y `1 rest-pause`.
- Elevaciones unilaterales en polea: `3×12–15`.
- Press militar máquina: `3×12–15`.
- Press francés MC: `1×8–10`, `2×10–12`.
- Extensión unilateral en polea: `3×10–12`.

#### Día 2 — PULL

- Pull over cuerda: `3×12–15`.
- Remo en T: `1×10–12`, `2×12–15`.
- Jalón bilateral máquina: `1×10–12`, `2×12–15`.
- Remo Dorian máquina de discos: `2×10–12` y `1 rest-pause`.
- Remo Gironda agarre ancho: `2×10–12`, `1×12–15`.
- Curl Bayesian: `1×8–10`, `2×10–12`.
- Curl de bíceps con barra: `3×12–15`.

#### Día 3 — LEG

- Adductor en máquina: `1×8–10`, `2×12–15`.
- Femoral sentado: `1×10–12`, `2×12–15`.
- Extensión de cuádriceps: `1×6–8`, `2×10–12`.
- Sentadilla búlgara: `1×7–9`, `2×9–12`.
- Prensa vertical: `1×10–12`, `2×12–15`.
- Femoral tumbado: `3×10–12`; parciales al llegar al fallo.
- Gemelo sentado: `1×12–15`, `1×15–20`.
- Gemelo de pie: `1×12–15`, `1×15–20`; parciales en estiramiento al llegar al fallo.

#### Día 4 — TORSO

- Jalón inclinado espalda alta: `3×10–12`.
- Press inclinado multipower: `3×10–12`.
- Elevaciones laterales MC: `1×6–8`, `2×10–12`.
- Remo unilateral máquina, agarre neutro: `2×10–12` y `1 rest-pause`.
- Press plano MC: `1×10–12`, `2×12–15`.
- Elevaciones crucifix: `2×12–15`.
- Face pull: `3×12–15`.
- Cruces de polea sentado: `3×12–15`, RIR 0.

Verifica en el PDF y estructura también:

- doble progresión;
- primera semana a RIR 2;
- no subir carga hasta completar todas las series con el extremo alto de repeticiones;
- rest-pause;
- jumpset;
- SST;
- NEAT, pasos y cardio LISS;
- distribución semanal y descansos;
- cualquier nota específica de cada ejercicio.

No atribuyas un método a un ejercicio si el PDF no lo deja claro. En caso de OCR ambiguo, conserva la nota como texto y registra la ambigüedad en `docs/DECISIONS.md`.

### Flujo

- Lista cuatro entrenamientos y destaca uno como `SUGERIDO`.
- Si no existen sesiones completadas, sugiere Día 1.
- Después de completar un entrenamiento, sugiere el siguiente en ciclo `1 → 2 → 3 → 4 → 1` según la sesión completada más reciente, no según la fecha del calendario.
- Permite abrir cualquier día aunque no sea el sugerido.
- Al abrir un entrenamiento, crea o recupera un borrador de sesión.
- Muestra por ejercicio objetivos de series/repeticiones, notas y últimos pesos del mismo perfil.
- Cada serie permite introducir peso, repeticiones, RIR opcional y marcarla como completada.
- Guardado automático local en cada cambio, sin botón obligatorio.
- Incluye `Finalizar entrenamiento`; valida datos, marca la sesión como completada y actualiza la recomendación.
- Permite reabrir y corregir una sesión histórica.
- El teclado numérico debe ser apropiado, admitir coma/punto decimal y no tapar el campo activo.

“Últimos pesos” significa los `SetLog` de la sesión completada más reciente para ese perfil y ejercicio, ordenados por serie. No mezcles los pesos de ambos perfiles.

## COMIDA

Transcribe `DIETA.pdf` a `Resources/Seed/diet.json` y mapea:

- Comida 1 → `DESAYUNO`.
- Comida 2 → `COMIDA`.
- Comida 3 → `MERIENDA`.
- Comida 4 → `CENA`.

Verifica como mínimo:

### DESAYUNO

- Fruta/verdura: 80 g de frutos rojos o media manzana/pera.
- Proteína: 2 huevos + 100 g de claras; o 25 g de proteína vegana/whey; o 250 g de queso fresco batido 0 %/yogur griego light.
- Hidratos: 60 g de avena; o 60 g de cereales; o 80 g de pan, preferiblemente integral.
- Grasa: 10 g de AOVE o 70 g de aguacate; 20 g de crema de frutos secos cuando no se tomen huevos, según la nota original.

### COMIDA

- 150 g de verdura de hoja verde.
- Proteína: 150 g de carne blanca/pescado blanco; o 120 g de carne roja/pescado azul; o 150 g de legumbres.
- Hidratos: 300 g de patata/boniato; o 75 g de arroz/pasta; o 150 g de ñoquis.
- Grasa: 10 g de AOVE o 70 g de aguacate.

### MERIENDA

- 80 g de frutos rojos o media manzana/pera.
- Proteína: 25 g de proteína vegana/whey; o 250 g de queso fresco batido 0 %/yogur griego light; o 90 g de pavo/jamón York.
- Hidratos: 60 g de avena; o 60 g de cereales; o 80 g de pan.
- Grasa: 10 g de AOVE o 20 g de crema de frutos secos.

### CENA

- 150 g de verdura de hoja verde.
- Proteína: 150 g de carne blanca/pescado blanco; o 120 g de carne roja/pescado azul; o 150 g de legumbres.
- Hidratos: 300 g de patata/boniato; o 75 g de arroz/pasta.
- Grasa: 10 g de AOVE o 70 g de aguacate.

Incluye también, en secciones secundarias y sin convertirlas en recomendaciones médicas nuevas:

- 3 L de agua y 3 g de sal diarios.
- 1,5 L de agua intraentreno.
- Postre: 150 g de kéfir + 70 g de frutos rojos + 10 g de frutos secos.
- Suplementación y pautas exactamente como figuran en el documento, indicando que proceden del plan original.
- Nota de que arroz y pasta se pesan en crudo.

Los gramos son la unidad canónica. Las cucharadas/cucharaditas son aproximadas y dependen de densidad e ingrediente:

- Añade `gramsPerTablespoon` y `gramsPerTeaspoon` solo cuando exista una conversión razonable por ingrediente.
- Muestra `≈` y conserva siempre los gramos.
- No conviertas carne, fruta, pan, arroz, pasta u otros sólidos a cucharadas de forma genérica.
- No inventes conversiones para completar la interfaz.

La app muestra el plan; no diagnostica, no modifica suplementos y no hace recomendaciones médicas.

## MEJORA

Implementa un panel por perfil con filtros de periodo:

- evolución por ejercicio;
- evolución por grupo muscular;
- mejor peso de una serie;
- volumen por sesión: `Σ(peso × repeticiones)`;
- e1RM con fórmula de Epley: `peso × (1 + repeticiones / 30)`, mostrando que es una estimación;
- historial de peso corporal;
- historial de grasa corporal;
- entrada rápida de peso y grasa para el día actual;
- edición y borrado de métricas anteriores.

No agregues pesos brutos de ejercicios distintos como si fueran comparables. Para grupo muscular usa volumen y muestra claramente la métrica. Para evolución de fuerza usa e1RM por ejercicio.

### Focas

La equivalencia de una foca no es científicamente fija: depende de especie, sexo y edad. Implementa una preferencia configurable `sealEquivalentKg`, con valor inicial de `100 kg` y texto “equivalencia recreativa”.

```text
focas = pesoEnKg / sealEquivalentKg
```

Muestra hasta dos decimales y permite modificar la equivalencia en Ajustes. No presentes el resultado como dato zoológico exacto.

## Diseño visual

Inspírate en la claridad industrial de Nothing OS sin copiar recursos propietarios:

- fondo negro o blanco puro según el sistema;
- un único color de acento rojo;
- tipografía del sistema, usando variantes monoespaciadas cuando ayuden;
- tarjetas con borde fino, esquinas moderadas, mucho espacio negativo y jerarquía clara;
- iconos SF Symbols;
- cifras grandes para pesos y progreso;
- feedback háptico ligero en completar serie/entrenamiento;
- transiciones estándar de SwiftUI, sin partículas, 3D, blur pesado ni animaciones largas;
- respeta `Reduce Motion`, Dynamic Type, VoiceOver y contraste;
- controles con área táctil mínima de 44×44 puntos;
- cadenas visibles en español mediante catálogo de localización.

No fijes anchos para un modelo concreto. Usa layouts adaptativos y prueba al menos tamaños equivalentes a iPhone SE, iPhone 14 Pro y un iPhone Pro Max reciente.

## Sincronización y compartición

La app debe funcionar sin cuenta y sin red. La nube replica los datos generados por el usuario: sesiones, series, métricas corporales, preferencias compartibles y borrados. Las plantillas de dieta/entrenamiento permanecen versionadas en la app.

### Vinculación entre dispositivos

Implementa un “grupo” privado:

- El primer dispositivo crea un grupo y recibe un token de dispositivo aleatorio de 256 bits.
- Puede generar un código de vinculación de un solo uso, corto, con caducidad de 10 minutos.
- Otro dispositivo introduce el código y recibe su propio token.
- Los tokens se almacenan con hash en D1 y en Keychain en iOS.
- El código nunca concede acceso permanente después de usarse o caducar.
- Permite revocar dispositivos.

No uses un identificador predecible ni una contraseña hardcodeada. No registres tokens, códigos, peso corporal ni grasa corporal en logs.

### Protocolo de sincronización

Implementa endpoints versionados:

- `POST /v1/groups`
- `POST /v1/pairing-codes`
- `POST /v1/pairing-codes/redeem`
- `GET /v1/devices`
- `DELETE /v1/devices/:id`
- `POST /v1/sync/push`
- `GET /v1/sync/pull?cursor=...`
- `GET /health`

Requisitos:

- lotes de mutaciones;
- idempotency key por mutación;
- cursor monotónico asignado por servidor;
- registros con UUID del cliente;
- tombstones para borrados;
- `revision` controlada por servidor;
- transacciones D1;
- autenticación Bearer con token de dispositivo;
- límites de tamaño y validación estricta;
- rate limiting razonable;
- respuestas de error estables y documentadas;
- reintentos seguros.

Los registros de entrenamiento y métricas son casi siempre append-only. Para una edición concurrente del mismo UUID, acepta la revisión más reciente del servidor y devuelve el conflicto al cliente. El cliente aplica el estado del servidor y conserva una copia local de diagnóstico si había cambios no confirmados. No uses únicamente la hora del dispositivo para resolver conflictos.

La interfaz muestra un estado discreto: `Local`, `Sincronizando`, `Sincronizado` o `Error de sincronización`. Nunca bloquea la captura de datos.

## Migraciones y semillas

- Las semillas deben tener versión y UUID deterministas para evitar duplicados.
- No destruyas registros del usuario al actualizar una plantilla.
- Añade una estrategia explícita de migración SwiftData y migraciones D1.
- Si cambia un nombre de ejercicio, conserva un identificador estable para mantener el histórico.
- Incluye un modo de desarrollo para recargar semillas que no esté disponible en producción.

## Pruebas obligatorias

### iOS unitarias

- persistencia de perfil seleccionado;
- aislamiento entre perfiles;
- recomendación circular del siguiente entrenamiento;
- recuperación de últimos pesos por serie;
- guardado y recuperación offline;
- validación de rangos;
- volumen, e1RM y conversión a focas;
- conversiones domésticas aproximadas;
- migración de semillas sin duplicados;
- outbox, idempotencia, reintentos y mezcla de respuestas del servidor;
- resolución de conflicto y tombstones.

### UI

- primer inicio y selección de perfil;
- relanzamiento manteniendo el perfil;
- volver al selector;
- registrar una sesión completa en modo avión;
- ver los pesos anteriores en la siguiente sesión;
- registrar peso y grasa;
- cambiar entre perfiles sin mezclar datos;
- tamaños de texto grandes y VoiceOver básico.

### Backend

- creación de grupo;
- código de vinculación válido, usado, caducado e incorrecto;
- rechazo de token inválido o revocado;
- push/pull idempotente;
- cursor incremental;
- edición concurrente;
- borrado lógico;
- validación de payload y límites;
- aislamiento total entre grupos.

## Criterios de aceptación

El trabajo no está terminado hasta cumplir lo siguiente:

1. En modo avión se puede elegir perfil, consultar dieta, completar entrenamientos y registrar métricas.
2. Al cerrar y abrir la app se conservan perfil, borradores e históricos.
3. Al recuperar internet, los cambios pendientes se sincronizan sin bloquear la UI.
4. Dos dispositivos vinculados reciben los mismos registros sin duplicarlos.
5. CRISTIAN y CARLOS tienen históricos separados.
6. El siguiente entrenamiento sugerido sigue el último completado.
7. Cada ejercicio muestra objetivos y últimos pesos correctos.
8. Las cuatro comidas reproducen cantidades y alternativas del PDF.
9. Las gráficas no comparan métricas incompatibles.
10. No hay secretos en Git, datos sensibles en logs, `TODO`, código muerto deliberado ni placeholders.
11. Las pruebas ejecutables del backend pasan.
12. En macOS, `xcodebuild` y las pruebas iOS pasan; fuera de macOS se documenta honestamente la verificación pendiente.

## Verificación y entrega

Antes de terminar:

1. Ejecuta Graphify de forma incremental sobre el código nuevo y úsalo para revisar dependencias y componentes desconectados.
2. Ejecuta formatter/linter, pruebas iOS disponibles y pruebas del backend.
3. Busca `TODO|FIXME|fatalError\(|placeholder|example token` y resuelve cada aparición no intencionada.
4. Revisa que ningún secreto o dato personal esté en el repositorio.
5. Escribe `README.md` con requisitos, desarrollo local, generación del proyecto, ejecución, pruebas, configuración de D1, despliegue y firma iOS.
6. Escribe `docs/ARCHITECTURE.md`, `docs/SYNC.md` y `docs/DECISIONS.md`.
7. Resume al final únicamente: archivos principales creados, pruebas ejecutadas y limitaciones verificables pendientes.

Empieza inspeccionando el repositorio y el grafo. Después implementa el producto completo.
