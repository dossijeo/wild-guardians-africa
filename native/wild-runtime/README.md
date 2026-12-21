# Wild Guardians · Fase 1 nativa

Prototipo independiente para Windows x64. Crea una ventana SDL3 redimensionable y dibuja una sabana con SDL_GPU y Direct3D 12. El paisaje se calcula en un shader HLSL sobre un triángulo de pantalla completa. El programa solo acepta el controlador `direct3d12`.

Esta fase comprueba la presentación gráfica. Todavía no carga el mundo, las partidas, el tótem ni Wild UI. No inicia servidor, JavaScript o WebView2.

## Ejecutar

En el paquete portátil, mantén `wild-native.exe` y `SDL3.dll` juntos. Abre el ejecutable y redimensiona la ventana, minimízala y vuelve a abrirla. Pulsa Esc o usa el cierre de Windows para salir. La consola muestra el controlador y el adaptador comunicados por SDL.

Se necesita Windows x64 con Direct3D 12, un controlador compatible y el compilador de shaders del sistema (`D3DCompiler_47.dll`). No hay conmutación automática a otra API.

## Compilar

Usa CMake 3.21 o posterior, Ninja, un compilador C++17 y el SDK de SDL 3.4 para la misma arquitectura y familia de compilador. La prueba inicial utilizó [LLVM-MinGW UCRT x64](https://github.com/mstorsjo/llvm-mingw/releases/tag/20261215) y [SDL3-devel-3.4.22-mingw.tar.gz](https://github.com/libsdl-org/SDL/releases/tag/release-3.4.22). Para MSVC usa el paquete VC de SDL y las herramientas del SDK de Windows.

Desde la raíz del repositorio en PowerShell, con CMake, Ninja y el compilador en PATH, indica dónde descomprimiste el SDK. Ejemplo para LLVM-MinGW

```powershell
$sdk = 'C:\SDK\SDL3-3.4.22\x86_64-w64-mingw32'
cmake -S native/wild-runtime -B .cache/native-win -G Ninja -DCMAKE_CXX_COMPILER=clang++ -DCMAKE_BUILD_TYPE=Release "-DCMAKE_PREFIX_PATH=$sdk"
cmake --build .cache/native-win
ctest --test-dir .cache/native-win --output-on-failure -V
.\.cache\native-win\wild-native.exe
```

CMake copia la biblioteca dinámica de SDL junto al ejecutable. Ejecuta las pruebas en una sesión gráfica de Windows.

## Verificación

`wild-native.exe --smoke` abre la ventana y solicita un cambio de tamaño tras los primeros fotogramas. Exige que cambie el tamaño de la imagen de presentación y espera a que la GPU termine antes de indicar `smoke=ok`. Un fallo de inicialización, compilación de shaders o presentación produce un código de error. CTest impone un límite de 30 segundos.

El número de envíos contabiliza los comandos aceptados por SDL. La comprobación visual se hace por separado. El renderizado avanzado del juego y las demás plataformas quedan fuera de esta prueba.
