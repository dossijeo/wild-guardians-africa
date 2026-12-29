# Impactos de campaña en C++ y WebAssembly

Para preparar la [aplicación de Windows con campaña C++](#aplicación-de-windows-con-campaña-c), usa `wild-campaign-package`. Las instrucciones de comparación con V8 y Node se conservan para contrastar resultados con la versión anterior.

## Comparación local de la campaña anterior sin Node en ejecución

Con `WILD_CAMPAIGN_WASM_DIR`, `WILD_V8_ROOT`, `WILD_SHELL_TOOLS` y `WILD_SHELL_CAMPAIGN_DIR` configurados, la compilación predeterminada incluye `wild-campaign-app`. La comparación se prepara aparte con `wild-campaign-v8-comparison`. El objetivo explícito `wild-native` conserva la referencia anterior. `wild-legacy-control` compila además los controles que necesitan ese motor. CTest prepara estos controles cuando se selecciona una de sus pruebas. Las pruebas específicas de V8 pueden ejecutarse sin esa preparación. La carpeta de comparación se indica con `WILD_V8_COMPARISON_DIR` y debe ser distinta de la aplicación nativa.

El script `stage-app.cjs` exige seleccionar el anfitrión después de los cinco argumentos de entrada. Admite `--embedded <destino>`, `--embedded --preflight` y `--node-comparison <destino>`. La comprobación previa y la auditoría de la aplicación integrada verifican que el ejecutable importa `mini_racer.dll`. Una aplicación que lanza Node como proceso hijo también puede carecer de importaciones de Node. El análisis estático se complementa con la observación de procesos.

La etapa privada de V8 conserva `campaign.inputs.json` junto a `wild-rules.js`. Es un registro de la compilación local con rutas de origen. Se excluye del paquete final y de la etapa web. Las etapas antiguas sin registro o sin lista de importaciones deben regenerarse en una carpeta nueva. CMake permite reutilizar la carpeta cuando los archivos generados coinciden y el registro sigue validando las reglas. Un cambio de contenido exige indicar otra carpeta para conservar la anterior.

Tanto al crear la etapa como antes de copiar la aplicación integrada se contrasta el SHA-256 de las reglas con el manifiesto y con el registro de esbuild. Se exige que la salida carezca de importaciones externas, que estén presentes las sustituciones de física, origen y plataforma, y que el grafo excluya los módulos de Node, Three y el solver antiguo. Para repetir el control con un registro de confianza, ejecutar desde Wild Runtime `node tools/audit-host-sources.cjs <etapa> <etapa>/campaign.inputs.json`. El registro requiere una compilación de confianza. El hash vincula los bytes de las reglas, pero no autentica a quien generó el registro. Las cargas dinámicas y el proceso real se comprueban por separado. Node sigue siendo una herramienta de compilación.

Para comparar la variante con Node y la integrada, construir ambas desde las mismas fuentes. Ejecutar `tools/measure-night.ps1` en serie con el mismo guardado y una carpeta de destino distinta para cada ejecución. El control de Node se lanza desde `wild-native.exe` con su motor instalado. La candidata se lanza desde el paquete de validación con `mini_racer.dll`. En PowerShell 7, con rutas absolutas a los informes, ejecutar

```powershell
& ./tools/compare-nights.ps1 -Baseline "$CONTROL/summary.json" -Candidate "$MEASURE/summary.json" -CampaignWindow
```

La comparación exige los mismos bytes del guardado y la misma resolución. Mide los intervalos de la noche jugable y el pico observado de memoria privada de toda la ejecución. Para Node, la muestra del pico debe incluir el ejecutable y el hijo en el mismo sondeo. El muestreo puede omitir picos breves. El informe expresa el cambio de la candidata respecto al control. Con `-CampaignWindow` se leen los archivos `output.log` junto a los informes y se cotejan adaptador, backend, resolución, velocidad, día y hora de inicio y final. La duración real es entonces otra medida del rendimiento. El modo sin registros compara ventanas de tiempo real y rechaza diferencias superiores al mayor de 1 s y el 5 % del tiempo más largo.

Para contrastar la auditoría estática con el proceso real, definir `OBSERVE` como ruta absoluta a un directorio nuevo. La prueba `observe-host.ps1` lanza una noche con perfil independiente y audio simulado. Registra módulos e hijos directos en `observation.json` y exige que SDL3 y MiniRacer procedan de la carpeta de la aplicación. Falla si detecta Node o el ejecutable auxiliar de V8, si no puede inspeccionar el proceso o si la noche no termina. El muestreo puede omitir cargas breves y nietos. Mantener el informe en local porque contiene rutas del equipo. Medir tiempos de cuadro en una ejecución aparte.

El anfitrión local admite una sesión de campaña por entorno JavaScript. La aplicación proporciona lectura de recursos, creación de identificadores, el módulo espacial y una fábrica de física. La sesión acepta una orden a la vez, publica el protocolo WGP1 y libera los adaptadores al cerrar. Las reglas se empaquetan desde el mismo grafo que en el worker. La ruta de pruebas ejecuta las reglas en [d8, la consola de desarrollo de V8](https://v8.dev/docs/d8), con los dos módulos WASM. Sirve para localizar las dependencias de Node antes de cambiar el anfitrión de escritorio. El destino habitual de Windows todavía usa su proceso Node. La opción de validación con V8 se describe a continuación.

Partir de la raíz de Wild Runtime con las compilaciones de Emscripten y escritorio configuradas como para la prueba web. Usar rutas absolutas, una carpeta de herramientas externa y una salida local que aún no exista. La preparación requiere Node y npm. El control d8 y el anfitrión C++ comparten la dependencia de hash y la emulación de cancelación.

```powershell
cmake --build "$WASM" --target wild-campaign-shell
New-Item -ItemType Directory -Force "$TOOLS" | Out-Null
Copy-Item campaign-physics/shell/package*.json "$TOOLS"
npm ci --prefix "$TOOLS" --ignore-scripts --no-audit --no-fund
cmake -S . -B "$NATIVE" "-DWILD_CAMPAIGN_WASM_DIR=$WASM" "-DWILD_SHELL_TOOLS=$TOOLS" "-DWILD_SHELL_CAMPAIGN_DIR=$LOCAL"
cmake --build "$NATIVE" --target wild-shell-campaign
Push-Location "$LOCAL"
try {
  $result = & "$D8" check.js -- "$SAVE" ([Guid]::NewGuid().ToString())
  if ($LASTEXITCODE -ne 0 -or $result -notcontains 'WILD_LOCAL_OK') { throw 'Campaign check failed' }
  $result
} finally { Pop-Location }
```

Usar d8 para Windows x64 (probado con 16.2.85) con archivos de confianza. El identificador de prueba procede del sistema al lanzar el proceso. La prueba necesita una incursión guardada con objetivo válido para ataque. Comprueba los recibos, el impacto, el fin de la recuperación y el avance hasta la contratación de la mañana en la partida original y en una sesión nueva tras guardar. Exige tanto el código de salida como la marca final porque una promesa sin resolver puede dejar la consola sin trabajo pendiente.

## Aplicación de Windows con campaña C++

El objetivo `wild-campaign-package` prepara el ejecutable SDL3 de `wild-campaign-cpp` con NativeSession, los recursos de ejecución y un perfil de prueba vacío. El destino debe ser una ruta absoluta nueva. Sobre una compilación nativa configurada con los datos del juego, ejecuta desde Wild Runtime lo siguiente.

```powershell
cmake -S . -B "$NATIVE" "-DWILD_CAMPAIGN_APP_DIR=$APP"
cmake --build "$NATIVE" --target wild-campaign-preflight
cmake --build "$NATIVE" --target wild-campaign-package
```

El control previo comprueba la identificación del ejecutable, sus importaciones PE normales y diferidas, SDL3 y los archivos de movimiento. El empaquetador agrupa los recursos en WRS, verifica los miembros y emite `validation-stage.json` al final. El programa guarda en `private-profile` junto al ejecutable. Elige un destino distinto para cada ensayo. Node participa en la compilación. La aplicación ejecuta las reglas en C++ sin cargar un intérprete ni un módulo WASM.

## Comparación privada con V8

La opción privada de validación `WILD_V8_ROOT` enlaza el anfitrión C++ con la [API C de MiniRacer](https://github.com/bpcreech/PyMiniRacer/blob/v0.14.1/src/v8_py_frontend/exports.h) dentro de la aplicación. La campaña funciona sin lanzar Node ni otro proceso. El recolector de JavaScript y los dos módulos WASM siguen presentes. Los conversores, el empaquetado y parte de las pruebas siguen usando Node.

`LocalTransport` separa la ejecución de V8 del propietario de la sesión mediante un único hueco para la orden pendiente. El propietario conserva el reloj, las pausas, los recibos y la publicación de vistas sin depender del render. La generación de WGP1 continúa en JavaScript. El lector consume la memoria prestada del resultado sin pasar por entrada y salida estándar. Sigue copiando el JSON y los datos de poses a su almacenamiento. El cierre drena la orden admitida, libera la máquina virtual y permite crear un contexto nuevo. Una segunda campaña simultánea se rechaza. Hay un único inicio global de V8 con el mismo archivo ICU.

La ruta de consola `wild-v8` reutiliza esa biblioteca para contrastar guardados con los comprobadores de protocolo. No se distribuye con el juego. La prueba `wild-v8-session-test` crea dos contextos sucesivos y verifica que se rechazan tanto el solapamiento como las órdenes inválidas. `wild-v8-campaign-test` abre una incursión real, ataca, espera la recuperación, guarda, llega a la contratación y abre el guardado en un segundo contexto dentro del mismo proceso. Contrasta la identidad de sesión, el estado restaurado y el desenlace. Informa de los tiempos de cierre y de la memoria privada en Windows. `wild-v8-threaded-test` repite la partida con el transporte de la aplicación. Tras la segunda sesión envía otra orden de guardado y cierra sin recoger la respuesta. Comprueba que se ejecuta una sola vez. Reutiliza el mismo transporte y exige un nuevo identificador de sesión y el primer recibo para el guardado original. El tiempo de cierre incluye el trabajo de la orden pendiente. `wild-local-transport-test` comprueba la entrega, el fallo, la retirada y la reapertura del buzón.

En Windows x64, extraer el contenido de [mini_racer 0.14.1](https://pypi.org/project/mini-racer/0.14.1/) en una carpeta externa `$MR`. Archivo probado `mini_racer-0.14.1-py3-none-win_amd64.whl`, SHA256 `4abd58c62c9955988dbc0cbf5a798914334fe570d2b192f8890bec20135ab6d1`. CMake verifica la DLL y los datos ICU. Antes de emitir `validation-stage.json`, el empaquetador verifica además el archivo de licencia incluido, el registro de la rueda de Python, el ejecutable y los recursos de campaña. Rechaza los restos conocidos del anfitrión anterior. El comprobador permite revisar también paquetes previos sin el campo `host`. Las verificaciones de integridad no acreditan que estén cubiertas todas las licencias para distribución. Preparar el destino WASM y las herramientas externas con los comandos anteriores. Asignar rutas nuevas a `$LOCAL`, `$APP` y `$MEASURE` en cada empaquetado.

```powershell
cmake -S . -B "$NATIVE" "-DWILD_CAMPAIGN_WASM_DIR=$WASM" "-DWILD_SHELL_TOOLS=$TOOLS" "-DWILD_SHELL_CAMPAIGN_DIR=$LOCAL" "-DWILD_V8_ROOT=$MR" "-DWILD_V8_COMPARISON_DIR=$APP"
cmake --build "$NATIVE" --target wild-campaign-v8-comparison wild-v8 wild-v8-session-test wild-v8-campaign-test wild-local-transport-test wild-v8-repeat-test
ctest --test-dir "$NATIVE" -R "^wild-(v8-session|v8-campaign|v8-threaded|v8-repeat|audit-embedded|local-transport)-test$" --output-on-failure
node campaign-physics/verify-embedded.cjs "$APP" "$MR"
node campaign-physics/verify-embedded-test.cjs "$APP" "$MR"
node campaign-physics/audit-embedded.cjs "$APP" "$MR"
Copy-Item "$NATIVE/wild-v8.exe","$NATIVE/mini_racer.dll" -Destination $LOCAL
node campaign-physics/receipt-night.cjs "$LOCAL" "$LOCAL/motion-packs" "$SAVE" --embedded
& ./tools/observe-host.ps1 -Executable "$APP/wild-campaign-app.exe" -Snapshot "$SAVE" -Destination "$OBSERVE"
& ./tools/measure-night.ps1 -Executable "$APP/wild-campaign-app.exe" -Snapshot "$SAVE" -Destination "$MEASURE"
```

Al preparar el árbol experimental de Windows, `stage-app.cjs` llama a `audit-embedded.cjs` después de verificar la identidad del motor. El informe independiente desglosa tamaños de archivo, compara MiniRacer con la copia local y enumera licencias, DLL e importaciones directas y diferidas de ejecutables x64. La resolución se estima con los archivos del árbol, System32 del equipo y los nombres de conjuntos de API. La auditoría rechaza Node, enlaces, recursos obligatorios ausentes e importaciones sin resolver cuando hay un inventario del sistema. Las cargas dinámicas y la cobertura de las licencias necesitan una revisión aparte. Los scripts de preparación y verificación usan Node en desarrollo.

En Windows, `wild-v8-repeat-test` reutiliza el transporte para ocho sesiones de la misma incursión. Verifica identidad y secuencia, avanza un segundo en cuatro órdenes y alterna los cierres normales con los que deben recoger un guardado. Mide por separado la espera de la respuesta, el cierre y la memoria del proceso tras cada ciclo. Son muestras puntuales. Los tiempos de espera del guardado no equivalen a tiempos de cuadro.

El anfitrión abre una sesión, recibe órdenes de datos y sirve recursos del paquete local. El puente cubre las estructuras de datos de la campaña. El entorno solo admite temporizadores cancelables de retardo cero mediante microtareas y un subconjunto de las API de cancelación. Usar material de confianza. Pendientes la revisión de dependencias y licencias para distribución, el endurecimiento del proceso y pruebas de larga duración. Para volver al anfitrión anterior hay que limpiar la opción en la caché con `-DWILD_V8_ROOT=`.

## Impactos

El proyecto compila las mismas bibliotecas de física y animación que la aplicación SDL3. La prueba toma el último estado ordinario de una bestia antes del contacto, la hora prevista del golpe y las alturas del mundo de una incursión real. A partir de ahí el módulo resuelve la caída y la recuperación con su propio reloj de paso fijo. El llamante suministra tiempo de simulación y un límite de pasos. Puede omitir todas las consultas de dibujo.

El ejecutable instalado sigue usando el controlador anterior. Un anfitrión de prueba integra el módulo en la autoridad de campaña. Cada sesión se identifica como `impactMetadataOnly` y rechaza el retorno al transporte de matrices por JSON. La posición que devuelve el módulo es una propuesta para navegación. Cuando está activo el control de huella de Guardián, la campaña comprueba el segmento con `tryGuardianLanding` y limita el desplazamiento al prefijo libre.

## Rutas de campaña

La aplicación SDL de Windows usa `LocalTransport<V8Session>`. En el paquete de Windows x64 con Clang, el anfitrión elige `spatial-simd.wasm` si la CPU ofrece SSE4.2 y está disponible el módulo. Para reproducciones antiguas y CPU sin SSE4.2 conserva `spatial-savanna.wasm`. La versión WebGPU comprueba SIMD con `WebAssembly.validate` y solicita solo uno de los dos archivos. El paquete guarda ambos. El navegador decide cómo traducir las instrucciones a la CPU.

El planificador, las consultas de terreno y las decisiones de paso pertenecen a Wild Engine. En la sesión nativa, `LocalTransport<NativeSession>` llama al motor C++ directamente. Los ensayos de Windows y el trabajo de Android comparten esta sesión. El guardado durante una incursión y la construcción de muros quedan pendientes en esta rama. Para las partidas de prueba del nuevo núcleo usamos instantáneas de la propia sesión C++. Las partidas inéditas del anfitrión anterior se mantienen como referencias independientes allí donde se sigue probando V8.

La compilación de `wild-campaign-worker` o `wild-campaign-shell` genera el módulo compartido en `worker/spatial-simd.wasm` desde los seis archivos C++ del motor. El empaquetado comprueba las exportaciones de la referencia. Regenera ambos destinos de campaña en carpetas nuevas cuando cambie la simulación. Para ejecutar el control de celdas, pendientes y atajos usa `cmake --build "$wasm" --target check-route-simd`.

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

## Comparación del mismo impacto con C++ de escritorio

La captura es una herramienta de validación. Usa el motor de un paquete de campaña de desarrollo y una copia de un guardado con una incursión y un blanco válido. El directorio de destino del archivo debe existir y el archivo debe ser nuevo.

```powershell
cmake --build "$native" --config Release --target wild-solver-replay
& "$app/engine/node.exe" campaign-physics/record-night.cjs "$app/engine" "$app/motion-packs" "$snapshot" "$trace"
if ($LASTEXITCODE) { throw "No se pudo capturar el contacto" }
& "$native/bin/Release/wild-solver-replay.exe" "$app/motion-packs" "$trace"
```

El primer comando de ejecución envuelve al proveedor WASM en una copia temporal del paquete. Comprueba que el punto de conexión aparece exactamente una vez y falla si cambia. El registro v1 contiene eventos en orden, identificadores lógicos, datos de contacto, alturas capturadas después de rellenar cada bloque, obstáculos y respuestas. El proceso de juego normal no registra ni lee estos archivos.

La segunda ejecución usa C++ directamente, sin Node ni WASM. Comprueba cada fase, las vistas de pose disponibles, las respuestas de retención y la liberación de identificadores. Informa de las desviaciones de posición para su revisión. Esta comparación cubre el tramo de física observado hasta que termina el impacto. Las decisiones de campaña y navegación proceden de la captura. La aplicación de escritorio aún necesita el anfitrión de reglas.

## Incursión en campaña sin dibujante

Con `$web` apuntando a la raíz del proyecto que suministra los recursos y las reglas de campaña, y con el ejecutable ordinario de comparación ya construido, se puede crear otra carpeta de pruebas desde el mismo directorio.

```powershell
$experiment = Join-Path ([System.IO.Path]::GetTempPath()) ("campaign-" + [guid]::NewGuid())
$bin = Join-Path $native 'bin/Release'
node campaign-physics/build-host.cjs "$web" "$experiment"
node campaign-physics/host-test.cjs "$experiment" "$wasm" "$bin/motion-packs" "$native/raid-motion.json" "$bin/engine"
node campaign-physics/night-test.cjs "$experiment" "$wasm" "$bin/motion-packs" "$native/raid-motion.json" "$bin/engine"
node campaign-physics/guide-test.cjs "$experiment" "$wasm" "$bin/motion-packs" "$native/raid-motion.json" "$bin/engine"
node campaign-physics/camera-test.cjs "$web" "$wasm"
```

El empaquetador sustituye el controlador de bestias y la consulta del origen del guardián dentro de la autoridad. El anfitrión solicita solo los identificadores y tiempos de animación. Las operaciones de cámara y la proyección de volúmenes del guardián se ejecutan en el módulo C++. El registro `campaign.inputs.json` contiene las fuentes, su contribución en bytes y el hash de la salida. La compilación falla si faltan las sustituciones o si detecta Three.js, Rapier o la física de combate anterior entre las entradas. Esta variante se mantiene separada del motor instalado.

La prueba de guía usa el guardado y las partidas iniciales de `$native/generated/world-sites.h` para contrastar la apertura, colocación del centro, siembra y contratación en ambos idiomas. La prueba de cámara usa Three.js únicamente en el proceso de comparación con la referencia. Contrasta las posiciones propuestas con dos proporciones de pantalla y varias orientaciones, incluidos obstáculos y zonas reservadas.

El gestor registra cada animal al admitirlo y conserva la última muestra de estado anterior al contacto. En el contacto envía una sola vez los campos del golpe y los sectores de terreno cercanos. Las cajas proceden de las plantillas de centro, límites de muros y obstáculos del terreno. Si se destruye una estructura se retira su caja. En los pasos siguientes se lee la raíz directamente en la memoria del módulo. La campaña conserva la atribución del golpe, la interrupción de la ruta, la reserva de espacio y el fin del derribo. Una pausa o la falta de imágenes no alimenta otro reloj.

La prueba compara una incursión de Sabana desde el mismo guardado en dos procesos. Comprueba el rechazo del guardado durante la caída, los mensajes del reloj, las pausas, la energía, el saldo, la salida de recuperación y la reapertura del guardado posterior en otro proceso. El estado físico y las trayectorias pueden diferir. El ensayo no mide tiempos de fotograma. Esta prueba individual deja a los controles de grupo y SDL3 la cobertura de contactos entre animales y de la entrega de las posturas. Siguen pendientes los cambios de terreno durante la caída y la persistencia de un cuerpo activo. La preparación de recursos en este anfitrión sigue siendo síncrona.

### Recorrido con dos derribos hasta la mañana

`night-test.cjs` envía una orden a la vez. Comienza en el día 8, golpea a dos animales con dos segundos de separación, espera la recuperación, guarda a los 15 segundos del recorrido y continúa hasta la contratación del día 9. La rama con posturas binarias y la de solo metadatos deben coincidir en reloj, recibos, economía, defensa, contactos y propietarios físicos. La prueba reabre el texto guardado en dos procesos nuevos y verifica la identidad de los animales, la liberación de poses y el resultado al llegar a la mañana. No utiliza el perfil del jugador.

El último argumento opcional carga el anfitrión de referencia con sus propias paletas en JSON y los mismos comandos. Las dos físicas pueden producir tiempos y apoyos distintos. Se comparan las peticiones y se informan los resultados de ambas. Para ese control hay que reconstruir también el anfitrión de referencia con la instrumentación de memoria.

Cada línea `NIGHT_RESULT` incluye bytes de respuestas, tiempos en ms y memoria en bytes. El tiempo de ida y vuelta incluye la tubería y la lectura en el cliente de prueba. Se separan inicio, golpes y guardado de los percentiles de avance. El lector cuenta los bytes binarios y comprueba su longitud. `frames-test.cjs` comprueba además el contenido de las matrices. El muestreo opcional `WG_NIGHT_PROFILE=1` registra por stderr la memoria del hijo al cambiar el número de cuerpos, tras órdenes especiales, cada 32 respuestas y al contratar. La prueba recoge esas muestras en `NIGHT_SAMPLES`. No se fuerza la recolección de basura. RSS puede omitir picos breves y las categorías de memoria externa y de búferes se solapan.

## Incursión con SDL3 y posturas binarias

Con el mismo directorio experimental, compilar `wild-campaign-frame-test` y `wild-raid-view-test`. El primero comprueba la recepción por fragmentos, identidad de sesión y actores, orden de las respuestas, errores de longitud, valores no finitos y liberación de poses. El segundo usa el lector real de SDL3 y la cámara de campaña. Ejecutar en una sesión de PowerShell de prueba.

```powershell
node campaign-physics/frames-test.cjs "$experiment" "$wasm" "$bin/motion-packs" "$native/raid-motion.json"
$env:WG_CAMPAIGN_ENGINE = $experiment
$env:WG_CAMPAIGN_PHYSICS = $wasm
$env:WG_MOTION_PACKS = "$bin/motion-packs"
$env:WG_NATIVE_IMPACTS = '0'
$env:WG_NATIVE_THREAD_PAUSED = '0'
$env:WG_NATIVE_TUTORIAL = '0'
$env:SDL_AUDIO_DRIVER = 'dummy'
$env:WG_RAID_IMPACT_COMPARE = '1'
& "$bin/wild-raid-view-test.exe" "$native/raid-motion.json"
$env:WG_RAID_IMPACT_COMPARE = '0'
$env:WG_RAID_IMPACT_PAIR = '1'
& "$bin/wild-raid-view-test.exe" "$native/raid-motion.json"
# Con traza, el ensayo de la pareja continúa a velocidad 5 hasta la contratación.
$env:WG_RAID_FRAME_TRACE = Join-Path ([System.IO.Path]::GetTempPath()) ("night-" + [guid]::NewGuid() + ".csv")
& "$bin/wild-raid-view-test.exe" "$native/raid-motion.json"
node trace-summary.cjs "$env:WG_RAID_FRAME_TRACE"
```

Solo el ejecutable de prueba admite `WG_CAMPAIGN_ENGINE`. Al elegirlo usa el Node local, establece `WG_CAMPAIGN_FRAMES=1` en el proceso hijo y exige un único simulador. La campaña sigue produciendo las respuestas habituales. Al publicarlas, la capa de transporte consulta las matrices calculadas por Wild Physics para el instante y propietario confirmados. Escribe directamente vistas prestadas del módulo antes de la siguiente mutación. No hay un acuse de dibujo ni una segunda ejecución del impacto. Persiste el coste de transporte entre procesos y de la copia en el consumidor. La escritura síncrona puede esperar si se deja de vaciar la tubería.

Cada respuesta WGP1 contiene una cabecera de 12 bytes con la firma ASCII, la longitud del JSON UTF-8 y la del bloque binario en dos enteros sin signo de 32 bits. Se permiten hasta 96 MiB de JSON sin salto final y 4 MiB binarios. Los campos numéricos binarios usan orden de bytes little-endian. Cada fila de `impactOwners.rows` con `joints` positivo aporta un origen de tres valores de 64 bits en coma flotante y una matriz de 16 valores de 32 bits por articulación en orden de columnas. La fila con cero articulaciones no aporta bytes. El consumidor omite ese cuerpo hasta una respuesta válida, sin retener la postura anterior. La posición horizontal aceptada por navegación prevalece sobre la propuesta del cuerpo.

Al terminar una recuperación, el campo opcional `impactOwners.exits` describe las salidas en el orden de su bloque al final de las matrices. Cada entrada contiene `id`, `species`, `at` en segundos de campaña y `bones`. Viajan primero la raíz y el modelo, después los huesos en orden de recorrido. Cada transformación ocupa diez valores de coma flotante de 64 bits, con posición XYZ, cuaternión XYZW y escala XYZ. El mismo animal debe aparecer como actor ordinario en la respuesta y estar ausente de las filas físicas. El receptor consume la postura una sola vez. Wild Animation la mezcla durante 300 ms de campaña con la acción actual, manteniendo el anclaje de la cadera. Si empieza otro impacto o desaparece el actor, descarta esa transición. La simulación puede continuar sin consumirla y el guardado queda libre de estado de presentación.

La prueba SDL de dos animales comprueba que ambos reciben sus posturas durante el mismo intervalo, que se conserva su identidad y que vuelven al muestreo normal. Para comprobar el contacto físico se usa también `frames-test.cjs`. Sobre el mismo guardado, cursa los mismos dos ataques en los dos órdenes con dos segundos de separación. Comprueba tanto la pareja apartada como la que entra en contacto, y compara esta última con la simulación sin salida de posturas. El modo sin dibujo conserva su protocolo de líneas y nunca solicita la paleta. La versión instalada sigue sin activar este canal experimental.

## Reloj autónomo con SDL3

El objetivo opcional `wild-campaign-stage` usa las reglas, el WASM espacial y los datos de una misma revisión Git de Wild Runtime. El proyecto puede estar en un checkout parcial. La carpeta web suministra las herramientas de compilación con el mismo `package-lock.json`. La revisión nativa incluye los recibos de consumo de tiempo de la autoridad. Una respuesta `advanceUnconfirmed` impide continuar en este modo. Calcular el tiempo consumido a partir del dibujo ocultaría ese fallo.

En un build configurado para Windows, con los directorios del ejemplo anterior y el solver compilado, ejecutar desde `native/wild-runtime` en una consola de prueba nueva.

```powershell
cmake -S . -B "$native" "-DWILD_CAMPAIGN_WASM_DIR=$wasm"
cmake --build "$native" --config Release --target wild-campaign-stage wild-raid-view-test
$stage = Join-Path $native 'campaign-stage'
$bin = Join-Path $native 'bin/Release'
node campaign-physics/repeated-hit.cjs "$stage/campaign.cjs" "$stage" "$bin/motion-packs" "$native/raid-motion.json"
$env:WG_CAMPAIGN_ENGINE = $stage
$env:WG_CAMPAIGN_PHYSICS = $stage
$env:WG_MOTION_PACKS = "$bin/motion-packs"
$env:SDL_AUDIO_DRIVER = 'dummy'
$env:WG_NATIVE_TUTORIAL = '0'
$env:WG_NATIVE_IMPACTS = '0'
$env:WG_NATIVE_THREAD_PAUSED = '1'
$env:WG_NATIVE_THREAD_CLOCK = '1'
$env:WG_RAID_IMPACT_PAIR = '1'
$env:WG_RAID_STALL = '1'
& "$bin/wild-raid-view-test.exe" "$native/raid-motion.json"
$env:WG_RAID_STALL = '0'
$env:WG_RAID_FRAME_TRACE = Join-Path ([System.IO.Path]::GetTempPath()) ("owner-" + [guid]::NewGuid() + ".csv")
& "$bin/wild-raid-view-test.exe" "$native/raid-motion.json"
node trace-summary.cjs "$env:WG_RAID_FRAME_TRACE"
```

El directorio `campaign-stage` contiene seis recursos y un manifiesto de tamaños y SHA-256. El ejecutable de prueba aporta Node y los bancos. El paquete instalado en `engine` se conserva. El empaquetador rechaza dependencias de Three.js y Rapier en el grafo, verifica el binario del solver y genera el manifiesto sin rutas locales.

Solo el hilo de sesión lee el transporte. Consume una vez la parte binaria de cada respuesta antes de que pueda reutilizarse el lector, incluso cuando la entrega de efectos necesita reintentarse. La publicación visual empareja el estado con sus matrices inmutables. Una vista posterior puede reemplazar a otra. Las transiciones de salida se comparten durante un máximo de 300 ms de campaña y se descartan al cambiar de especie, desaparecer el actor o empezar otra caída. El historial admite hasta 256 salidas y el consumidor reconoce cada una por identidad. Las poses vacías no requieren reservar una vista binaria. Aún se copian las matrices al formato del dibujante.

La primera prueba SDL suspende el dibujo 300 ms cuando ambos cuerpos están activos. Exige avance del contador de recibos y del tiempo consumido. La segunda mide otra ejecución desde el mismo guardado hasta la contratación. La prueba de golpes sucesivos exige dos marcas de impacto distintas sobre la misma bestia, rechazo de un objetivo inválido y avance tras la recuperación.

## Comparación explícita con Node

El objetivo opcional `wild-campaign-node-comparison` monta el juego SDL3 completo con el anfitrión anterior en una carpeta nueva. Usa un árbol de compilación de Windows independiente con los recursos y WASM de referencia, sin `WILD_V8_ROOT` ni `WILD_CAMPAIGN_APP_DIR`. El perfil de esta aplicación es privado. Para repetir el empaquetado elige otra ruta vacía aún sin crear. El ejecutable `wild-native` y su carpeta de campaña conservan la configuración de referencia.

```powershell
$app = Join-Path (Split-Path $native) ("campaign-" + [guid]::NewGuid())
cmake -S . -B "$native" "-DWILD_CAMPAIGN_WASM_DIR=$wasm" "-DWILD_NODE_COMPARISON_DIR=$app"
cmake --build "$native" --config Release --target wild-campaign-node-comparison
& "$app/wild-campaign-app.exe"
```

El ejecutable busca el anfitrión Node, los módulos de física y los bancos de movimiento dentro de la carpeta de la aplicación. La campaña avanza en su propio reloj. Cada publicación lleva poses físicas por el canal binario y las salidas recientes se conservan hasta 300 ms de simulación para cubrir vistas omitidas o bancos pendientes de carga. El renderizador consume estas poses directamente. La música se entrega por el canal ordenado de eventos, separado de las vistas que se pueden reemplazar.

Para comprobar el arranque en una consola nueva y continuar una incursión guardada se puede usar el perfil automático y la prueba de recibos. `raid-motion.json` se genera con el objetivo `wild-raid-view-test`. El test de campaña abre el mismo guardado en un proceso nuevo tras el derribo y la recuperación, y exige que ambas ramas lleguen al amanecer. La prueba de arranque comprueba la primera línea del tutorial.

```powershell
$env:WG_NATIVE_TUTORIAL = '1'
$env:SDL_AUDIO_DRIVER = 'dummy'
& "$app/wild-campaign-app.exe" --smoke-opening
& "$app/wild-campaign-app.exe" --smoke-opening-skip
& "$app/engine/node.exe" campaign-physics/receipt-night.cjs "$app/engine" "$app/motion-packs" "$native/raid-motion.json"
```

## Paso compartido de los cuerpos dinámicos

El anfitrión admite los golpes antes de entregar juntos los actores activos a Wild Physics. Cada uno conserva su hora de entrada, su terreno y su postura. La llamada acumula la deuda de simulación y consume primero los pasos más antiguos. Antes de integrar cada paso de 1/60 s, los actores que van a avanzar juntos en caída o rodadura se comparan por sus cajas envolventes. Entre partes de actores diferentes se aproximan los volúmenes por cápsulas orientadas. Los contactos aplican impulsos normales y de rozamiento con respuesta angular. La separación se corrige con velocidad limitada para conservar las articulaciones. Después actúan las restricciones habituales del terreno y las articulaciones.

Esta aproximación discreta puede omitir contactos rápidos o entre relojes desfasados. El ajuste de la cápsula puede diferir del casco convexo y las fases de incorporación cinemática quedan fuera de esta respuesta entre cuerpos. Las huellas de navegación siguen bajo autoridad de campaña.

## Interfaz experimental

- `wg_create` y `wg_destroy` delimitan la vida de un espacio de trabajo para un actor. `wg_reset` desocupa el actor y conserva recursos y terreno. El anfitrión debe mantener vivos los manejadores y usar solo direcciones devueltas por el módulo.
- `wg_tile` entrega memoria para 49 × 49 alturas de tipo float por sector, en orden de filas Z. El llamante las completa antes de avanzar. Se admiten hasta 256 sectores por espacio de trabajo. `wg_clear_boxes` y `wg_box` reemplazan los obstáculos de contacto entre pasos.
- `wg_input` reserva hasta 8192 bytes UTF-8 para una fila con el golpe. `wg_start` requiere que los recursos de la especie estén montados en `/motion`. La primera admisión de una especie lee sus datos de ese sistema de archivos. `wg_strike` acepta otro golpe sobre el mismo actor después de avanzar hasta el instante de confirmación.
- `wg_group_input(count)` presta espacio para 1 a 128 manejadores WASM32 de la misma instancia. Escribirlos una vez, sin duplicados y sin destruirlos entre llamadas. `wg_step_group(count, elapsed, budget)` consume esa solicitud y devuelve por actor cuatro valores de 64 bits en coma flotante, fase y origen XYZ. Un resultado nulo impide publicar el grupo. El límite se aplica a los pasos por actor. La campaña interrumpe el avance ante un rechazo. Un segundo golpe confirmado puede requerir otra llamada en el mismo instante, sin producir pasos de tiempo adicionales.
- `wg_pair_stats()` presta cinco totales de diagnóstico de la instancia desde su creación. Son las comparaciones de parejas por paso, las cajas candidatas, los solapes de partes, la distancia mínima entre centros de la primera parte y la profundidad máxima observada. Con `WG_CAMPAIGN_PAIR_TRACE=1` el anfitrión de prueba los registra por la salida de errores al finalizar cada derribo.
- `wg_exit_bones` indica el número de huesos únicamente en la fase completa. `wg_exit` ajusta la raíz a las coordenadas XZ aceptadas. El publicador copia el resultado antes de reiniciar el actor y antes de pedir otra salida al mismo módulo. La memoria temporal de salida se comparte entre todos los actores de la instancia síncrona.
- `wg_step` recibe tiempo absoluto en segundos y presupuesto en pasos. Devuelve −1 al rechazar la actualización, 0 si quedan pasos por procesar y 1 a 5 para caída, rodamiento, incorporación animada, incorporación genérica y fin. Si quedan pasos, repetir con el mismo tiempo hasta completar. El anfitrión conserva la decisión de liberar el actor.
- `wg_retains` predice si la caída actual seguirá activa tras un intervalo corto de simulación. Usa el mismo reloj y los mismos pasos pendientes, sin avanzar. Devuelve −1 si no puede responder.
- `wg_origin` devuelve una vista de tres double. La paleta es opcional. `wg_joints` indica el número de matrices 4 × 4 de float, por columnas, a partir de `wg_palette`. Las vistas se toman de la memoria del módulo, caducan al mutar el estado o crecer la memoria y quedan inaccesibles si hay pasos pendientes. No se envían huesos por JSON en cada actualización.

### Comprobación previa del host integrado

Con WILD_V8_ROOT configurado, el objetivo explícito wild-v8-preflight construye la aplicación y verifica las entradas antes de copiar los recursos. Se puede ejecutar aunque WILD_V8_COMPARISON_DIR no esté configurado o ya contenga una validación anterior. Comprueba el manifiesto, las fuentes incluidas, el origen de MiniRacer, ICU y su licencia, la coincidencia de los bancos de movimiento y la ausencia de Node en las importaciones PE normales y diferidas de los binarios seleccionados. Recorre solo las carpetas destinadas al paquete. El ejecutable de referencia puede coexistir en el árbol de compilación.

El empaquetado privado ejecuta la misma comprobación y mantiene la auditoría posterior sobre los archivos copiados. Node sigue siendo una herramienta del build. Este control no acredita cargas dinámicas, licencias completas, disponibilidad en otras máquinas ni distribución pública.

## Comparación de reglas de campaña

Con `BUILD_TESTING=ON`, compilar `wild-native-session-test` y ejecutar `ctest --test-dir <build> -R "^wild-native-session-test$" --output-on-failure`. El ejecutable de prueba usa LocalTransport con la sesión C++ en su propio hilo. Arranca las 30 combinaciones de bioma y cultura, comprueba los primeros pasos del tutorial, rechaza contratar sin centro y verifica que el cierre libera los cuerpos. Para producir los datos todavía se usa Node durante la compilación.

Si se dispone de la campaña integrada de referencia, compilar también `wild-v8-shift-test`. Con la carpeta del motor instalado como primer argumento, compara el tutorial en español e inglés, la contratación inicial y la ampliación de plantilla. El argumento adicional `--replay` imprime dos líneas con prefijo `REPLAY `. Quitar el prefijo y reunir ambos objetos en una matriz JSON permite ejecutar `wild-native-session-test <archivo.json>` en otra máquina sin V8. La opción independiente `--route` observa la salida de los granjeros en la referencia durante 180 segundos simulados.

La sesión C++ está limitada a pruebas. Faltan, entre otras funciones, el avance autónomo del mundo, las rutas de los trabajadores, el combate y la escritura de partidas. Las pruebas usan datos generados y no abren perfiles personales.

## Perfiles y dependencias de la campaña integrada

Con la configuración V8 y las pruebas habilitadas, compilar `wild-v8-campaign-test` y ejecutar `ctest --test-dir <build> -R "^wild-v8-(profile|graph)-test$" --output-on-failure`. Para probar los recursos de una distribución previa, ejecutar `wild-v8-campaign-test.exe <paquete>/engine --profile` con las bibliotecas de prueba accesibles.

El ejecutable abre sesiones V8 en hilo sin lanzar Node. Usa el cargador de campaña y dos perfiles temporales para guardar, cargar, importar y continuar. Compara el reloj, saldo, energía, población, construcciones y estado de incursión, además del contenido de las ranuras. La prueba cubre la campaña sin la ventana SDL ni el audio.

Con Ninja, la segunda prueba inspecciona el grafo generado para `all` y `wild-campaign-app` mediante `ninja -t graph`. Comprueba también que el control explícito `wild-legacy-control` conserva la dependencia de `wild-live`. Este control estático no inspecciona procesos, comandos ni cargas dinámicas.
