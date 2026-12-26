# Impactos de campaña en C++ y WebAssembly

El proyecto compila las mismas bibliotecas de física y animación que la aplicación SDL3. La prueba toma el último estado ordinario de una bestia antes del contacto, la hora prevista del golpe y las alturas del mundo de una incursión real. A partir de ahí el módulo resuelve la caída y la recuperación con su propio reloj de paso fijo. El llamante suministra tiempo de simulación y un límite de pasos. Puede omitir todas las consultas de dibujo.

El adaptador del juego completo sigue pendiente. La posición que devuelve el módulo es una propuesta para navegación. La autoridad de campaña debe validar el desplazamiento, decidir la reacción a cada golpe, mantener la huella transitable, gestionar los guardados y confirmar la vuelta a la marcha. El juego instalado sigue usando el controlador anterior.

## Compilación y prueba

Desde `native/wild-runtime`, con Emscripten activado, Node para la prueba y un árbol de compilación nativo de Windows ya configurado. En este ejemplo `$native` es su ruta absoluta, `$json` es el directorio absoluto de `json.hpp` y `$wasm` es otro directorio de compilación. Se generan las cabeceras a partir de los recursos originales. Los archivos .mjs y .wasm resultantes se mantienen fuera del árbol de fuentes.

```powershell
cmake --build "$native" --config Release --target wild-live-guardian-test
emcmake cmake -S campaign-physics -B "$wasm" -G Ninja "-DCMAKE_BUILD_TYPE=Release" "-DWILD_JSON_DIR=$json" "-DWILD_GENERATED_DIR=$native"
cmake --build "$wasm"
$env:WG_EXPORT_CAMPAIGN_IMPACT = Join-Path ([System.IO.Path]::GetTempPath()) ("raid-" + [guid]::NewGuid() + ".json")
ctest --test-dir "$native" -C Release -R '^wild-live-guardian-test$' --output-on-failure
node campaign-physics/test.cjs "$wasm" "$native/motion-packs/Release" "$env:WG_EXPORT_CAMPAIGN_IMPACT"
Remove-Item Env:WG_EXPORT_CAMPAIGN_IMPACT
```

La exportación es opcional, rechaza sobrescrituras y se reserva al ejecutable de prueba. Incluye la posición final y la duración nativas solo como referencia para las comprobaciones del anfitrión. La prueba ejecuta dos ciclos con distintos presupuestos de pasos y frecuencias de lectura de la paleta. Comprueba el agotamiento del presupuesto, rechaza la repetición del mismo golpe y un reloj que retrocede, y comprueba que al reiniciar desaparezca la postura anterior.

## Interfaz experimental

- `wg_create` y `wg_destroy` delimitan la vida de un espacio de trabajo para un actor. `wg_reset` desocupa el actor y conserva recursos y terreno. El anfitrión debe mantener vivos los manejadores y usar solo direcciones devueltas por el módulo.
- `wg_tile` entrega memoria para 49 × 49 alturas de tipo float por sector, en orden de filas Z. El llamante las completa antes de avanzar. Se admiten hasta 256 sectores por espacio de trabajo. `wg_clear_boxes` y `wg_box` reemplazan los obstáculos de contacto entre pasos.
- `wg_input` reserva hasta 8192 bytes UTF-8 para una fila con el golpe. `wg_start` requiere que los recursos de la especie estén montados en `/motion`. La primera admisión de una especie lee sus datos de ese sistema de archivos. `wg_strike` acepta otro golpe sobre el mismo actor después de avanzar hasta el instante de confirmación.
- `wg_step` recibe tiempo absoluto en segundos y presupuesto en pasos. Devuelve −1 al rechazar la actualización, 0 si quedan pasos por procesar y 1 a 5 para caída, rodamiento, incorporación animada, incorporación genérica y fin. Si quedan pasos, repetir con el mismo tiempo hasta completar. El anfitrión conserva la decisión de liberar el actor.
- `wg_origin` devuelve una vista de tres double. La paleta es opcional. `wg_joints` indica el número de matrices 4 × 4 de float, por columnas, a partir de `wg_palette`. Las vistas se toman de la memoria del módulo, caducan al mutar el estado o crecer la memoria y quedan inaccesibles si hay pasos pendientes. No se envían huesos por JSON en cada actualización.
