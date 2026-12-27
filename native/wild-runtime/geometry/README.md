# Wild Virtual Geometry

El módulo C++17 construye jerarquías de triángulos y selecciona sus mallas visibles en SDL_GPU. La biblioteca de CPU funciona sin ventana, simulación ni dependencia de SDL. El host aporta los datos, los materiales y el artefacto compilado para el backend.

## Construcción

Desde este directorio se puede compilar y probar la biblioteca de CPU por separado.

```sh
cmake -S . -B build -DBUILD_TESTING=ON
cmake --build build
ctest --test-dir build --output-on-failure
```

Con `-DWILD_GEOMETRY_GPU=ON` se añade el selector y su ejecutable de prueba. Se necesita el paquete compartido SDL3 3.4. La aplicación Windows ya lo incluye. CMake descarga [meshoptimizer v1.3](https://github.com/zeux/meshoptimizer/tree/v1.3) con una suma SHA-256 fijada. Para compilar sin red se puede pasar `-DFETCHCONTENT_SOURCE_DIR_MESHOPTIMIZER=/ruta/a/meshoptimizer-1.3`. Debe incluir `demo/clusterlod.h`. El paquete del juego lleva la [licencia MIT](https://github.com/zeux/meshoptimizer/blob/v1.3/LICENSE.md) en `licenses/meshoptimizer.txt`.

## Datos y simplificación

Cada llamada a `build` recibe un grupo de triángulos con el mismo material, posiciones float3 e índices uint32. Los atributos ponderados siguen a la posición. Se pueden proteger discontinuidades de UV y bloquear vértices de borde. Se mantienen los vértices originales para que los materiales y las interpolaciones sigan usando la misma representación.

[clusterlod](https://github.com/zeux/meshoptimizer/blob/v1.3/demo/clusterlod.h) agrupa meshlets de hasta 128 triángulos, bloquea las fronteras entre grupos, simplifica y vuelve a particionar. El índice de cada grupo enlaza con las sustituciones de menor detalle. Los errores y las esferas que gobiernan las transiciones se comparten entre los dos lados de cada sustitución. La esfera que usa el frustum se ajusta por separado a los triángulos del meshlet.

Para un error absoluto `e`, escala máxima `s`, distancia a la esfera `d` y focal en píxeles `f`, se estima `e × s × f / max(d, 0.0001)`. Se dibuja un meshlet cuando su error cabe en la tolerancia y el de su sustitución la supera. Esta estimación depende de la cámara y de la resolución. No acota las diferencias de color de una textura con transparencia.

## Residencia

Las páginas agrupan los índices y registros que deben cambiar juntos. Las raíces van primero, seguidas de refinamientos en orden inverso de construcción. `residentPages` calcula cuántas caben en un presupuesto en bytes. El presupuesto excluye vértices y memoria temporal. `pack` genera una nueva tabla compacta y conserva la representación gruesa donde falta un refinamiento. Un presupuesto inferior al conjunto raíz produce un error. El host puede preparar el siguiente conjunto fuera del hilo de render y publicar la tabla junto con sus índices cuando termine la subida.

El adaptador WGL genera paquetes WVG1 durante el build. Contienen el directorio, las referencias a refinamientos y los datos de las páginas. El mundo precarga los paquetes de su bioma, aldea y objetos compartidos. El terreno se genera por sector con el contorno bloqueado. La subida incremental comparte el plan de recursos del renderizador. Actualmente se mantienen residentes todas las páginas del mundo cargado. La conexión del mundo al nuevo servicio de lectura queda pendiente.

La vista de cámara y los planos de recorte se calculan en `view.h` sin SDL. En `residency.h` se valida la estructura del directorio y se planifican los niveles de detalle según demanda y presupuesto. `page-reader.h` lee los bloques solicitados. El adaptador SDL de `stream.h` mantiene una sola sustitución en vuelo y publica el par de búferes de registros e índices después de enviar la copia. Si se descarta un detalle o falla su lectura, la geometría de base sigue disponible. El presupuesto mide datos de geometría, sin contar la memoria interna del controlador gráfico ni los recursos de otros sistemas.

Los índices del paquete y del cálculo de residencia se mantienen en uint32. Para subir una malla o el terreno completo con hasta 65 536 vértices, el adaptador valida y convierte sus índices a uint16. Alinea cada inicio de malla a cuatro bytes. El enlace de SDL usa desplazamientos en bytes y el formato elegido para esa malla, tanto en el pase solar como en el principal. Los comandos indirectos siguen contando elementos desde ese inicio.

La lectura de paquetes se solapa con la preparación de los sectores. Cada tarea construye la vegetación y la jerarquía de su sector. Los resultados se reúnen en el orden de entrada. Antes de preparar las instancias de una celda, `View::intersects` permite descartar el conjunto completo si su esfera queda fuera del volumen de visión. El radio incluye los centros de las plantas, su escala máxima, todos los niveles de la malla y el margen de desplazamiento por viento. La GPU conserva la selección individual por error proyectado y visibilidad.

## Ejecución GPU

1. Crear el pipeline con el binario de `../shaders/geometry.hlsl` y el nombre de entrada del formato de destino. El código de la aplicación Windows usa DXBC directo de FXC. El target `wild-shaders-geometry` del proyecto de shaders usa SDL_shadercross y Tint para generar los demás artefactos desde la misma fuente.
2. Subir los registros de 64 bytes y, para instancias, la transformación de 32 bytes descrita en `selection.h`. Usar buffers con `COMPUTE_STORAGE_READ`. El buffer de transformaciones necesita además `GRAPHICS_STORAGE_READ` si se consulta en el vertex shader. Los lotes sin instancias se expresan en coordenadas mundiales.
3. Pasar una matriz columna mayor con profundidad de 0 a 1 y la focal vertical en píxeles. Llamar a `record` después de la subida y antes del pase gráfico. El selector recicla buffers para los argumentos y los índices de instancia. El límite temporal cubre una versión lógica de ambos buffers. SDL puede mantener copias en vuelo.
4. Vincular el buffer de índices del objeto y su material. En lotes instanciados se consume `instanceIndices()` como atributo uint32 con frecuencia de instancia. `draw` envía los comandos del lote. La pasada de sombras puede reutilizar la porción inicial de índices originales para proyectar también objetos fuera de cámara.

Los grupos de trabajo escriben intervalos independientes, sin contador global, lectura de vuelta ni espera de CPU. Los argumentos de 20 bytes siguen [SDL_GPUIndexedIndirectDrawCommand](https://wiki.libsdl.org/SDL3/SDL_GPUIndexedIndirectDrawCommand). La compactación usa `first_instance` y atributos de instancia. No depende del valor de `SV_InstanceID`, del ancho de una wave ni de mesh shaders. Con Vulkan se debe mantener habilitado `drawIndirectFirstInstance` en la [creación del dispositivo](https://wiki.libsdl.org/SDL3/SDL_CreateGPUDeviceWithProperties). Las vinculaciones siguen las [convenciones de SDL para compute](https://wiki.libsdl.org/SDL3/SDL_CreateGPUComputePipeline).

## Validación

`wild-geometry-test` comprueba topología, orientación, error proyectado, cobertura de las esferas y presupuestos. `wild-world-geometry-pack-test` comprueba el empaquetado. `wild-geometry-gpu-test direct3d12 archivo.runtime.dxbc` y `wild-geometry-gpu-test vulkan archivo.spv` leen los comandos en una prueba aislada para verificar la selección, el descarte fuera de cámara, el orden estable y los lotes de tamaño irregular. La generación de MSL y WGSL no implica ejecución en Metal o WebGPU.

## Pruebas de selección en otros backends

Generar primero el objetivo `wild-shaders-geometry` de `../shaders`. Las pruebas leen los resultados únicamente en el ejecutable o navegador de validación. Comprueban cambios de distancia, frustum, nueve comandos indexados, lotes pequeños y el último grupo parcial de 259 instancias.

- En macOS con SDL3 y Metal, configurar el módulo autónomo con `-DWILD_GEOMETRY_GPU=ON -DWILD_GEOMETRY_MSL=/ruta/geometry-selectCS.msl`, construir y ejecutar `ctest --test-dir build -R wild-geometry-metal-test --output-on-failure`. El ejecutable acepta también `metal /ruta/geometry-selectCS.msl`.
- En WebGPU, ejecutar `node webgpu-test.cjs /ruta/geometry-selectCS.wgsl /ruta/playwright-core msedge`. La prueba compila y despacha el selector generado por Tint en el adaptador del navegador. Registra el adaptador y la disponibilidad de `indirect-first-instance`, necesaria para consumir directamente los argumentos con primer índice de instancia distinto de cero. Verifica los datos del selector, sin cubrir el renderizado de la escena.
