# Beta para Windows x64

Descarga `Wild-Guardians-Africa-Windows-x64.zip`, extráelo completo y abre `wild-campaign-app.exe`.
El juego usa SDL3 y Direct3D 12. La campaña y la simulación se ejecutan en C++ dentro del propio proceso. Los datos del jugador se guardan bajo `%APPDATA%\Wild Guardians\Wild Native`, fuera de la carpeta de instalación. Para probar una versión nueva sin leer el perfil habitual, define `WG_NATIVE_PROFILE` con la ruta absoluta de una carpeta aparte antes de abrirla.

## Generar el ZIP

Usa Windows x64 con PowerShell 7.2 o posterior, Node 24 con npm, Python 3.13 y tar.exe de Windows. Desde una copia limpia del repositorio con los recursos de `public`, ejecuta lo siguiente.

```powershell
$work = Join-Path $env:TEMP ("wg-" + [guid]::NewGuid().ToString("N"))
./tools/beta/build-windows.ps1 -Work $work -Jobs 3
Get-FileHash "$work/dist/Wild-Guardians-Africa-Windows-x64.zip"
```

La primera compilación descarga CMake, Ninja, LLVM-MinGW, SDL3 y FFmpeg y comprueba sus huellas. Puedes indicar `-Downloads` para reutilizar los archivos comprimidos de esas cinco herramientas. CMake y npm verifican las demás dependencias. Se necesita acceso de red y una ubicación de trabajo nueva. El SDK de Windows, la salida de CMake y el paquete quedan en `sdk`, `build` y `dist` bajo esa ubicación.

El objetivo `wild-campaign-package` verifica el ejecutable, los bancos de actores y cada recurso WRS. La opción `WILD_WINDOWS_BETA` permite usar las preferencias de SDL. En los montajes de validación la opción sigue desactivada y la campaña exige un perfil aislado. El empaquetador comprueba el recibo del ejecutable, rechaza ficheros inesperados y omite el recibo y la carpeta de perfil del montaje. Escribe el ZIP en orden estable con fecha fija, vuelve a leer todos sus miembros, compara sus huellas con los originales y genera la suma SHA-256 del archivo. La reproducibilidad del ZIP corresponde a entradas idénticas y la misma versión de Python y zlib.

## Probar localmente

El script ejecuta controles de CTest y pruebas del empaquetador sin pantalla. Para el control gráfico usa una sesión de Windows con Direct3D 12 y el ZIP recién generado.

```powershell
Expand-Archive "$work/dist/Wild-Guardians-Africa-Windows-x64.zip" "$work/prueba"
$env:WG_NATIVE_PROFILE = "$work/perfil"
$env:SDL_AUDIO_DRIVER = 'dummy'
& "$work/prueba/wild-campaign-app.exe" --smoke
& "$work/prueba/wild-campaign-app.exe" --smoke-input
```

Comprueba que ambos procesos devuelven cero. Para revisar una partida real vuelve a habilitar el audio, arranca el juego, crea una partida, guarda y prueba **Continuar** tras cerrar y volver a abrir. Los controles de menú automáticos no validan por sí solos ese recorrido.

El flujo manual `native-beta.yml` usa [checkout parcial](https://github.com/actions/checkout/blob/v4/src/git-source-provider.ts) para excluir el historial y los informes. La compilación WebGPU reutiliza los recursos recién generados en Windows. Los dos ZIP se entregan como [archivos individuales](https://github.com/actions/upload-artifact/blob/v7/README.md) durante siete días. El flujo no firma, publica ni despliega el juego.
