# Compilar la beta sin publicar

[Índice de entrega](README.md)

## En GitHub Actions

1. Abre [Beta packages](https://github.com/dossijeo/wild-guardians-africa/actions/workflows/beta.yml) y selecciona **Run workflow** en `main` una vez que la candidata esté integrada. Comprueba el SHA que aparece en el resumen.
2. El trabajo `store` comprueba las huellas de las 18 capturas y guarda la carpeta `beta` en **Wild-Guardians-Africa-Fichas.zip**. El flujo llama a [native-beta.yml](../.github/workflows/native-beta.yml) en la misma revisión. Prepara los recursos y el ejecutable de Windows, comprueba los ficheros, construye el instalador y empaqueta el sitio jugable con el motor compilado a WebAssembly. La parte de Android vuelve a obtener los originales en un entorno limpio y emplea el ZIP de Windows del mismo trabajo como fuente de recursos comunes.
3. En Android se vuelven a generar las texturas ASTC, se validan los paquetes y se construye el AAB sin firma. El empaquetador comprueba el identificador de aplicación, el código, el nombre de versión, la apertura y los paquetes con el verificador de contenido y bundletool.
4. El trabajo de firma requiere una ejecución manual desde `main` en este repositorio. Usa el entorno protegido `android-upload`. El runner de firma no descarga el código del proyecto ni ejecuta Gradle. Comprueba la huella del AAB de entrada y la del certificado de subida antes de firmar con JDK 21. Verifica la firma en modo estricto y publica solo el AAB firmado como artefacto de Actions. No hay envío a Google Play, itch.io ni GitHub Releases.
5. Descarga los artefactos indicados en el índice. Compara los SHA-256 de los ZIP y el instalador con los ficheros de control de esa misma ejecución y el AAB con el resumen de firma. La identidad de la revisión y las pruebas de contenido importan al repetir una compilación. Los bytes pueden variar por rutas de construcción, finales de línea, herramientas de audio y firma.

Si necesitas solo las fichas, ejecuta [Store materials](https://github.com/dossijeo/wild-guardians-africa/actions/workflows/beta-store.yml) desde `main`. El trabajo valida las cuatro galerías y empaqueta los materiales sin compilar el juego ni acceder al entorno de firma.

## Verificar la descarga de Android

Desde la raíz del código de la misma versión, con JDK 21, ejecuta el [verificador de la clave de subida](../tools/beta/VerifyUpload.java). Sustituye la ruta por la de tu descarga.

```powershell
java tools/beta/VerifyUpload.java "$HOME/Downloads/Wild-Guardians-Africa-0.2.0-10.aab"
```

El control lee cada entrada y comprueba su firma con la huella pública del certificado de subida. También exige las dos arquitecturas y los 37 grupos de recursos. Funciona sin acceso al almacén de claves. Si falla, detén la subida y contrasta el SHA-256 del archivo con el resumen de la ejecución.

## Obtener las fuentes para ajustar la beta

Un clon parcial permite trabajar sin descargar todos los informes históricos. Esta selección incluye los recursos y las herramientas que usan los trabajos de compilación. Ejecuta los comandos en una carpeta nueva con Git instalado.

```powershell
git clone --filter=blob:none --single-branch --branch main --sparse https://github.com/dossijeo/wild-guardians-africa.git wild-guardians-beta
Set-Location wild-guardians-beta
git sparse-checkout set .github beta content/balance content/manifests licenses native public src tests/fixtures tools
git rev-parse HEAD
```

Antes de comparar una versión, contrasta la revisión con la de la descarga. Para trabajar en arte original, añade los directorios que necesites con `git sparse-checkout add`.

## Preparación local

[Windows, instalación y pruebas](../tools/beta/WINDOWS.md) · [WebGPU y servidor de prueba](../tools/beta/web.md) · [Runtime Android](../native/wild-runtime/android/README.md)

Para reconstruir Android desde el ZIP de la misma revisión, usa Windows x64, PowerShell 7.3 o posterior, Node 24, Python 3.13, JDK 21, Android SDK 37.2, build tools 37.0.0, NDK 29.0.14206865 y CMake 3.31.6 del SDK. Define `JAVA_HOME` y `ANDROID_HOME` y ejecuta desde la raíz en una carpeta de trabajo nueva.

```powershell
$work = Join-Path $env:TEMP ('wga-' + [guid]::NewGuid().ToString('N'))
./tools/beta/android-from-zip.ps1 -Work $work -Zip ./Wild-Guardians-Africa-Windows-x64.zip
```

El resultado es `build/unsigned.aab` dentro de esa carpeta. El script comprueba los hashes de SDL, DXC, Arm ASTC, Gradle, LLVM y bundletool. La ruta de distribución usa DXC para Vulkan. La vía SDL_shadercross sigue disponible para laboratorios compatibles.

### Firma local de contingencia

Solo el custodio de la clave de subida debe ejecutar esta parte con el JDK, fuera de las carpetas del repositorio. Introduce la contraseña en el diálogo de la herramienta. No la pongas en la línea de comandos. Usa el mismo alias y certificado en todas las actualizaciones.

```powershell
jarsigner -keystore upload.p12 -storetype PKCS12 -sigalg SHA256withRSA -digestalg SHA-256 -signedjar firma.aab unsigned.aab wild-guardians-upload
jarsigner -verify -strict -keystore upload.p12 -storetype PKCS12 firma.aab wild-guardians-upload
keytool -printcert -jarfile firma.aab
Get-FileHash -Algorithm SHA256 -LiteralPath firma.aab
```

Contrasta la huella del certificado con la de la [guía de Google Play](google-play/README.md). La clave de subida Android no sirve para acreditar un editor de Windows. Conserva una copia cifrada recuperable y su contraseña por separado. Los secretos de Actions no proporcionan un mecanismo para recuperar una clave perdida.

## Controles antes de etiquetar

- Probar instalación, reparación, actualización, accesos, arranque y desinstalación sobre un perfil aislado. Repetir el arranque en Windows con el ZIP descargado.
- Abrir el ZIP web en un servidor local con soporte de rangos. Comprobar menú, campaña, audio, controles, carga, guardado y reanudación. Validar también la presentación dentro de una página.
- Revisar en Android la descarga de recursos, primera siembra, contratación, microeventos, combate, cámara y restauración en dispositivo. Documentar la diferencia entre carga local y descarga desde la tienda.
- Confirmar que el SHA del candidato coincide con los trabajos de los tres destinos y que los enlaces apuntan a esa ejecución. No confundir las mediciones de una compilación instrumentada con las de distribución.
