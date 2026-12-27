# Wild Virtual Geometry

El módulo C++17 construye jerarquías de triángulos y comparte los rangos de selección, la distribución del trabajo y los datos del shader entre SDL_GPU y WebGPU. La biblioteca de CPU funciona sin ventana, simulación ni dependencia de SDL. El host aporta los datos, los materiales y el artefacto compilado para el backend.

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

Las páginas agrupan índices y registros de meshlets que cambian juntos. Las raíces preceden a los refinamientos. Para herramientas sin GPU, `Hierarchy::residentPages` y `pack` operan sobre una jerarquía completa con índices de 32 bits. Durante la partida, `Directory` valida el orden de las dependencias y calcula el error pendiente y los bytes reales de cada prefijo. Si falta un hijo, su padre sigue dibujándose.

El lector común `wild::wgl::Directory` comprueba la cabecera WGL, los nombres, los rangos de vértices, índices e imágenes y las etiquetas de compresión. La lectura por rangos y la lectura en memoria usan las mismas reglas. En una página de transporte, el directorio y las fuentes de geometría deben terminar antes del primer registro WVG. En los laboratorios, la última palabra de la cabecera identifica el fondo.

`world_pack::Reader::initial` contrasta la firma de la malla, lee el directorio WVG1 o WVG2 y materializa el prefijo inicial. La decisión depende de si se puede reabrir la fuente. En una página transitoria se materializa la jerarquía completa antes de devolver la memoria del transporte. Cuando el ancho de índice ya coincide con el de la GPU, el lector valida los índices sobre el rango de entrada y transfiere los registros del directorio al lote. El adaptador debe consumir `indexData()` e `indexSize()` antes de liberar la página. Los registros WVG1 que requieren reducir el ancho conservan su propio bloque convertido. El navegador recibe esas páginas por tramos y aún carece de expulsión y recarga del detalle dentro de cada una. En un archivo que se puede reabrir se precargan las mallas de hasta 4 KiB y se conserva suficiente detalle inicial para los objetos que proyectan sombras.

`geometry/dispatch.h` prepara los lotes de selección en orden de dibujo. Cada lote usa el rango de la malla en el conjunto base o empieza en cero si dispone de su propio búfer de detalle. Los dos adaptadores usan los mismos controles de vista, desplazamiento y presupuesto, la misma división en grupos y el mismo cálculo de la posición de cada comando indirecto. WebGPU aporta además los tamaños de los búferes enlazados.

En `world-geometry-plan.h`, `prepareSelections` mantiene el orden de los sectores y los materiales cuando cambia la residencia. Incluye el desplazamiento del viento y de los pulsos en los límites de selección. Para grupos fijos, `prepareFixedPage` excluye mallas sin instancias y reúne en una sola operación los registros, el orden de los trabajos y los rangos de sombra. Ambos caminos calculan el error de sombra con la escala máxima del grupo. Los grupos que pueden cambiar conservan el seguimiento incremental de la región solar.

La preparación de cada sector pasa por `world-sector-plan.h`. En ambos destinos, `Meadow` aplica las máscaras y calcula los caminos antes de que `TerrainTopology` construya la jerarquía. Ambos destinos enlazan las mallas del bioma y preparan las celdas de hierba fuera del agua. El recorrido de cobertura visible de `world-visible-plan.h` alimenta el selector de objetos de cada adaptador. En el trabajo paralelo, cada tarea escribe en su región de vértices y sus propias celdas. La publicación une las celdas en orden de origen, aunque las tareas terminen en otro orden. Para sectores totalmente residentes, `ResidentGround` reúne las jerarquías con índices de 16 bits. Para sectores con detalle progresivo, `sector_plan::publish` prepara el directorio, los límites y la parte inicial de cada sector.

En SDL3, los sectores procedurales conservan el borde bloqueado y una copia de índices de 16 bits en CPU. El resto de índices se lee por intervalos desde los paquetes al solicitar detalle. WVG2 guarda índices de 16 bits en mallas de hasta 65 536 vértices y de 32 bits en el resto. Cada registro termina alineado a cuatro bytes. Los rangos cuentan elementos. El lector conserva la compatibilidad con WVG1, que siempre guarda índices de 32 bits. Los vértices y los directorios permanecen residentes.

La vista de cámara y los planos de recorte se calculan en `view.h` sin SDL. En `residency.h` se valida la estructura del directorio y se planifican los niveles de detalle según demanda y presupuesto. `page-reader.h` lee los bloques solicitados. El adaptador SDL de `stream.h` mantiene una sola sustitución en vuelo y publica el par de búferes de registros e índices después de enviar la copia. Si se descarta un detalle o falla su lectura, la geometría de base sigue disponible. El presupuesto mide datos de geometría, sin contar la memoria interna del controlador gráfico ni los recursos de otros sistemas.

La cámara y las sombras solicitan detalle por tamaño proyectado. `Residency` prioriza recursos visibles, da un margen del 15 % a los residentes y permite conservar durante 90 cuadros los que salen de vista o ya caben en la base si queda espacio libre. El margen restante permite evitar sustituciones solo para reducir una asignación o traer de una vez los refinamientos de recursos de hasta 64 KiB. Un único hilo prepara y envía la copia de un prefijo de sustitución cada vez. Al recogerla se comprueba de nuevo la demanda. No hay lectura de vuelta ni espera de GPU. Si falla la lectura se conserva la base. El cierre de escena termina el hilo antes de destruir sus fuentes.

`WorldRenderer::geometryBudget` establece un límite lógico de 64 MiB por defecto. Incluye vértices, agua, índices, registros y las sustituciones completas, incluso su parte duplicada. El mínimo es la base fija. `geometryStats()` separa los bytes fijos, de detalle y reservados por una operación en curso. Un recorte puede dejar una operación pendiente de retirar. No se contabilizan texturas, instancias, actores, temporales de selección, transferencias ni liberaciones diferidas por el controlador. `trimGeometry()` expulsa el detalle y suspende nuevas peticiones tres segundos. La aplicación lo solicita desde el hilo de render tras recibir SDL_EVENT_LOW_MEMORY.

La lectura de paquetes se solapa con la preparación de los sectores. Cada tarea construye la vegetación y la jerarquía de su sector. Los resultados se reúnen en el orden de entrada. Antes de preparar las instancias de una celda, `View::intersects` permite descartar el conjunto completo si su esfera queda fuera del volumen de visión. El radio incluye los centros de las plantas, su escala máxima, todos los niveles de la malla y el margen de desplazamiento por viento. La GPU conserva la selección individual por error proyectado y visibilidad.

## Ejecución GPU

1. Crear el pipeline con el binario de `../shaders/geometry.hlsl` y el nombre de entrada del formato de destino. El código de la aplicación Windows usa DXBC directo de FXC. El target `wild-shaders-geometry` del proyecto de shaders usa SDL_shadercross y Tint para generar los demás artefactos desde la misma fuente.
2. Subir los registros de 64 bytes y, para instancias, la transformación de 32 bytes descrita en `selection.h`. Usar buffers con `COMPUTE_STORAGE_READ`. El buffer de transformaciones necesita además `GRAPHICS_STORAGE_READ` si se consulta en el vertex shader. Los lotes sin instancias se expresan en coordenadas mundiales.
3. Pasar una matriz columna mayor con profundidad de 0 a 1 y la focal vertical en píxeles. Llamar a `record` después de la subida y antes del pase gráfico. El selector recicla buffers para los argumentos y los índices de instancia. El límite temporal cubre una versión lógica de ambos buffers. SDL puede mantener copias en vuelo.
4. Vincular el buffer de índices del objeto y su material. En lotes instanciados se consume `instanceIndices()` como atributo uint32 con frecuencia de instancia. `draw` envía los comandos del lote. Al actualizar el mapa solar, `shadowCut` agrupa intervalos contiguos con una tolerancia de 0,65 texeles. La proyección ortográfica permite calcular el corte una vez por malla con la escala máxima del lote, incluyendo objetos fuera de cámara. Si una construcción necesita más páginas, se vuelve a proyectar cuando llegan.

La primera carga dibuja el mapa solar completo. Al cambiar una estructura se unen las huellas anteriores y actuales de los emisores modificados en coordenadas del mapa. Un cambio de corte o escala que afecte al lote amplía la zona a todas sus instancias. Dentro del rectángulo se repone la profundidad a 1 con `resetSunPS` y se vuelven a dibujar todos los emisores que lo solapen, incluidos los que permanecen inmóviles. El resto de la textura conserva la profundidad anterior. El cálculo de `ShadowProjection` presupone una luz ortográfica fija durante la vida de la escena. Un cambio de proyección requiere regenerar todas las huellas y el mapa.

Los grupos de trabajo escriben intervalos independientes, sin contador global, lectura de vuelta ni espera de CPU. Los argumentos de 20 bytes siguen [SDL_GPUIndexedIndirectDrawCommand](https://wiki.libsdl.org/SDL3/SDL_GPUIndexedIndirectDrawCommand). La compactación usa `first_instance` y atributos de instancia. No depende del valor de `SV_InstanceID`, del ancho de una wave ni de mesh shaders. Con Vulkan se debe mantener habilitado `drawIndirectFirstInstance` en la [creación del dispositivo](https://wiki.libsdl.org/SDL3/SDL_CreateGPUDeviceWithProperties). Las vinculaciones siguen las [convenciones de SDL para compute](https://wiki.libsdl.org/SDL3/SDL_CreateGPUComputePipeline).

El plan de escena de `world-geometry-plan.h` conserva la última selección utilizada por la luz. Un cambio de páginas por debajo del detalle solicitado invalida las huellas afectadas, tanto si llega una carga parcial como si se reduce el presupuesto. El aviso de memoria baja obliga a revisar el mapa antes del siguiente dibujo. Los cultivos reciben sombras y quedan fuera del mapa estático en ambas API para que su crecimiento no deje siluetas antiguas. La regla de selección está en `world-shadow-policy.h`.

## Validación

`wild-geometry-test` comprueba topología, orientación, error proyectado, cobertura de las esferas y presupuestos. `wild-world-geometry-pack-test` comprueba el empaquetado. `wild-geometry-gpu-test direct3d12 archivo.runtime.dxbc` y `wild-geometry-gpu-test vulkan archivo.spv` leen los comandos en una prueba aislada para verificar la selección, el descarte fuera de cámara, el orden estable y los lotes de tamaño irregular. También comprueban cargas asíncronas, expulsión bajo presupuesto, recorte, daño de páginas y cierre de escena. Para verificar la selección en el terreno real de campaña en WebGPU, consultar [la prueba del navegador](../webgpu/README.md#primera-superficie-de-campaña). La generación de MSL por sí sola no comprueba Metal.

## Pruebas de selección en otros backends

Generar primero el objetivo `wild-shaders-geometry` de `../shaders`. Las pruebas leen los resultados únicamente en el ejecutable o navegador de validación. Comprueban cambios de distancia, frustum, nueve comandos indexados, lotes pequeños y el último grupo parcial de 259 instancias.

- En macOS con SDL3 y Metal, configurar el módulo autónomo con `-DWILD_GEOMETRY_GPU=ON -DWILD_GEOMETRY_MSL=/ruta/geometry-selectCS.msl`, construir y ejecutar `ctest --test-dir build -R wild-geometry-metal-test --output-on-failure`. El ejecutable acepta también `metal /ruta/geometry-selectCS.msl`.
- En WebGPU, ejecutar `node webgpu-test.cjs /ruta/geometry-selectCS.wgsl /ruta/playwright-core msedge`. La prueba compila y despacha el selector generado por Tint en el adaptador del navegador. Registra el adaptador y la disponibilidad de `indirect-first-instance`, necesaria para consumir directamente los argumentos con primer índice de instancia distinto de cero. Verifica los datos del selector, sin cubrir el renderizado de la escena. Como último argumento opcional, pasar el directorio con los WGSL generados de `wild-shaders-world` para comprobar el borrado parcial de profundidad en una textura D32 de 64 × 64.
