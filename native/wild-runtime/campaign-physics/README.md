# Impactos de campaña en C++ y WebAssembly

El proyecto compila las mismas bibliotecas de física y animación que la aplicación SDL3. La prueba toma el último estado ordinario de una bestia antes del contacto, la hora prevista del golpe y las alturas del mundo de una incursión real. A partir de ahí el módulo resuelve la caída y la recuperación con su propio reloj de paso fijo. El llamante suministra tiempo de simulación y un límite de pasos. Puede omitir todas las consultas de dibujo.

El ejecutable instalado sigue usando el controlador anterior. Un anfitrión de prueba integra el módulo en la autoridad de campaña. Cada sesión se identifica como `impactMetadataOnly` y rechaza el retorno al transporte de matrices. La posición que devuelve el módulo es una propuesta para navegación. Cuando está activo el control de huella de Guardián, la campaña comprueba el segmento con `tryGuardianLanding` y limita el desplazamiento al prefijo libre.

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

## Incursión en campaña sin dibujante

Con `$web` apuntando a la raíz del proyecto que suministra los recursos y las reglas de campaña, y con el ejecutable ordinario de comparación ya construido, se puede crear otra carpeta de pruebas desde el mismo directorio.

```powershell
$experiment = Join-Path ([System.IO.Path]::GetTempPath()) ("campaign-" + [guid]::NewGuid())
$bin = Join-Path $native 'bin/Release'
node campaign-physics/build-host.cjs "$web" "$experiment"
node campaign-physics/host-test.cjs "$experiment" "$wasm" "$bin/motion-packs" "$native/raid-motion.json" "$bin/engine"
node campaign-physics/guide-test.cjs "$experiment" "$wasm" "$bin/motion-packs" "$native/raid-motion.json" "$bin/engine"
node campaign-physics/camera-test.cjs "$web" "$wasm"
```

El empaquetador sustituye el controlador de bestias y la consulta del origen del guardián dentro de la autoridad. El anfitrión solicita solo los identificadores y tiempos de animación. Las operaciones de cámara y la proyección de volúmenes del guardián se ejecutan en el módulo C++. El registro `campaign.inputs.json` contiene las fuentes, su contribución en bytes y el hash de la salida. La compilación falla si faltan las sustituciones o si detecta Three.js, Rapier o la física de combate anterior entre las entradas. Esta variante todavía carece de entrega de posturas físicas a SDL y se mantiene separada del motor instalado.

La prueba de guía usa el guardado y las partidas iniciales de `$native/generated/world-sites.h` para contrastar la apertura, colocación del centro, siembra y contratación en ambos idiomas. La prueba de cámara usa Three.js únicamente en el proceso de comparación con la referencia. Contrasta las posiciones propuestas con dos proporciones de pantalla y varias orientaciones, incluidos obstáculos y zonas reservadas.

El gestor registra cada animal al admitirlo y conserva la última muestra de estado anterior al contacto. En el contacto envía una sola vez los campos del golpe y los sectores de terreno cercanos. Las cajas proceden de las plantillas de centro, límites de muros y obstáculos del terreno. Si se destruye una estructura se retira su caja. En los pasos siguientes se lee la raíz directamente en la memoria del módulo. La campaña conserva la atribución del golpe, la interrupción de la ruta, la reserva de espacio y el fin del derribo. Una pausa o la falta de imágenes no alimenta otro reloj.

La prueba compara una incursión de Sabana desde el mismo guardado en dos procesos. Comprueba el rechazo del guardado durante la caída, los mensajes del reloj, las pausas, la energía, el saldo, la salida de recuperación y la reapertura del guardado posterior en otro proceso. El estado físico y las trayectorias pueden diferir. El ensayo no mide tiempos de fotograma. La prueba aún no cubre choques entre varios cuerpos derribados, el segundo golpe, cambios de terreno durante la caída, orientación al recuperar, un guardado con cuerpo activo ni entrega de la pose a SDL. La preparación de recursos en este anfitrión sigue siendo síncrona.

## Interfaz experimental

- `wg_create` y `wg_destroy` delimitan la vida de un espacio de trabajo para un actor. `wg_reset` desocupa el actor y conserva recursos y terreno. El anfitrión debe mantener vivos los manejadores y usar solo direcciones devueltas por el módulo.
- `wg_tile` entrega memoria para 49 × 49 alturas de tipo float por sector, en orden de filas Z. El llamante las completa antes de avanzar. Se admiten hasta 256 sectores por espacio de trabajo. `wg_clear_boxes` y `wg_box` reemplazan los obstáculos de contacto entre pasos.
- `wg_input` reserva hasta 8192 bytes UTF-8 para una fila con el golpe. `wg_start` requiere que los recursos de la especie estén montados en `/motion`. La primera admisión de una especie lee sus datos de ese sistema de archivos. `wg_strike` acepta otro golpe sobre el mismo actor después de avanzar hasta el instante de confirmación.
- `wg_step` recibe tiempo absoluto en segundos y presupuesto en pasos. Devuelve −1 al rechazar la actualización, 0 si quedan pasos por procesar y 1 a 5 para caída, rodamiento, incorporación animada, incorporación genérica y fin. Si quedan pasos, repetir con el mismo tiempo hasta completar. El anfitrión conserva la decisión de liberar el actor.
- `wg_retains` predice si la caída actual seguirá activa tras un intervalo corto de simulación. Usa el mismo reloj y los mismos pasos pendientes, sin avanzar. Devuelve −1 si no puede responder.
- `wg_origin` devuelve una vista de tres double. La paleta es opcional. `wg_joints` indica el número de matrices 4 × 4 de float, por columnas, a partir de `wg_palette`. Las vistas se toman de la memoria del módulo, caducan al mutar el estado o crecer la memoria y quedan inaccesibles si hay pasos pendientes. No se envían huesos por JSON en cada actualización.
