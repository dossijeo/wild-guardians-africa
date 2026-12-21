# Wild Guardians · Tótem nativo

Fase 2 del prototipo para Windows x64. La escena muestra el santuario del menú sin botones ni rótulos. El programa presenta la geometría 3D del juego mediante SDL3, SDL_GPU y Direct3D 12. El ejecutable funciona sin WebView2, navegador, servidor, Node ni JavaScript.

## Abrir la escena

Descomprime el ZIP en una carpeta y ejecuta `wild-native.exe`. Mantén a su lado `SDL3.dll` y `wild-menu.wgn`. Se requiere un controlador de Windows compatible con D3D12 y la biblioteca del sistema `D3DCompiler_47.dll`. La consola indica el adaptador elegido y la geometría cargada.

| Control | Acción |
| --- | --- |
| ← y → | Girar la cámara alrededor del tótem |
| ↑ y ↓ | Cambiar la inclinación de la cámara |
| Rueda | Acercar y alejar la cámara |
| Espacio | Pausar o reanudar la animación |
| R | Recuperar el encuadre inicial |
| Esc o cierre de la ventana | Salir |

El modelo original es estático. La cámara, las luces y las luciérnagas dan movimiento a la escena. Las flechas y la rueda funcionan también con la animación en pausa. El paisaje del valle y el primer plano son las dos ilustraciones del menú. El suelo usa su textura original. Esta fase se limita a la presentación del santuario. No lee partidas, modifica perfiles ni inicia la simulación.

El renderizador usa un búfer de profundidad, texturas con mipmaps y sombreado propio. Combina el sol de atardecer, luz ambiental, iluminación de las puertas y fuego con 43 luciérnagas. Cuatro de ellas iluminan la superficie a su paso. La sombra de contacto se calcula sobre el suelo. El prototipo aún carece de sombras solares proyectadas y de antialiasing de geometría.

## Generar los recursos

CMake ejecuta `convert-assets.cjs` en la compilación. Lee `public/content/menu.json` y usa el GLB indicado por `totem`, junto con `public/menu/art/sanctuary-*`. El modelo de referencia tiene 147.931 vértices y 85.356 triángulos. La altura se normaliza a 10 unidades como en `src/ui/wild-ui/totem.js`.

El conversor admite el formato concreto del santuario del juego, una malla GLB 2.0 sin compresión, con una primitiva indexada, posiciones, normales y UV en coma flotante e índices de 32 bits. El paquete WGN2 v1 guarda los vértices intercalados, los índices y seis imágenes en RGBA8. Tres de ellas contienen el color base, las normales y los canales de oclusión, rugosidad y metalicidad. Los archivos generados quedan fuera de Git.

## Compilar y comprobar

Se necesitan CMake 3.21 o posterior, Ninja, un compilador C++17 de Windows x64, SDL3 3.4 compartida y Node con las dependencias del repositorio instaladas mediante `npm ci` para la conversión. Se han usado [LLVM-MinGW UCRT x64](https://github.com/mstorsjo/llvm-mingw/releases/tag/20261215) y [SDL3-devel-3.4.22-mingw.tar.gz](https://github.com/libsdl-org/SDL/releases/tag/release-3.4.22).

Desde la raíz del repositorio en PowerShell, con CMake, Ninja, Node y Clang en PATH, indica dónde descomprimiste el SDK. En un árbol parcial asigna a `$assets` la raíz del repositorio completo que contiene `public` y `node_modules`.

```powershell
$assets = $PWD.Path
$sdk = 'C:\SDK\SDL3-3.4.22\x86_64-w64-mingw32'
cmake -S native/wild-runtime -B .cache/native-win -G Ninja -DCMAKE_CXX_COMPILER=clang++ -DCMAKE_BUILD_TYPE=Release "-DCMAKE_PREFIX_PATH=$sdk" "-DWILD_ASSET_ROOT=$assets"
cmake --build .cache/native-win
ctest --test-dir .cache/native-win --output-on-failure -V
.\.cache\native-win\bin\Release\wild-native.exe
```

Ejecuta la prueba en una sesión gráfica de Windows. `wild-native.exe --smoke` comprueba la inicialización de Direct3D 12, la creación de los recursos, varios envíos de renderizado y un cambio de tamaño. El proceso termina tras esperar a la GPU. La inspección visual y la comprobación de los controles se realizan por separado.
