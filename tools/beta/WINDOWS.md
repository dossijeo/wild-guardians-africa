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
$zip = "$work/dist/Wild-Guardians-Africa-Windows-x64.zip"
python tools/beta/smoke-windows.py $zip --native-build "$work/build"
```

Para probar el ZIP descargado, coloca a su lado el archivo `.zip.sha256` de la misma ejecución o indica la huella con `--sha256`. Ejecuta solo paquetes procedentes de una compilación de confianza. El script comprueba la huella y el inventario antes de extraer a un directorio temporal con perfil propio. Prueba el arranque, la entrada, el jardín y el salto de la introducción con audio simulado. Si indicas con `--native-build` el directorio de compilación de la misma versión, también genera dos guardados de cosecha con el motor nativo y comprueba la reanudación a ambos lados del primer contacto. No requiere perfiles o guardados del jugador.

Para comprobar el sonido y los controles manualmente, extrae el ZIP, arranca el juego, crea una partida, guarda y prueba **Continuar** tras cerrar y volver a abrir.

El flujo manual `native-beta.yml` usa [checkout parcial](https://github.com/actions/checkout/blob/v4/src/git-source-provider.ts) para excluir el historial y los informes. La compilación WebGPU reutiliza los recursos recién generados en Windows. Los dos ZIP se entregan como [archivos individuales](https://github.com/actions/upload-artifact/blob/v7/README.md) durante siete días. El flujo no firma, publica ni despliega el juego.

## Instalador por usuario

Después de compilar el ZIP, desde la raíz de la revisión usa Python 3.12 o posterior en Windows x64. La prueba crea un registro temporal aislado y accesos en un directorio temporal. El paquete de entrega instala el mismo inventario del ZIP en la carpeta de programas de la cuenta.

```powershell
$archive = "$work/dist/Wild-Guardians-Africa-Windows-x64.zip"
python -B tools/beta/test_windows_installer.py --source $archive
python -B tools/beta/windows_installer.py $archive "$work/dist"
```

Ambas herramientas admiten `--nsis-zip` para reutilizar la descarga oficial de NSIS 3.13 y verifican su SHA-256. El ejecutable de juego debe ser PE x64 con subsistema gráfico. El instalador comprueba que las diez imágenes de icono estén presentes tanto en el juego como en el Setup. La prueba revisa también el desinstalador.

Los dibujos originales residen en los recursos vectoriales de Android. Si cambian, ejecuta `node tools/beta/launcher-icon.cjs` en la raíz con las dependencias de Node instaladas. Revisa y guarda en el mismo commit el ICO de Windows y el PNG de ficha de Google Play. Con `--check` se compara la exportación sin escribir. Las aplicaciones Android conservan su icono adaptativo.
