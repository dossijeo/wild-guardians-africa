# Wild Runtime · decisiones de arquitectura

Objetivo de Windows: mantener la iluminación actual, completar las funciones de Beta 3 y reducir memoria y tirones. SDL3 gestiona ventana, entrada y audio. SDL_GPU controla el dibujo en D3D12. Posponer un cambio de backend hasta demostrar un límite concreto.

## Estado de partida de la fase 11

- En `live-engine.mjs`, la autoridad JS/WASM vive en un proceso local con presentación desactivada. El cliente interpola estados confirmados. Ciertos cálculos de poses y física todavía usan Three en CPU.
- El bucle de ventana envía avances desde `live-world.h`. Hay una petición pendiente como máximo. El bucle recorta el tiempo del cuadro a 100 ms y limita el acumulador a 200 ms. Un bloqueo visual largo puede retrasar la lógica. Cerrar la vista también cierra la sesión.
- El terreno se genera fuera del hilo principal. `WorldView::poll` aún llama a la carga inicial de recursos gráficos en el hilo de ventana. Los actores llegan de forma asíncrona y el renderer conserva los modelos 15 s desde su último uso. Ahora mismo solo se prepara uno cada vez.
- Guardar copia, interpretar las publicaciones y abrir algunos sonidos pueden consumir tiempo del hilo principal.

## Destino y criterios de diseño

1. **Sesión autónoma.** Un solo propietario del reloj y del proceso. Entrada ordenada, tiempo monotónico, pausas explícitas y recuperación del renderer sin destruir la sesión. La velocidad se aplica una sola vez. No cambiar el integrador al mover el reloj.
2. **Publicaciones.** El adaptador publica estados confirmados y eventos ordenados. Se puede omitir una imagen. Nunca se descarta un gasto, impacto, aviso o resultado de orden porque la vista vaya retrasada.
3. **Presentación.** Cámara, interpolación, animación visual, voces y partículas consumen esos datos. Los cuerpos, alcances y duraciones relevantes para las reglas son datos de simulación. El motor puede ejecutarse sin dispositivo gráfico ni de audio.
4. **Recursos.** Separar lectura, preparación, transferencia por presupuesto y retirada segura. Una amenaza todavía sin modelo conserva una indicación útil. Eliminar recargas y copias evitables antes de ampliar precargas.
5. **Calidad.** Proteger nitidez del HUD, lectura de amenazas, efectos, siluetas y luz. Medir el coste de cada cambio con la misma cámara y el mismo guion. No perseguir igualdad píxel a píxel con la web.

La referencia de edición es `native/wild-runtime` en la rama nativa. Los recursos y el motor de campaña se toman de `WILD_ASSET_ROOT`. Registrar ambas revisiones al comparar ejecutables.

## Salida de Three.js en Windows y web

El objetivo es compartir el dibujo de Wild Runtime entre SDL_GPU sobre D3D12 en Windows y SDL_GPU sobre WebGPU en el navegador. Mantener el estilo visual de SDL3. La simulación publica estados confirmados y puede avanzar sin conocer el dispositivo, la residencia de texturas o la disponibilidad de un modelo.

1. Inventariar por separado los módulos retenidos por la partida, las herramientas de conversión y la aplicación web anterior. La compilación Windows de este lote incluye en `engine/campaign.cjs` los módulos de Three core, module, SkeletonUtils y el decodificador de Meshopt. Sustituir primero las funciones CPU necesarias para poses, esqueletos y física con pruebas frente a las referencias de juego, incluidos impactos, recuperación, guardado y reanudación. Conservar las reglas JS y WASM que ya funcionan. Verificar los dos paquetes finales mediante los metadatos de esbuild y sus archivos distribuidos.
2. Probar en una compilación aislada el backend experimental WebGPU de SDL con Emscripten. La rama de desarrollo de [SDL](https://github.com/libsdl-org/SDL/blob/main/CMakeLists.txt) incluye SDL_WEBGPU y la [API de formatos](https://wiki.libsdl.org/SDL3/SDL_GPUShaderFormat) marca WGSL desde 3.6. Windows sigue con SDL 3.4.22 y DXBC. Antes de cambiar el SDK principal, demostrar un cuadro con geometría texturizada, profundidad y HUD, redimensionado y recuperación. Medir también memoria y cadencia.
3. Llevar a compilación previa las variantes DXBC y WGSL de los shaders. Verificar bindings, espacios de color y muestreo. Cotejar el mismo escenario con vegetación, agua y un actor animado. Adaptar bucle web, entrega de recursos, persistencia, audio y comunicación con el motor mediante Worker. El navegador no puede lanzar el proceso local node.exe. Conservar el protocolo de órdenes y estados.
4. Sustituir la ruta web solo al comprobar que funcionan menú, carga, tutorial, partida, guardado y recuperación. Comparar consumo y tiempos en los mismos equipos. Para retirar Three también de la cadena de construcción, migrar después conversores y referencias que aún lo importan. Medir esa retirada por separado del ahorro durante el juego.

La extensión [sdl3webgpu de Élie Michel](https://github.com/eliemichel/sdl3webgpu/blob/4fa9d70935e41c075f664b231ee10a64262a8ac7/sdl3webgpu.c#L137-L153) sirve de base para probar la superficie web por separado. Su ruta Emscripten usa el selector `canvas`. Se compiló la unidad C sin cambios con emcc 3.1.64, -O2 y cabeceras SDL 3.4.22. El objeto wasm de 613 bytes exporta SDL_GetWGPUSurface y requiere SDL_GetWindowProperties y wgpuInstanceCreateSurface en el enlace. Queda probar el enlace y la presentación en navegador. Si SDL_GPU gestiona el lienzo, usar solo su superficie. La alternativa directa se ensaya aparte para evitar dos propietarios del mismo lienzo.

El paquete de reglas de esta compilación Windows coincide byte a byte con una segunda construcción en memoria. Esbuild atribuye 745 232 de 9 306 016 bytes a los cuatro módulos de la distribución Three, incluidos 26 424 bytes de Meshopt. Hay 32 módulos con código emitido e importaciones directas de ese paquete. Estas cifras miden código incluido. El ahorro de memoria y tiempo necesita medición independiente.
