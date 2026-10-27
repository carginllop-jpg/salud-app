# Instalar y actualizar la app en tu iPhone sin Mac

Apple solo permite compilar apps de iPhone en macOS. Sin un Mac propio, el camino es este:

1. **GitHub Actions** compila la app en un Mac de GitHub y genera `Salud-N.ipa`.
2. Descargas la `.ipa` a tu PC con Windows.
3. **Sideloadly** (Windows) la firma con tu Apple ID y la instala en el iPhone por cable.

Cada vez que cambies la app repites los pasos 1 a 3. La nueva versión se instala **encima** de la anterior y conserva tus datos.

## Qué necesitas (una sola vez)

| Cosa | Para qué | Coste |
| --- | --- | --- |
| Cuenta de GitHub | Compilar en un Mac en la nube | Gratis. En un repositorio **privado**, el plan gratuito incluye un cupo mensual de minutos y los de macOS cuentan ×10. Una compilación tarda unos 5–10 minutos. |
| Apple ID | Firmar la app | Gratis: la app caduca a los **7 días** y hay que refrescarla. Con Apple Developer (99 €/año) dura 1 año. |
| Cable USB del iPhone | Instalar | — |
| [Sideloadly](https://sideloadly.io) para Windows | Firmar e instalar | Gratis |
| iTunes **e** iCloud descargados desde la web de Apple | Que Windows se comunique con el iPhone | Gratis. **No** sirven las versiones de Microsoft Store: si las tienes, desinstálalas primero. |

## 1. Subir el proyecto a GitHub (una sola vez)

Con Git y GitHub CLI instalados (`winget install --id Git.Git` y `winget install --id GitHub.cli`), en una terminal abierta en la carpeta `APP SALUD`:

```powershell
gh auth login                      # inicia sesión en GitHub desde el navegador
git init -b main
git add .
git commit -m "App Salud"
gh repo create salud-app --private --source . --push
```

El repositorio debe ser **privado**: contiene tu plan de dieta. Los PDF y la carpeta de Graphify están excluidos en `.gitignore` y no se suben.

El `push` lanza la compilación automáticamente. Puedes seguirla con `gh run watch` o en la pestaña **Actions** del repositorio.

## 2. Descargar la IPA al escritorio

Haz doble clic en **Actualizar app Salud**, el acceso directo del escritorio (ejecuta `scripts\actualizar-salud.ps1`):

1. Descarga la última versión en `Escritorio\Salud-iPhone\Salud-N.ipa`.
2. Abre esa carpeta con el archivo seleccionado.
3. Abre Sideloadly.

También puedes descargarla a mano: **Actions** → la última ejecución → *Artifacts* → `Salud-ipa` (llega en un zip; descomprímelo).

> El `.ipa` **no** se puede instalar enviándolo al iPhone (WhatsApp, AirDrop, Archivos): iOS solo ejecuta apps firmadas para tu dispositivo, y esa firma la pone Sideloadly al instalar por cable.

## 3. Instalar con Sideloadly

1. Conecta el iPhone por USB, desbloquéalo y pulsa **Confiar** en este ordenador.
2. Abre Sideloadly, arrastra `Salud-N.ipa` y escribe tu Apple ID.
3. En *Advanced options*:
   - Deja el **Bundle ID** tal cual (`dev.healthtracker.app`). Si Apple dice que no está disponible, pon uno propio (p. ej. `dev.healthtracker.app.tunombre`) y **usa siempre ese mismo**.
   - Activa **Auto Refresh**: el servicio de Sideloadly renovará la firma antes de que caduquen los 7 días cuando el iPhone esté conectado por cable o en la misma Wi-Fi que el PC.
4. Pulsa **Start**.
5. En el iPhone:
   - *Ajustes → General → VPN y gestión de dispositivos* → tu Apple ID → **Confiar**.
   - *Ajustes → Privacidad y seguridad → Modo de desarrollador* → activar. El iPhone se reinicia y te pide confirmación.
6. Abre **Salud**.

## Actualizar sin perder datos

Tus datos están en el iPhone, en el contenedor de la app. iOS los conserva al instalar una versión nueva **si se cumplen las tres condiciones**:

1. **Instala encima. Nunca borres la app.** Borrarla elimina sus datos.
2. **Usa el mismo Apple ID** en Sideloadly.
3. **Usa el mismo Bundle ID** cada vez.

Si la app caduca (pasan los 7 días sin refrescar), deja de abrirse, pero **los datos siguen ahí**: vuelve a instalar la última IPA encima y todo reaparece.

Para actualizar:

1. Sube el cambio con `git add .`, `git commit -m "Describe el cambio"` y `git push`. GitHub compila la nueva versión en unos minutos.
2. Haz doble clic en **Actualizar app Salud** en el escritorio.
3. Conecta el iPhone por cable, arrastra el `.ipa` a Sideloadly con el mismo Apple ID y pulsa **Start**.

### Reglas para quien modifique el código

- Los datos viven en SwiftData con un esquema versionado (`SchemaV1`):
  - **Añadir** un campo nuevo opcional o con valor por defecto es seguro.
  - **Renombrar, borrar o cambiar el tipo** de un campo guardado exige crear `SchemaV2` y una etapa de migración. Ver [ARCHITECTURE.md](ARCHITECTURE.md#persistencia).
- Si una migración fallara, la app muestra un aviso y **no borra nada**. Corrige la migración y vuelve a instalar.
- Las plantillas (`training.json`, `diet.json`) se pueden cambiar sin miedo: sube `seedVersion` y la app las actualiza sin tocar tu historial. Si cambias el nombre de un ejercicio, mantén su `key`.

### Copias de seguridad

- **Sincronización** (opcional): con el backend desplegado (ver README), tus registros quedan también en tu servidor y en el otro iPhone vinculado.
- **Copia del iPhone**: la copia de iCloud o de iTunes en Windows incluye los datos de las apps.

## Si la compilación falla

En **Actions**, abre la ejecución en rojo y descarga `build-log` o `unit-test-log`. Si tienes GitHub CLI, verás el error con:

```powershell
gh run view --log-failed
```
