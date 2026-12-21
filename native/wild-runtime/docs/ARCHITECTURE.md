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
