# Compilación de shaders de Wild Renderer

La referencia visual es SDL3. Los seis bloques HLSL de mundo, tótem, interfaz, vórtice, jardín y laboratorios son las fuentes editables. Cada bloque se extrae durante la generación de CMake. El directorio generated del árbol de compilación solo contiene artefactos y se puede regenerar.

## Probar la cadena sin construir el juego

Desde native/wild-runtime con CMake 3.21 o posterior, Ninja, shadercross y tint en PATH se puede ejecutar lo siguiente.

```sh
cmake -G Ninja -S shaders -B build/shaders
cmake --build build/shaders --target wild-shaders
```

Para elegir una parte de la matriz se puede configurar con `-DWILD_SHADER_FORMATS="SPIRV;WGSL"` o compilar el objetivo `wild-shaders-world`. Con herramientas fuera de PATH, indicar `-DWILD_SHADERCROSS=...` y `-DWILD_TINT=...`. La opción `WILD_OFFLINE_SHADERS=ON` incorpora los objetivos al build normal de Wild Runtime. El proyecto de shaders independiente no requiere compilador C++, Node, recursos del juego ni dispositivo gráfico.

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

El ejecutable D3D12 conserva por ahora D3DCompile sobre los mismos literales HLSL. Para sustituirlo hay que probar los layouts reales, la creación de pipelines y la imagen en cada backend. La generación de MSL no incluye el compilador de Metal ni acredita ejecución en dispositivos Apple. Tampoco se ha probado la ejecución de estos artefactos en Android, Linux o WebGPU.
