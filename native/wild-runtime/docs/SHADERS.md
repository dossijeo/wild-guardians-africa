# Compilación de shaders de Wild Renderer

La referencia visual es SDL3. Los seis archivos .hlsl de shaders/ contienen las únicas fuentes gráficas de mundo, tótem, interfaz, vórtice, jardín y laboratorios. El directorio generated del árbol de compilación solo contiene artefactos y se puede regenerar.

## Ejecutable de Windows

CMake construye wild-fxc en el equipo de compilación. La herramienta compila los 47 puntos de entrada HLSL con D3DCompileFromFile, perfiles 5.1 y optimización de nivel 3. El empaquetador genera una sola unidad de C++ con los contenedores DXBC alineados y una tabla por módulo y entrada. El juego entrega directamente el rango de bytes a SDL. La creación del pipeline en el dispositivo y la compilación interna del controlador gráfico pueden seguir teniendo coste.

La prueba de integrar los DXBC de SDL_shadercross terminó con HRESULT 0x80070057 al crear pipelines de menú, laboratorio y mundo, aunque se conservaron los registros en los cinco shaders desensamblados. Queda por aislar la incompatibilidad. Windows usa el compilador original fuera del proceso de juego. La matriz de traducción se mantiene separada para validar los demás destinos a partir de las mismas fuentes.

## Probar la cadena sin construir el juego

Desde native/wild-runtime con CMake 3.21 o posterior, Ninja, shadercross y tint en PATH se puede ejecutar lo siguiente.

```sh
cmake -G Ninja -S shaders -B build/shaders
cmake --build build/shaders --target wild-shaders
```

Para elegir una parte de la matriz se puede configurar con `-DWILD_SHADER_FORMATS="SPIRV;WGSL"` o compilar el objetivo `wild-shaders-world`. Con herramientas fuera de PATH, indicar `-DWILD_SHADERCROSS=...` y `-DWILD_TINT=...`. La opción `WILD_OFFLINE_SHADERS=ON` incorpora la matriz experimental a la compilación normal de Wild Runtime. El empaquetado DXBC para Windows siempre está activo. El proyecto de shaders independiente no requiere compilador C++, Node, recursos del juego ni dispositivo gráfico.

| Destino | Salida | Generación |
|---|---|---|
| Windows | .dxbc, .dxil | SDL_shadercross |
| Linux, Android | .spv | SDL_shadercross |
| macOS, iOS | .msl | SDL_shadercross |
| WebGPU | .wgsl | SDL_shadercross con eliminación de recursos inactivos a .web.spv y Tint |

WebGPU recibe el módulo mínimo de cada entrada para evitar colisiones de registros entre texturas y muestreadores inactivos. El control de compilación rechaza parejas grupo/enlace repetidas. El futuro adaptador debe respetar el layout resultante por entrada. El SPIR-V destinado a SDL se conserva por separado. Los derivados de pantalla deben evaluarse antes de descartar fragmentos para que las operaciones que necesitan píxeles vecinos ocurran en flujo uniforme.

## Validación del 26 de diciembre de 2026

En Windows se usaron SDL_shadercross 2397ead46a, SDL 3.4.22 y Tint de Dawn v20261225.195847. Se generaron las 47 entradas de vértice y fragmento en los cinco formatos, incluidos materiales, follaje, poses, deformación facial, agua y magia. Se revisó la estructura de los contenedores y los enlaces WGSL. Los intermedios web suman otros 47 SPIR-V.

Con el shader actualizado pasaron el render de los seis biomas, el jardín y la entrada al tutorial al omitir el vídeo. Se compararon 133 capturas D3D12 de personajes antes y después de reordenar los derivados. No se observaron diferencias RGB.

El ejecutable empaquetado con DXBC del compilador de Windows superó los controles de atmósfera, menú, entrada, biblioteca, jardín, apertura completa, omisión, mundo, transición al cielo e incursión. Las 133 capturas de personajes coincidieron con las de compilación en ejecución. La tabla de importaciones del EXE dejó de incluir d3dcompiler. No hay medición de ausencia de tirones en una campaña completa. La generación de MSL no incluye el compilador de Metal. Faltan pruebas de ejecución en dispositivos Apple, Android, Linux y WebGPU.
