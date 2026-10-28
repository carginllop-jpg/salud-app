# Decisiones

Registro de decisiones tomadas sin consulta y de ambigüedades de las fuentes. Cada entrada indica qué se decidió y por qué.

## Entorno y verificación

1. **Desarrollo desde Windows.** El código iOS (Swift 6, SwiftUI, SwiftData) y sus pruebas están escritos, pero **no se han compilado ni ejecutado**: `xcodebuild`, el simulador y la firma requieren macOS con Xcode. El backend sí se ha probado en Windows (Vitest + Miniflare con D1 real).
2. **Proyecto Xcode escrito a mano.** `HealthTracker.xcodeproj` usa carpetas sincronizadas (`PBXFileSystemSynchronizedRootGroup`, `objectVersion = 77`) y requiere **Xcode 16 o posterior**. Cualquier archivo que se añada a las carpetas entra en el target sin tocar el proyecto. Se validó su estructura y sus referencias con un parser propio, pero no se ha abierto en Xcode. `project.yml` permite regenerarlo con XcodeGen si fuera necesario.
3. **Sin dependencias externas en iOS.** Todo usa frameworks del sistema: SwiftUI, SwiftData, Swift Charts, Network, BackgroundTasks, Security y CryptoKit.
4. **Docker no incluido.** Wrangler/Miniflare ya ofrecen D1 local para desarrollo y pruebas, así que Docker no cubriría nada adicional.
5. **El paquete de pruebas de Cloudflare cambió de nombre.** `@cloudflare/vitest-pool-workers` está deprecado y se usa su sucesor, `@cloudflare/vitest-plugin`.
6. **Sin despliegue.** `wrangler whoami` indicó que no hay sesión de Cloudflare, así que no se ha desplegado nada. Los comandos exactos están en el README.

## Perfiles y planes

7. **CARLOS usa el plan de CRISTIAN.** Los PDF solo contienen un plan, identificado como de Cristian. No se inventa otro: ambos perfiles apuntan a las mismas plantillas mediante `UserProfile.trainingPlanKey` y `dietPlanKey`. Para asignar planes distintos en el futuro basta con añadir otra semilla con otra `planKey` y cambiar la clave del perfil.
8. **La selección de perfil es del dispositivo.** `AppSettings.selectedProfileID` no se sincroniza: dos teléfonos pueden tener abiertos perfiles distintos. Pulsar "Perfiles" (volver al selector) limpia la selección persistida, de modo que la siguiente apertura muestra el selector.
9. **Datos personales omitidos.** De `DIETA.pdf` no se transcribe el nombre del autor del plan, ni el logotipo del equipo de `ENTRENAMIENTO.pdf`. No son necesarios y son datos de terceros o de marca.

## Transcripción del entrenamiento (ambigüedades)

10. **La doble progresión es una regla general.** Aparece igual en las cuatro páginas ("1ª semana RIR 2" y "no subir carga hasta completar todas las series con el número alto de reps") y se modela como nota del plan, no como método de cada ejercicio.
11. **Rest-pause.** Solo se marca en ejercicios con una serie "1 REST PAUSE" explícita: Contractora, Remo Dorian máquina discos y Remo unilateral máquina (agarre neutro). Esa serie no tiene rango de repeticiones propio. Los bloques (10–12 + 3–5 + 3–5, con 15'' de descanso) se muestran en la explicación del método.
12. **Sentadilla búlgara.** Su fila tiene el color beige del rest-pause, pero sus series son `1×7–9, 2×9–12`, sin serie rest-pause. Como el PDF no lo deja claro, **no se le asigna método**.
13. **Jumpset (blanco) y SST.** Ambos métodos están explicados en el PDF. Ninguna fila es claramente blanca (Elevaciones unilaterales polea y Remo en T usan un azul más claro) y ninguna es roja, así que **no se asignan a ningún ejercicio**. La app lo indica en la pantalla Métodos.
14. **Parciales y RIR 0.** Femoral tumbado ("parciales al fallo") y Gemelo de pie ("parciales en estiramiento al fallo") guardan la nota literal y un método derivado de ese texto. En Cruces de polea sentado, "RIR 0 (fallo)" se guarda como RIR objetivo 0 en sus tres series.
15. **Cardio LISS.** "15 MIN" aparece en la fila de entrenamiento de las páginas 1 y 3, y está vacío en las páginas 2 y 4. Se interpreta como 15 min en días de entrenamiento, con la nota "después de las comidas (dentro del NEAT)".
16. **Grafías del PDF.** Se conservan "Elevaciones cruzifix", "Adductor en máquina" y "Curl Bayesian". "PRESSPLANO MC" se interpreta como "Press plano MC" (separación perdida en el OCR). MC = mancuernas y MP = multipower, según el contexto del documento.
17. **Grupos musculares (decisión de la app, no del PDF).** Son necesarios para MEJORA. Se asigna un grupo principal por ejercicio: pecho (presses, contractora, cruces), hombro (elevaciones, press militar, face pull y "cruzifix", que se interpreta como deltoide posterior), espalda (remos, jalones, pull over), bíceps, tríceps, cuádriceps (extensión, búlgara, prensa), femoral, aductores y gemelos.
18. **Mismo movimiento en varios días.** "Elevaciones laterales MC" aparece en los días 1 y 4 con rangos distintos. Cada aparición es una plantilla propia (los "últimos pesos" se calculan por plantilla, porque la progresión depende del rango), pero ambas comparten `movementKey`, de modo que la gráfica de fuerza las combina.

## Transcripción de la dieta (ambigüedades)

19. **"(si no comemos huevos)" en la grasa del desayuno.** El PDF pone la condición detrás de "10G AOVE" y detrás de "20G CREMA DE FRUTOS SECOS"; el aguacate (70 g) no la lleva. Se conserva así, por opción. El resumen del encargo solo la atribuía a la crema; manda el PDF.
20. **Alternativas compuestas.** "2 huevos + 100 g claras" es una única opción con dos componentes (`FoodOption.alternativeIndex` + `componentIndex`). "Media manzana o pera" no tiene gramos en el PDF y no se inventan: se muestra como cantidad doméstica.
21. **Arroz y pasta en crudo.** La nota general del PDF se muestra en las pautas y además junto a cada opción de arroz o pasta.
22. **Suplementación literal.** Se listan todos los momentos de la tabla, también los vacíos (con "—"), junto con el texto introductorio original. Ningún suplemento lleva "(*)", así que no se marca ninguno como opcional. La app no modifica ni recomienda nada.

## Equivalencias domésticas

23. Solo se definen donde la conversión es razonable y conocida; siempre se muestran con "≈" y junto a los gramos:
    - **AOVE:** 13,5 g por cucharada y 4,5 g por cucharadita (densidad ≈ 0,91 g/ml, con cucharada de 15 ml y cucharadita de 5 ml).
    - **Crema de frutos secos:** 16 g por cucharada y 5 g por cucharadita (referencia USDA para mantequilla de cacahuete: 32 g por 2 cucharadas).
    - **Sal fina:** 6 g por cucharadita (referencia USDA para sal de mesa).
    Carne, fruta, pan, cereales, arroz, pasta, avena y proteína en polvo **no** tienen conversión.

## Datos y persistencia

24. **Decimal en el almacenamiento.** Pesos, porcentajes y la equivalencia de foca se guardan como `Decimal`; en la red viajan como cadenas con punto decimal ("82.5"). En la interfaz se aceptan coma y punto, con un máximo de 2 decimales.
25. **Referencias por UUID en lugar de `@Relationship`.** Los registros guardan los UUID de sus padres (`profileID`, `sessionID`...). Así se simplifican los predicados, la sincronización (registros planos) y el borrado lógico, y se evitan problemas conocidos de las relaciones de SwiftData en iOS 17. Como contrapartida, el borrado en cascada es explícito (`deleteSession`).
26. **UUID deterministas (v5).** Se aplican a semillas, perfiles, `ExerciseLog` (sesión + ejercicio), `SetLog` (registro + número de serie) y `BodyMetric` (perfil + día). Dos dispositivos que crean el mismo registro lógico producen el mismo UUID: el servidor lo trata como un conflicto y gana su versión, en vez de duplicarlo.
27. **Esquema versionado.** Los modelos están anidados en `SchemaV1` y `HealthTrackerMigrationPlan` está listo para recibir más etapas. Una semilla nueva actualiza por clave y archiva lo que desaparece: nunca borra plantillas, para no romper el histórico.
28. **Recarga de semillas solo en DEBUG.** En Ajustes → Desarrollo. Llama al importador forzado, que no toca registros de usuario.
29. **La sincronización escribe en el contexto principal.** La red y la coordinación viven en la actor `SyncEngine`, fuera del hilo principal, pero `SyncStore` escribe en el contexto principal (`@MainActor`). En iOS 17, los cambios guardados desde un `@ModelActor` no siempre se reflejan en objetos ya cargados del contexto principal. Con este volumen de datos (cientos de registros), aplicar en el principal no afecta a la fluidez y evita estados obsoletos en pantalla.
30. **El borrador se reutiliza.** Abrir un día recupera la sesión en curso de ese perfil y día. Si aún no tiene datos, se actualiza su fecha de inicio.
31. **Finalizar exige al menos una serie completada, y toda serie completada necesita peso y repeticiones.** El peso 0 es válido (peso corporal). Una sesión completada se puede corregir desde el historial y mantiene su `finishedAt` original, así que la recomendación no cambia.
32. **Alternativa por dolor.** Usar la alternativa (p. ej., press plano máquina) se marca por sesión y ejercicio. Los "últimos pesos" y la gráfica de fuerza no mezclan la alternativa con el ejercicio original.

## MEJORA

33. **e1RM.** Se usa Epley, `peso × (1 + reps/30)`, mostrado siempre como estimación. Se excluyen las series rest-pause (sus repeticiones suman varios bloques) y las de alternativa por dolor. El volumen, en cambio, incluye todas las series completadas.
34. **Grupos musculares.** Solo se compara volumen semanal; nunca se suman pesos de ejercicios distintos como si fueran fuerza.
35. **Focas.** `sealEquivalentKg` vale 100 kg por defecto ("equivalencia recreativa"), admite de 1 a 5000 kg y se sincroniza entre dispositivos vinculados.
36. **Unidades.** Hay preferencia kg/lb por dispositivo; todo se almacena en kg.

## Backend

37. **Transacciones D1.** D1 no admite transacciones interactivas. Cada mutación se aplica con un `batch` atómico (incremento de cursor + escritura condicionada por revisión + resultado de idempotencia) y se reintenta si otra petición gana la carrera.
38. **Cursor por grupo.** Es monotónico y lo asigna el servidor. Puede tener huecos (una escritura que pierde la carrera consume un valor), lo que es inocuo.
39. **Rate limiting en D1** (ventana fija), con la IP hasheada y nunca en claro. Es suficiente para un grupo privado de dos personas, y es determinista y testeable.
40. **Códigos de vinculación.** Son 8 símbolos Crockford base32 (40 bits), de un solo uso y válidos 10 minutos, y se guardan hasheados. El canje está limitado a 10 intentos cada 15 minutos por cliente. Usado, caducado e incorrecto devuelven el mismo error, para no dar pistas.
41. **Retención.** Los resultados de idempotencia se guardan 30 días (cron diario). Los tombstones se conservan siempre para no romper cursores antiguos.
42. **Sin secretos de servidor.** Los tokens se generan en tiempo de ejecución y solo se guarda su SHA-256. `.dev.vars.example` solo contiene la versión.

## Interfaz y pruebas

43. **Catálogo de cadenas.** `Localizable.xcstrings` (idioma base: español) incluye los literales sin interpolación. Xcode añade las cadenas interpoladas al compilar (`SWIFT_EMIT_LOC_STRINGS`); mientras tanto, la clave ya es el texto en español.
44. **"Modo avión" en pruebas de UI.** XCUITest no puede activar el modo avión. Con `-ui-testing`, la app usa un almacén aislado, credenciales en memoria y sincronización de red desactivada, lo que ejercita el mismo camino sin conexión.
45. **Identificador de bundle.** `dev.healthtracker.app` es estable. Si Apple no lo acepta para tu Apple ID, Sideloadly permite fijar otro, que debe repetirse en cada instalación (ver [INSTALAR_EN_IPHONE.md](INSTALAR_EN_IPHONE.md)).
46. **Fallo al abrir el almacén.** Si SwiftData no puede abrir la base local, la app arranca con un almacén temporal en memoria y muestra un aviso, sin borrar nada. Solo si ni siquiera puede crear ese almacén en memoria se detiene con `preconditionFailure`, porque no hay forma razonable de continuar. Es el único punto de parada intencionado.

## Distribución

47. **Distribución sin Mac.** No hay Mac disponible, así que la app se compila en GitHub Actions (`macos-26`) como IPA sin firmar y se firma e instala desde Windows con Sideloadly. El número de build (`CURRENT_PROJECT_VERSION`) es el número de ejecución del flujo, de modo que cada IPA es identificable. TestFlight requeriría la cuenta de pago de Apple Developer y claves de App Store Connect, así que queda como alternativa futura.
48. **Conservación de datos entre versiones.** iOS mantiene el contenedor de datos al instalar encima mientras el Bundle ID y el equipo de firma (el Apple ID usado en Sideloadly) no cambien. Por eso el Bundle ID es estable, el almacén SwiftData usa la ubicación por defecto (`default.store` en Application Support) y las semillas nunca borran registros. Los PDF y `graphify-out/` se excluyen del repositorio porque contienen datos personales y no se necesitan para compilar.

## App web

49. **Nube para la app web con el mismo servicio.** La web usa el Worker existente con una entidad `webRecord` (`store`, `key`, `data`, `updatedAt`): cada sesión, ejercicio, serie o medición es un registro con su revisión, así que los borrados y los cambios incrementales funcionan igual que en la app nativa. El id del servicio es un UUID derivado con SHA-256 de `almacén:clave`. Si el mismo registro cambia en dos dispositivos, gana el `updatedAt` más reciente. El servicio solo comprueba la forma del sobre y el tamaño (4 KB); la web valida cada registro recibido con los mismos validadores de las copias de seguridad.
50. **Clave de recuperación = token del dispositivo.** La web no tiene llavero ni cuenta de usuario: al activar la nube se muestra el token (43 caracteres) para guardarlo en Notas o en un gestor de contraseñas. Pegarlo en otro móvil conecta con la misma copia y fusiona los datos. Quien tenga la clave accede a los datos, por eso nunca se registra. Ver la decisión 59.
51. **CORS restringido.** El Worker solo responde con `Access-Control-Allow-Origin` a `https://carginllop-jpg.github.io` (`ALLOWED_ORIGINS`). Las apps nativas no envían `Origin` y no se ven afectadas.
52. **Peso corporal semanal.** Una medición por semana (lunes a domingo): guardar otra en la misma semana sustituye a la anterior. El peso admitido es 70–90 kg y no puede variar más de 4 kg por semana respecto a la medición anterior o siguiente. Las copias de seguridad aceptan el rango antiguo (20–400 kg) para no rechazar datos ya guardados.
53. **Semana de ENTRENE.** Se muestran los dos días anteriores, hoy y los cuatro siguientes. Hoy lleva siempre el siguiente entrenamiento del ciclo (o el que está EN CURSO) aunque el plan marque descanso; los días siguientes continúan el ciclo con sus descansos.
54. **Añadidos del usuario a la dieta.** Kiwi (1) y plátano (medio) son alternativas de fruta, y la verdura de hoja verde lista opciones (espinaca, brócoli, judía verde, calabacín). Se añaden en el catálogo de la web (`withUserAdditions`) sin modificar `diet.json`, que comparte la app nativa.
55. **Cambios de fruta en el postre.** Los 70 g de frutos rojos (≈ 5 g de hidratos sin fibra, ≈ 30 kcal) se pueden cambiar por kiwi 40 g, sandía o melón 70 g (solo de junio a septiembre), manzana o pera 45 g o plátano 25 g. Las mismas frutas aparecen en desayuno y merienda con ración de ≈ 10 g de hidratos (manzana o pera 90 g, kiwi 75 g, plátano 55 g, sandía o melón 130 g). El postre solo se muestra en comida y cena. Se igualan en hidratos, no en fibra ni polifenoles, en los que los frutos rojos son difíciles de igualar; el plátano es el cambio menos equivalente (muy poca cantidad).
56. **Actualizaciones sin aviso.** El service worker nuevo se instala y activa solo (`skipWaiting`); la app abierta sigue con la versión ya cargada y la siguiente apertura usa la nueva, pidiendo siempre `index.html` a la red. Se quitó el aviso «Nueva versión disponible»: podía aparecer sin motivo en la primera visita y tapar la pantalla.
57. **Nombres de alimentos.** En la web, «Carne blanca / pescado blanco» se muestra como «Pechuga / Merluza» y «Carne roja / pescado azul» como «Ternera / Cerdo / Salmón» (`FOOD_RENAMES`), para que quepan en una línea. Los grupos de comida no llevan emoji; solo los alimentos.
58. **Barra de estado opaca.** La app instalada usa `apple-mobile-web-app-status-bar-style` `default` en lugar de `black-translucent`: con la translúcida el contenido pasaba por debajo de la barra de estado y iOS le ponía encima un fundido oscuro. Con la opaca, iOS deja `safe-area-inset-top` a 0 y el diseño no cambia.
59. **Ajustes mínimos.** Con la nube activada, Ajustes solo muestra el estado de la sincronización y la fecha de la última. Se quitaron el estado técnico, la exportación e importación de copias, «Sincronizar ahora», ver la clave de recuperación y «Desconectar»: la sincronización ya es automática. La clave de recuperación ya no se muestra en la app. Sin la nube activada, Ajustes sigue permitiendo activarla o recuperar con una clave.
60. **Series en la sesión.** Las repeticiones vienen puestas con el máximo de cada serie (15 en 12–15) y se anotan al poner el peso; se pueden cambiar. El peso de la sesión anterior se ve en su propia columna y, al pulsarlo, pasa a ser el de hoy (borde rojo). El peso no puede superar en más de un 15 % el máximo de ese ejercicio en la sesión anterior; al corregir una sesión antigua desde el historial, la referencia es la sesión anterior a ella.
61. **Orden y progreso de la sesión.** Junto al título se muestra el porcentaje de series del plan anotadas. Un ejercicio con todas sus series anotadas pasa al final, pero solo al salir de su tarjeta, para que no se mueva mientras se escribe.
62. **Hoja de la «i».** Muestra el GIF del ejercicio (con «Cargando imagen…» mientras se descarga), dos o tres claves de técnica (`EXERCISE_TIPS`), el método de intensidad, la nota del plan y la alternativa si duele. Los GIF no se descargan al instalar: cada uno se guarda en su propia caché la primera vez que se abre.
63. **Color de los detalles.** Se elige en Ajustes entre rojo (por defecto), naranja, amarillo, lima, verde, turquesa, azul, morado y rosa (`ACCENT_COLORS`). Cada uno tiene tono para modo claro y para oscuro, y su color de texto encima (`--on-accent`), para que se lea en los dos. Los colores de los grupos de comida no cambian.
64. **Hoja de la «i» solo con consejos.** Muestra el GIF y una lista de consejos: el método de intensidad, las notas de técnica del plan y las claves de `EXERCISE_TIPS`. No hay casillas ni sugerencias de usar otra máquina.
65. **Historial sin borrar.** Las sesiones terminadas se abren y se corrigen, pero no se pueden borrar desde la app.
66. **ENTRENE: hoy siempre resaltado.** La tarjeta de hoy lleva siempre el borde del color de los detalles; la etiqueta HOY solo sale si no tiene EN CURSO ni HECHO.
67. **Copia en la nube fija por app.** Cada app (Carlos y Cristian; Sergio) usa siempre la misma copia en la nube (`SYNC_GROUP_KEY` en `config.ts`). Al abrir la app, cada iPhone sube lo suyo y recupera lo de los demás sin hacer nada (`CloudSync.connect`), así que borrar la app o cambiar de iPhone no pierde datos. Un iPhone que tenía su propia copia pasa a la fija subiendo sus datos. Decisión del usuario, conociendo el riesgo: la clave va en la web pública, así que quien lea el código podría leer o cambiar esos datos. Las claves se dieron de alta directamente en D1 porque el servicio limita la creación de copias a 10 por hora y conexión, y cada intento cuenta; la de Carlos y Cristian reutiliza la copia que ya tenía el entreno del 28 de octubre. Ajustes solo muestra «✓ Al día · copia en la nube activada» y la fecha de la última sincronización. Las pruebas bloquean el servicio real en todo el contexto del navegador.
68. **Icono.** Una mancuerna con estilo de emoji sobre fondo negro (Unicode no tiene emoji de mancuerna). iOS guarda el icono al añadir la app a la pantalla de inicio, así que para verlo hay que volver a añadirla.
