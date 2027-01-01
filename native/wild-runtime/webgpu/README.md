# Wild Renderer en WebGPU

## Dónde implementar una característica visual

El orden del mundo está en [world-composition.h](../world-composition.h). Ambos destinos llaman a `wild::render::compose` con los recursos disponibles. El código compartido selecciona los actores visibles y ordena las capas, incluido el agua sobre la geometría sumergida y el retrato después de los efectos. Para cambiar el orden, utilizar el control de secuencia y propagación de fallos de [world-scene-test.cpp](../world-scene-test.cpp).

Los datos de terreno, instancias y efectos se preparan en [ground-grid.h](../ground-grid.h), [world-instances.h](../world-instances.h) y [world-effects.h](../world-effects.h). La actuación del poblado y las bestias se comparte en [village-scene.h](../village-scene.h) y [animal-presentation.h](../animal-presentation.h). [actor-composition.h](../actor-composition.h) resuelve mallas, materiales y expresión facial. Cada comando toma prestados los datos de la pose durante la llamada. El adaptador WebGPU conserva una copia de los uniformes y los datos faciales que usará más tarde. El adaptador SDL puede consumirlos directamente.

La secuencia del viaje, la proyección y la visibilidad del indicador del tutorial se definen en [world-guide.h](../world-guide.h). La entrada del jugador conserva el control de la cámara.

Los cambios de iluminación, deformación o color se hacen en [shaders](../shaders). El WGSL se genera a partir del HLSL del motor.

## Portada jugable

El ZIP de la beta incorpora el santuario, el tótem, ajustes, biblioteca y jardín de carga. El laboratorio de cultivos lee las mismas 40 etapas y 32 transiciones de la campaña. El navegador usa la densidad de la pantalla hasta 8 294 400 píxeles de superficie. Se puede reducir en Opciones. WSR sigue siendo específico de Android.

Al abrir la versión de desarrollo sin empaquetar, `play.html` abre el juego con el menú compacto de WildMenu. El fondo es la ilustración original de Sabana. La portada ofrece Juego nuevo, Continuar, cambio de idioma y sonido de la apertura, el tutorial y los eventos de partida. Se recuerdan los dos ajustes por origen si el navegador permite almacenamiento local. Los menús, las selecciones y las confirmaciones se dibujan en el lienzo. El documento HTML muestra el vídeo inicial, su botón de salto y los avisos de carga o error.

Al abrir la portada solo se solicita su atlas, además del programa. La textura del selector se libera al salir de la selección. Al entrar en una partida se libera la portada y se prepara el HUD con el cielo. Volver tras la confirmación cierra el Worker, el audio y los recursos de la escena. El siguiente menú reutiliza el dispositivo WebGPU y la instancia WASM. El guardado en Continuar es explícito.

La página de validación `index.html` se conserva en la carpeta de desarrollo. Para preparar una distribución estática, usa un directorio gráfico aparte con las mismas opciones del apartado de compilación y añade `-DWILD_WEB_PROBE=OFF`. Configura el proyecto Emscripten `campaign-physics` en `$RULES` con `-DWILD_CPP_WORKER=ON`, `WILD_JSON_DIR` para json.hpp y `WILD_GENERATED_DIR` apuntando a la compilación nativa con los datos de movimiento y `generated/`. Usa como `$RUNTIME` el directorio que contiene `motion-packs/`. Desde Wild Runtime, compila el núcleo y prepara el paquete. El destino `$PLAY` debe ser una ruta absoluta nueva con directorio padre existente.

```sh
cmake --build "$GPU_PLAY"
cmake --build "$GPU_PLAY" --target wild-webgpu-actors wild-webgpu-tutorial
cmake --build "$RULES" --target wild-native-worker
export WILD_NATIVE_WORKER="$RULES/native-worker"
node webgpu/stage-play.cjs "$GPU_PLAY" "$RUNTIME" "$PLAY"
node webgpu/play-test.cjs "$PLAY" "$PLAYWRIGHT_CORE"
```

El empaquetador coloca `play.html` como `index.html` del destino. Sirve solo esa carpeta por HTTPS o en un origen local de confianza. Usa los tipos MIME `application/wasm` para WASM y `text/javascript` para JS y MJS. Sirve `intro.mp4` con `video/mp4` y admite solicitudes HTTP por rango para que el navegador pueda reproducirlo progresivamente. El navegador necesita WebGPU y Web Crypto. El juego no necesita Node.js ni Three.js en ejecución. El Worker ejecuta NativeSession en un único módulo WASM con SIMD. JavaScript conecta ese módulo con el navegador. El menú valida los archivos con el lector C++ y guarda en `wild-runtime-native-campaigns`. Las partidas del antiguo motor JS quedan en su almacén original. El empaquetador omite el motor de referencia y sus módulos espaciales. El servidor local del control de Edge y los scripts de compilación se ejecutan fuera del paquete.

## Apertura y descenso de cámara

CMake copia el mismo MP4 de 42 s que usa Windows. Solo una nueva partida lo solicita, desde el gesto que confirma el emplazamiento. Si el navegador bloquea el inicio con sonido, aparece Reproducir. Se puede saltar con el botón, Escape, Espacio o Intro. Un error de decodificación se registra y permite continuar. El vídeo se libera al terminar, al saltarlo y al cerrar la vista.

Durante el vídeo se prepara el terreno con el Worker y se carga el mundo en WebGPU. Si aún falta terreno al terminar, se muestra un aviso. El anfitrión usa `WorldReveal` y `worldRevealCamera` del motor para pasar del cielo al poblado en 1,4 s (0,12 s con movimiento reducido). La presentación del tutorial, su audio y los controles se inician después. El Worker no consulta el vídeo ni la GPU. Continuar abre la partida directamente.

`play-test.cjs` prueba el salto, la siembra, la contratación y la reanudación. Con `WILD_FULL_MOVIE=1` espera al final natural en la misma ruta.

## Nueva partida

El módulo `slot-menu.mjs` ofrece dos entradas para el mismo WildMenu C++ de Windows. Usa una a la vez con el cielo y el HUD preparados, antes de abrir el terreno. El selector usa las ilustraciones originales de los seis biomas y las cinco culturas. Tanto el puntero como las teclas se envían al mismo código de navegación. V amplía y Escape vuelve.

```js
const menu = newCampaignMenu({module, canvas, english});
await menu.ready;
const choice = await menu.selection;
if (choice) {
  const session = campaignSession({module, canvas, hud, store, english, back, ...choice});
  await session.ready;
}
```

Durante la selección se puede llamar a `resize(w,h)`. Al volver o llamar a `close()`, la selección se resuelve con `null`. Al elegir, el resultado incluye `snapshot` y `generateVillage`. Para «Ver poblado» se verifica el emplazamiento de la plantilla frente a la navegación. Para «Terreno al azar» se genera una semilla nueva y el Worker resuelve el poblado antes de publicar la primera región. Esta opción requiere una plantilla inicial sin edificios y no se admite al reanudar.

El atlas `selector.wgu` se solicita al abrir el selector. Reutiliza el pipeline del HUD con una textura temporal y reserva espacio para una sola ampliación de 720 × 540. Al ampliar se descarga únicamente la ilustración elegida. Al salir se liberan las referencias de WebGPU y la reserva temporal de entrada. La memoria lineal WASM puede conservar su máximo.

## Continuar

Abre `slotMenu({module, canvas, store, english})` con el atlas y el cielo preparados, antes de cargar terreno. Usa la misma instancia de `campaignStore({native: true, module})` para la lista y para iniciar la campaña. Espera `ready` antes de enviar entrada. Llama a `resize(w,h)` con las dimensiones del lienzo en píxeles. La promesa `selection` entrega el UUID elegido o `null` al volver o llamar a `close()`. En ambos casos se retiran los listeners. El anfitrión mantiene la propiedad del almacén y del renderizador.

El menú C++ de Windows y WebGPU comparte paginación, foco y confirmación de borrado. Solo cruzan a WASM los resúmenes de IndexedDB. Las partidas anteriores sin saldo en el resumen lo omiten hasta que se guarda una copia. Importar JSON admite archivos de hasta 64 MiB con identificador propio, sin reemplazar una partida existente. La validación completa del estado corresponde al motor al abrirlo.

CMake requiere `world-sites.h` y `campaign-templates.h` en `WILD_RULES_DIR`. Al configurar, `pack-sites.cjs` comprueba las dos matrices nativas y genera `site-ids.mjs` y 60 archivos `site-V-B-C.json` junto a `fresh-site.mjs`. V vale 1 para poblado y 0 para terreno aleatorio. B y C son índices de bioma y cultura desde cero. El navegador pide solo la combinación seleccionada. Para probarlas todas define `WILD_GRAPHICS_DIR` con el directorio de compilación gráfico y ejecuta `node --test webgpu/fresh-site-test.mjs` desde la raíz de Wild Runtime.

## Sesión de campaña

`campaignSession({module, canvas, hud, snapshot, generateVillage, back, store, english, tutorial, seen})` recibe un HUD inicializado y el JSON de la partida como texto. El anfitrión prepara el cielo, habilita el audio tras un gesto y gestiona la persistencia, la salida y el cierre del HUD. El tutorial está activo por defecto para un comienzo nuevo. El anfitrión puede desactivarlo al cargar y proporcionar los registros vistos de cada perfil.

La sesión devuelve de inmediato un objeto con `ready`, `resize(w,h)` y `close()`. El cierre termina el Worker incluso durante la apertura. La promesa ready entrega el primer estado tras preparar el terreno y la entrada. El canal WGP1 admite un único comando pendiente y entrega las poses mediante una vista del mismo paquete. El reloj avanza con respuestas confirmadas sin esperar a la GPU. La página de prueba utiliza la misma sesión para ambos tutoriales y el canal directamente para conducir la incursión y su reanudación.

Al redimensionar se usa el bloque binario de la última publicación completa. La sesión deja de conservar el texto inicial tras enviarlo al Worker y excluye el guardado de la copia que necesita para redibujar. Si se cierra durante la carga se interrumpe el arranque en cuanto vuelve la operación en curso.

En la ruta inglesa de validación se elige Crecimiento con el puntero. Pulsar fuera del cultivo mantiene el contador de órdenes. Pulsar la planta activa el efecto en su posición. Después se siembra otra planta y se cancela un primer trazado antes de construir el muro. Se comprueba el importe de los módulos, el guardado desde el menú y la recuperación en otra página con el tutorial desactivado. La prueba incluye un cambio a orientación vertical.

## Guardado local de campañas

Para la sesión C++ distribuible, crea el almacén con `campaignStore({native:true, module})`. Pasa el módulo de WebGPU ya inicializado. El módulo comprueba la estructura de cada guardado con `wild::campaign::nativeSlot` antes de escribir en IndexedDB.

Importa archivos externos con `store.importSlot(text, signal)`. Tras el control de estructura, una sesión C++ temporal reconstruye el mundo y las reservas sin avanzar el reloj ni pedir imágenes del terreno. El almacén conserva el texto original solo si la sesión publica el primer estado y se cierra correctamente. Usa `store.save(text, photo)` para guardar desde la partida en curso. Las dos operaciones conservan intactas las filas anteriores.

Solo la prueba del cliente anterior usa `campaignStore()` sin parámetros. En ambos casos el menú y la sesión comparten el almacén. En una partida nueva entrega `store` y `snapshot`. Para continuar entrega `store` y `slotId`, sin `snapshot`. La carga nativa comprueba los datos del tutorial del guardado para reanudarlo cuando corresponda. El anfitrión cierra el almacén al terminar de usarlo, después de las operaciones pendientes.

`store.list()` lee solo los resúmenes, ordenados por fecha de guardado local. Cada resumen incluye id, updated, day, nights, biome y culture. Los nuevos incluyen además una revisión local única por inserción. `store.load(id)` devuelve el texto original. La partida usa `store.openSlot(id)` para leer juntos el texto y su revisión. La primera llamada a `store.save(text, photo)` inserta la ranura. Las siguientes pasan el resumen anterior como tercer argumento para actualizarla. Si otra pestaña la ha cambiado o eliminado, se rechaza la escritura. El texto y el resumen se añaden o se borran juntos en IndexedDB mediante una transacción. Las colisiones se rechazan. Tras confirmar con el jugador, el anfitrión llama a `store.erase(row)` con el resumen que vio el jugador. Si devuelve `false`, se debe renovar la lista y solicitar una nueva confirmación antes de cualquier borrado.

El HUD muestra el aviso de guardado después de que se complete la transacción. Los callbacks opcionales `onSaved` y `onSaveError` reciben el resumen o el error. Un error de escritura deja la sesión abierta. Los guardados pertenecen al origen y al perfil del navegador. La configuración de privacidad, las políticas de almacenamiento o el borrado de datos locales pueden impedir su conservación.

## Alcance

La aplicación SDL3 de Windows y la prueba web construyen el mismo descriptor público de SDL_GPU en `ui-pipeline.h`. Windows lo entrega a SDL con sus shaders de Direct3D. En el navegador, `pipeline.h` traduce el estado a la API C de WebGPU y enlaza los módulos generados desde `shaders/ui.hlsl`. La prueba usa cabeceras SDL3, sin un controlador WebGPU de SDL ni un motor de escenas adicional. La superficie procede del canvas de Emscripten.

El adaptador admite el subconjunto de estados implementado explícitamente. Rechaza, entre otros, las tiras sin formato de índice, wireframe, stencil y sesgo de profundidad. La UI tiene Z constante en cero y activa el recorte de profundidad para funcionar sin la extensión opcional de clamp. El pase de cielo usa el descriptor SDL_GPU de `sky-pipeline.h` y los artefactos generados de `screenVS` y `skyPS` de `shaders/world.hlsl`. `world-scene.h` comparte el bloque de escena, dirección de cámara y transición de noche con Windows. La cámara recibe una dirección mundial mediante `view(x,y,z)`, con Y hacia arriba y campo vertical de 40°. El cielo se dibuja antes de la interfaz en el mismo pase de color y profundidad D32, con un único envío por cuadro.

Al amanecer, la contratación detiene el reloj. Volver o Escape abre una confirmación incluso si se agotó el saldo. Enter, espacio o Escape cancelan la salida y conservan la selección. Para salir sin contratar, pulsa Volver en la confirmación. La prueba de partida de `verify.cjs` incluye una incursión, la expiración de un escudo y el cambio al día siguiente con el reloj de juego.

La cabecera de partida usa la misma función C++ de Wild UI que en Windows para el reloj, el saldo y el día. El empaquetador extrae las tres placas, los marcos del tutorial, los retratos y tarjetas de contratación, la columna de acciones, los cultivos, las defensas, las magias, el medidor de Despertar, el reproductor y los glifos del atlas nativo. Conserva sus métricas y vuelve a colocar los recortes para evitar descargar los menús y las ilustraciones de las demás pantallas.

`hud.mjs` recibe valores confirmados con `publish(estado, ancho, alto, inglés)`. Conserva únicamente el último día, hora, saldo y parámetros de pantalla hasta el siguiente cuadro del navegador. La campaña sigue en su worker, incluso si se omite un dibujo. `ui-pass.h` conserva la textura, el sampler y el pipeline, amplía el búfer de vértices cuando se agota y reemplaza la profundidad cuando cambia el tamaño. El HUD puede aparecer antes de las panorámicas. `loadSky()` solicita los archivos de día y noche en serie y al terminar solicita un nuevo cuadro aunque la simulación esté parada. Los dos mapas originales RGBA8 sRGB de 2048 × 1024 ocupan 16 MiB de datos. Se libera la reserva temporal de WASM después del envío, aunque el tamaño de la memoria lineal puede conservar su máximo. El menú de partida, Volver, Magias y el medidor de Despertar usan el panel común de acciones. Construir y Cultivar se habilitan según el paso del tutorial.

### Reloj y controles de partida

El módulo `campaign-playback.mjs` usa el mismo `SessionClock` C++ de Windows compilado en `session.cpp`. Recibe la función de envío al Worker y la publicación de estados confirmados. Un temporizador independiente de los cuadros de WebGPU y del audio presenta una orden de avance cada vez. El reloj comienza suspendido para excluir el tiempo de las primeras lecturas. El navegador notifica cambios de visibilidad y el controlador suspende el avance mientras la pestaña está oculta. La pausa permite terminar una orden ya enviada. Un recibo desconocido o una cantidad consumida inválida detiene la sesión sin repetir la orden.

Crea el controlador con `campaignPlayback(module, send, publish, onError, hud.player)` y pásalo como cuarto argumento a `tutorialInput`. El transporte debe devolver el estado confirmado y conservar por separado los datos físicos binarios que necesite el presentador. Llama a `update(estado)` al iniciar la reproducción y tras los comandos que resuelvan una pausa de campaña. Cada avance confirmado actualiza las pausas internamente. Cierra la reproducción con `close()` antes de liberar la vista o terminar el Worker.

Tras la lectura de trabajo, el reproductor aparece abajo a la derecha. P alterna pausa y reproducción. X recorre las velocidades 1×, 2× y 5×. Tanto los botones como sus zonas de pulsación provienen de `hud-player.h`. El arnés de navegador prueba el inicio del trabajo. Todavía no ofrece una partida completa con todos los controles de Windows.

## Primera superficie de campaña

El mensaje de arranque admite `initialTerrain: true` junto a `id` y `command`. La respuesta añade `ground`, con el bioma, el punto de interés y un Float32Array transferible. Cada bloque contiene dos coordenadas enteras, 49 × 49 alturas y 49 × 49 triples RGB. En el mismo orden, `masks` lleva 35 × 35 × 4 bytes por sector. Se envían también el centro original del poblado y las posiciones de los edificios para trazar los caminos aunque la cámara se centre en una granja. Al actualizar este contrato hay que regenerar juntos el worker de campaña, el HUD y el módulo WASM. Se toman hasta 25 bloques del terreno que la campaña ya tiene cargado. La publicación copia los datos una sola vez, nunca transfiere los originales ni solicita terreno para una cámara. Las órdenes posteriores no esperan al dispositivo ni vuelven a transportar esa superficie. Una sesión sin la solicitud sigue siendo válida.

Tras las panorámicas, `loadTerrain(ground)` obtiene `groundN.wgl` con el atlas de suelo de 4 MiB y las mallas de vegetación baja del bioma con sus jerarquías WVG. Los once niveles de resolución se generan una sola vez en el espacio de carga de esa textura. La cadena completa ocupa aproximadamente 5,33 MiB en la GPU y se reutiliza para la hierba. El adaptador web y el renderizador de escritorio comparten `world-camera.h`, `ground-grid.h`, `terrain-pipeline.h`, el color de niebla y los shaders HLSL de terreno. El navegador usa recorte de profundidad estándar para evitar una extensión opcional. Se conservan los búferes indexados entre dibujos y se emite un solo pase con cielo, suelo, objetos cuando estén listos, agua cuando corresponda y cabecera.

La superficie inicial usa Wild Virtual Geometry. CMake incorpora la misma versión de meshoptimizer y requiere también `geometry-selectCS.wgsl` de `wild-shaders-geometry`. En configuraciones sin red se puede fijar la carpeta del código fuente mediante `FETCHCONTENT_SOURCE_DIR_MESHOPTIMIZER`. El paquete debe incluir `licenses/meshoptimizer.txt`.

[ground-publication.h](ground-publication.h) valida el formato recibido y reutiliza espacio de trabajo para un sector. [world-sector-plan.h](../world-sector-plan.h) construye los vértices del terreno y del agua y aplica el trazado de caminos y los atributos de cobertura antes de simplificar. La dispersión de hierba usa las celdas de `Meadow` y excluye las zonas de agua. Una vez disponibles los objetos del bioma, [world-visible-plan.h](../world-visible-plan.h) reúne la cobertura a partir de la vista, el reloj y los objetos de escena en ambos destinos. Tras la carga se conservan las alturas para seleccionar el terreno y colocar objetos.

[world-terrain-geometry.h](../world-terrain-geometry.h) reúne la topología, los bordes protegidos, los pesos de simplificación y la proyección a píxeles. Con la ventana inicial de hasta 25 sectores caben todos los vértices en un índice de 16 bits. Durante la carga se reúnen los niveles completos en un lote residente y se graba un `GPURenderBundle` reutilizable. Ambos destinos calculan la esfera de cada sector y recorren los tramos visibles con el mismo código C++. WebGPU agrupa sectores residentes consecutivos en un despacho de [selectCS](../shaders/geometry.hlsl) por tramo. Los comandos activos ocupan el comienzo del búfer indirecto. El codificador borra la parte restante antes de dibujar para que el lote fijo nunca repita comandos de la vista anterior. La GPU descarta los grupos fuera de cámara y selecciona los niveles de detalle. Este lote sin instancias siempre emite `firstInstance = 0`. [geometry/dispatch.h](../geometry/dispatch.h) establece los rangos y tamaños de ambos destinos.

La prueba observa el despacho, la grabación indirecta y la ejecución del lote en el navegador antes de añadir los objetos. Gira la cámara, comprueba los rangos de comandos que se descartan y vuelve a la vista inicial sin grabar de nuevo el lote. Después comprueba que la hierba emite órdenes indirectas en el pase de color y los lotes fijos se reutilizan al repetir la vista. La exploración cambia los sectores residentes por grupos. El detalle de las mallas dentro de cada sector se selecciona por separado. El archivo de captura con sufijo `.ground-day.png` usa una hora diurna de prueba sobre el mismo relieve y `.ground-raid.png` usa la hora de la partida.

### Agua y orillas

En la misma publicación inicial, `seed` y `waterData` permiten reconstruir la superficie del agua. Cada bloque húmedo aporta su índice en la lista de terreno, el número de componentes XYZ, los triángulos locales y 97 × 97 muestras de orilla o humedal a medio metro. Los datos se copian al publicar la vista inicial. La simulación desconoce el dispositivo y sigue avanzando si se retrasa el dibujo.

El navegador comparte con Windows la preparación del lecho en `water-bed.h`, el descriptor de la superficie y los shaders `terrainVS` y `waterPS`. El adaptador enlaza los recursos de WebGPU y carga 512 KiB de mapas de pendientes y entorno solo si hay agua. Se dibuja después del suelo y antes de la cabecera. La prueba toma dos vistas de la misma cámara separadas por tres segundos de reloj visual. La diferencia de píxeles en la parte inferior detecta cambios de la imagen, pero puede incluir cielo. Durante la exploración, la cámara conserva el terreno de origen para volver sin esperar otra descarga.

### Explorar y volver al poblado

El [worker](../campaign-physics/native-worker.mjs) prepara una ventana de 5 × 5 sectores en cinco filas. Entre filas atiende órdenes de campaña. Cada sector mide 48 m. La [cámara](../camera-window.h) solicita otra ventana cuando se aleja más de 32 m de su centro en un eje. El visor conserva el terreno anterior hasta que el nuevo está listo. Si se vuelve al poblado durante la preparación, el visor descarta la respuesta tardía.

Los vértices del agua se transportan en coordenadas locales de cada sector. [GroundPublication](ground-publication.h) aplica una sola vez el desplazamiento al mundo. El HUD espera a las texturas de agua cuando una ventana las necesita y permite continuar hacia terreno seco durante la descarga.

### Objetos del bioma

Después de `await hud.loadTerrain(ground)`, llamar a `await hud.loadProps(ground)`. El suelo puede dibujarse durante la descarga. El worker entrega en el primer mensaje una copia de las instancias presentes en esos mismos bloques. Cada registro ocupa siete floats con posición mundial XYZ, escala, giro, radio y número de malla. No se envían instancias en los avances posteriores. El navegador pide solo el WGL del bioma de la sesión si hay objetos.

El empaquetador conserva las 20 mallas y sus atlas sin la textura de suelo ya entregada. Para los modelos con color de proximidad se conservan la resolución original y las coordenadas por esquina. El servidor entrega una secuencia de bloques WGL1 por atlas en una única respuesta. El navegador copia cada bloque directamente a WASM y conserva el límite de 48 MiB por reserva, incluso cuando la respuesta completa es mayor. Solo el primer bloque incluye en la reserva las instancias recibidas de la simulación. El lector valida las vistas y el orden de las mallas antes de subir cada bloque. La escena comienza a mostrar los objetos una vez que están disponibles las 20 mallas. La cadena de mipmaps usa memoria temporal reutilizable del tamaño del primer nivel reducido. El adaptador enlaza el descriptor SDL_GPU de `prop-pipeline.h` con los programas `virtualPropVS` y `propPS` generados desde HLSL. Dibuja instancias por malla en el mismo pase de terreno, antes del agua. Las instancias están en un búfer de almacenamiento y el atributo de selección proporciona sus índices absolutos.

Las mallas estáticas del bioma usan la misma jerarquía WVG y el mismo selector HLSL que SDL_GPU. El destino nativo `wild-geometry-packs` escribe también las posiciones de cada registro en `geometry-index/`, junto a `world/`. Ese índice solo se usa durante la compilación. Al configurar el navegador, `pack-ground.cjs` copia los registros originales al final de cada bloque. La palabra del byte 16 contiene la longitud total y la del byte 20 marca el inicio de WVG. El lector C++ comprueba la firma de la malla, los límites del directorio y los índices antes de admitir la página.

Cada página conserva un lote de renderizado y reutiliza sus comandos indirectos. El selector de terreno y el de objetos comparten una sola canalización de cómputo. El shader escribe `firstInstance = 0` para los objetos y el lote enlaza el rango de identificadores compactados de cada comando. Así funciona también sin solicitar la extensión opcional correspondiente. [BiomeProps](../world-prop-instances.h) valida y agrupa las instancias al recibirlas. Cada página usa solo sus grupos y conserva el orden de cada malla. El [pase solar](../world-shadow-policy.h) comparte con SDL el límite de error proyectado de 0,65 téxeles y elige el detalle según la mayor escala del grupo. Las estructuras y cultivos que cambian durante la partida todavía se dibujan directamente. La hierba reutiliza la canalización de objetos. Su página dinámica conserva capacidad entre cuadros, crece por potencias de dos y despacha solo los rangos activos. Las páginas de bioma permanecen residentes y siguen pendientes la expulsión dinámica y las supresiones posteriores.

Para verificar las seis descargas reales y el rechazo de registros alterados, ejecutar `wild-prop-pack-test --pages <directorio-de-build-web>`. El control del navegador comprueba que la segunda vista reutiliza los lotes y compara el terreno antes y después de admitir los objetos. Con `WILD_HUD_PNG` se conservan las imágenes `.ground-day.png`, `.ground-objects.png` y `.ground-raid.png`.

### Asentamiento y sombras solares

Tras cargar los objetos, llamar a `await hud.loadPlacement(ground, start.placed)` con la primera respuesta de campaña y después a `hud.lightScene()`. La publicación inicial incluye las construcciones del poblado. Las estructuras y plantas ya viajan en la respuesta de inicio. El código C++ de Windows y WASM en `world-placement-json.h` selecciona las mallas, las escalas y las etapas de cultivo. Una posición sin terreno residente se omite. Tras el inicio, pasar las publicaciones de campaña a `hud.publish`. La vista conserva las dos listas de colocación más recientes que necesita para comparar y dibujar, sin retener la respuesta completa. La simulación puede seguir enviando cambios mientras espera el navegador. La prueba usa `hud.settlePlacement()` en los puntos de captura, fuera del ciclo normal.

El empaquetador agrupa las mallas por atlas. Cada página lleva sus registros WVG originales en el orden de las mallas. Al cargarla, el lector común comprueba la identidad de cada malla frente al WGL. Solo los índices de la jerarquía se suben a la GPU. El pase de color usa el mismo selector HLSL que el terreno y la vegetación. [El plan común](../world-geometry-plan.h) calcula los márgenes de los pulsos de cultivo y el detalle de las sombras según la copia de mayor escala. Si cambia el número de instancias de una malla se vuelve a grabar el lote indirecto de esa página. Los giros de cámara conservan el lote. Genera `placement-map.inc` y los archivos `placedN.wgl` para descargar solo las páginas necesarias, una por vez. La vista puede seguir dibujándose mientras llegan los archivos. Los grupos de mallas comparten los pipelines, el sampler y las cargas de cámara y escena. Se conservan las alturas del terreno inicial para colocar los objetos posteriores. La página recibe identificadores de malla estables, incluso para los modelos sin instancias visibles en ese momento. Al cambiar una página se reescriben sus instancias agrupadas por malla. Los búferes crecen por potencias de dos. Las páginas quedan residentes hasta cerrar la superficie. La última vista completa permanece visible mientras llega una página nueva. Un cierre cancela las peticiones y descarta las respuestas tardías.

[world-instances.h](../world-instances.h) recorre las instancias de cada malla en el mismo orden para Windows y WebGPU. En las páginas de colocación, el giro de la cámara modifica la lista de identificadores visibles sin volver a cargar las transformaciones. El búfer reserva dos mitades. La primera contiene los identificadores del pase solar en orden de catálogo, incluidos los objetos fuera de cámara que afectan a la región. La segunda contiene los identificadores visibles para las sombras de contacto. Al repetirse la vista se reutiliza la selección. Los pulsos de crecimiento y multiplicación actualizan solo el intervalo de filas afectadas por malla. El selector puede mostrar hojas cuando el centro de la planta ya salió de la selección de contacto. Todas las plantas residentes mantienen la fase vigente, incluida su caducidad.

El pase solar reutiliza los búferes de objetos y dibuja con `virtualPropVS` y `sunPS` sobre una textura D32 de 2048 × 2048 (16 MiB). SDL_GPU y WebGPU comparten la proyección y la selección en [world-geometry-plan.h](../world-geometry-plan.h). Al cambiar un edificio, la región de actualización abarca su posición anterior y la nueva. Ambas rutas conservan el resto del mapa y usan el mismo `resetSunPS` de HLSL para borrar la profundidad dentro del rectángulo. Las estructuras que se solapan con él vuelven a proyectar su sombra. Los cultivos reciben luz y quedan fuera del mapa estático. La cola ordena el envío antes del siguiente cuadro sin esperar en CPU.

El verificador registra los rectángulos de WebGPU al retirar y restaurar estructuras y compara el resultado con una actualización completa a cámara y reloj fijos. Mide los despachos y comprueba la identidad de los lotes indirectos durante dos cuadros consecutivos sin cambios. También comprueba que un cambio exclusivo de cultivos conserva el mapa y que girar la cámara mantiene las transformaciones residentes.

### Actores por demanda

Tras preparar terreno, objetos y luz, llamar a `hud.startActors()` una vez y entregar la vista actual a `hud.publish`. En cada cuadro se consume la publicación más reciente. Solo se solicita un WGA a la vez. La descarga de tamaño conocido escribe en la reserva de WASM sin guardar una vista de memoria entre lecturas. El resto de la escena puede seguir dibujándose durante la descarga. El cierre cancela las solicitudes pendientes. La prueba espera a `hud.settleActors()` para las capturas.

Windows y el navegador comparten el lector de WGA, la preparación de mallas, los tiempos y capas de animación, los uniformes y los descriptores SDL_GPU. Los shaders de personajes y sombras de contacto proceden de `shaders/world.hlsl`. Las matrices de los clips y los materiales quedan en la GPU. Las poses y materiales de cada vista se agrupan en páginas reutilizables de 64 dibujos, con una escritura por página al renovar la vista. Los cambios de cámara reutilizan estas páginas.

Al recibir una campaña WGP1, entregar a `hud.publish(estado, ancho, alto, inglés, binario)` una vista Uint8Array de la sección binaria, sin cabecera ni JSON. Conservarla intacta hasta presentar o reemplazar la vista. Se puede omitir si no hay datos binarios. La presentación conserva la pareja de estado y bytes más reciente. Si el mensaje sustituido contiene una salida de recuperación todavía vigente en la misma sesión, entrega sus transformaciones al código C++ antes de sustituirlo. No encola cuadros para dibujarlos después. Al presentar, copia el bloque a WASM y los lectores compartidos de C++ separan las salidas y las matrices físicas. La lista se acepta completa o se conserva la anterior ante un error. La vista puede saltarse mensajes, mientras que la sesión de campaña valida la secuencia completa.

Los animales en caída, rodamiento o recuperación conservan las coordenadas horizontales aceptadas por navegación. El origen vertical lo fija la física, con el giro ya incorporado en las matrices. El disco de contacto sigue en el terreno. Se agrupan las paletas activas en un búfer de almacenamiento reutilizable. Las mallas del mismo cuerpo comparten su desplazamiento. Los demás actores mantienen los bancos de animación residentes. Si falta la pose de un dueño físico se omite ese animal. Al terminar el impacto, `CampaignExitQueue` conserva la última pose de salida mientras llega el modelo. `AnimalDraw` la mezcla con el movimiento ordinario durante 0,30 s de simulación. Cambiar de sesión o retroceder el reloj descarta el historial. No se repite una salida al dibujar de nuevo la misma publicación.

El presentador utiliza el mismo muestreo C++ de las bestias que SDL3. Antes del primer WGA de cada especie pide los archivos de movimiento y apoyo al mismo origen que el worker. Comprueba el orden de los huesos al admitir el WGA. Los dos módulos WASM tienen memorias independientes y cada uno retiene sus datos decodificados. Los bancos WGA siguen completos. El límite de muestreo ordinario es de 128 animales por vista.

El catálogo incluye cuatro perfiles de granjero, cinco especies y el guardián. La política de [ActorDemand](../world-composition.h) da prioridad al guardián y después a las bestias. Entre iguales se conserva el orden de publicación. Un modelo solicitado sigue en memoria aunque quede fuera de cámara. Tras 15 segundos de reloj real sin demanda, se retira como máximo un modelo por cuadro. Al volver se recarga el WGA, con su WGF si es el guardián. Se conservan el banco de movimiento de cada especie y los datos de voz de la sesión. La retirada libera los recursos del modelo sin esperar a la GPU. El navegador puede mantener la memoria ya reservada por WASM para reutilizarla.

Una descarga que termina después de desaparecer su última referencia se descarta antes de subirla. En las estadísticas de `settleActors()`, `models` cuenta instalaciones acumuladas y `bytes` incluye descargas descartadas. La preparación y el envío al terminar una descarga siguen siendo síncronos. La prueba de Edge adelanta solo el reloj de residencia, retira y vuelve a cargar animales y guardián, comprueba los dibujos, los rayos y los gestos faciales, y verifica que se reutilizan los bancos de movimiento. Estas comprobaciones no miden la fluidez.

### Efectos de defensa

La publicación de actores incluye `defense.effects` con las posiciones, radios y edades confirmadas. La vista C++ utiliza el mismo lector de filas, generador de vértices, descriptor SDL_GPU y fuentes `defenseVS` y `defensePS` de `shaders/world.hlsl` que Windows. La superficie web interpola sobre los bloques de terreno residentes. No duplica sus alturas ni pide trabajo a la simulación.

El pase se prepara con el terreno y dibuja después del agua con mezcla alfa y prueba de profundidad sin escritura. En navegador se activa el recorte de profundidad habitual de WebGPU porque el dispositivo se solicita sin la extensión opcional `depth-clip-control`. La capacidad del búfer se reutiliza. Al recibir una lista vacía se descarta el recuento anterior y los giros de cámara solo actualizan los uniformes del pase.

El control de imagen quita temporalmente una clase de efecto en la vista y vuelve a dibujar el mismo estado completo. Exige una variación de vértices y de píxeles bajo el HUD. El escudo tarda 0,35 s en empezar a aparecer y 0,90 s en alcanzar su opacidad estable. La prueba usa el reloj confirmado de una incursión independiente para no cambiar el guardado del ataque. La publicación `gesture` identifica una invocación por su instante, origen, contacto y clase de hechizo. El navegador pide `guardian.wga` cuando lo necesita. Si tarda en llegar, las demás vistas siguen avanzando. Una llegada posterior a los 2,2 s de la invocación deja el recurso disponible para la siguiente sin volver a mostrar el gesto caducado.

El guardián comparte con Windows el lector C++, las poses WGA, los emisores en las manos, el trazado de haces y los parámetros del vórtice. Al acercarse o alejarse se recalcula el grosor de los haces que lo requieren. El vórtice se dibuja tras la defensa, con mezcla aditiva, profundidad sin escritura y vértices procedurales generados por `shaders/vortex.hlsl`. En ataque y escudo el control web conserva la cámara y compara la misma publicación sin invocación, con el guardián y sus haces, y con el vórtice activado. La invocación usa también el banco facial WGF. El tutorial usa el retrato animado y la guía de colocación.

### Expresión del guardián

El sitio debe ofrecer Web Crypto y respuestas con cuerpo en flujo. Al terminar el WGA, la carga calcula su SHA-256 con Web Crypto y pide `actors/guardian.wgf` únicamente para el guardián. El paquete tiene un límite de 16 MiB. El lector C++ comprueba el identificador de contenido, las cuatro mallas y los intervalos de deformación antes de instalar el modelo. Pasa los desplazamientos a la GPU y conserva los nombres y los intervalos. La copia de carga y las pistas de voz se liberan al salir del instalador. La reserva de subida permanece privada hasta la admisión. La campaña sigue publicando durante la descarga y un gesto caducado nunca se reproduce al llegar los recursos.

Windows y el navegador comparten el cálculo de las expresiones, el uniforme facial de 272 bytes y el shader `speakingVS` de `world.hlsl`. Se crea el par de pipelines opaco y transparente al instalar la primera cara. El control web mantiene fijos el gesto, la cámara, la iluminación y el vórtice mientras activa y desactiva únicamente la expresión. Comprueba los canales activos y la imagen por debajo del HUD. El control compara el gesto del ataque y el del escudo.

## Compilación

Se ha probado con Emscripten 3.1.64 y cabeceras SDL 3.4.22. Usar la versión de `webgpu.h` del SDK. Este primer destino usa su API `USE_WEBGPU`. No se ha comprobado la compatibilidad con otras revisiones de Dawn. Partir de la raíz de Wild Runtime, con el entorno emsdk activo y los artefactos WGSL de la UI y el mundo del proyecto de shaders. El atlas indicado debe tener a su lado el directorio `world` con las dos panorámicas, water-slope.rgba, environment-day.rgba, environment-night.rgba y los paquetes biome0.wgl a biome5.wgl y village0.wgl a village4.wgl. También necesita wild-labs.wgl junto al atlas, el directorio de json.hpp y las reglas de cultivo generadas al configurar el proyecto nativo. No modificar esos artefactos.

```sh
emcmake cmake -S webgpu -B "$GPU" -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DWILD_SDL_INCLUDE="$SDL_INCLUDE" -DWILD_WGSL_DIR="$SHADERS/generated" \
  -DWILD_JSON_DIR="$JSON_INCLUDE" -DWILD_RULES_DIR="$NATIVE_BUILD/generated" \
  -DWILD_UI_ATLAS="$NATIVE_BUILD/bin/Release/wild-ui.wgu"
cmake --build "$GPU"
cmake --build "$GPU" --target wild-webgpu-actors
```

Solo para comparar con la simulación anterior desde `verify.cjs`, usar el directorio de compilación nativo con sus cabeceras de movimiento generadas, y un directorio de salida web nuevo. El primer bloque usa el compilador Emscripten y el segundo usa el compilador de escritorio. Los scripts de empaquetado y el servidor local de pruebas usan Node en desarrollo. En el navegador solo se necesitan archivos estáticos con tipos MIME de módulos JS y WebAssembly, servidos por HTTPS o localhost.

```sh
emcmake cmake -S campaign-physics -B "$PHYSICS" -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DWILD_JSON_DIR="$JSON_INCLUDE" -DWILD_GENERATED_DIR="$NATIVE_BUILD"
cmake --build "$PHYSICS" --target wild-campaign-worker
cmake -S . -B "$NATIVE_BUILD" -DWILD_CAMPAIGN_WASM_DIR="$PHYSICS" -DWILD_WEB_CAMPAIGN_DIR="$WEB"
cmake --build "$NATIVE_BUILD" --target wild-web-campaign
node --test webgpu/placement-stream-test.mjs webgpu/actor-stream-test.mjs
node webgpu/verify.cjs "$GPU" "$WEB" "$NATIVE_BUILD/raid-motion.json" "$PLAYWRIGHT_CORE" msedge
```

El objetivo `wild-webgpu-actors` copia los diez WGA de escritorio y el banco facial del guardián al subdirectorio `actors/`. Para pruebas locales se puede omitir esa copia si se define `WILD_ACTOR_DIR` con la ruta absoluta de la carpeta de actores de escritorio al ejecutar `verify.cjs`. Servir también `actor-stream.mjs`, los archivos `actors/*.wga` y `actors/guardian.wgf`, y los recursos de campaña `engine/motion-packs/*.{wgm2,wgs1}` en la página de prueba.

`PLAYWRIGHT_CORE` es la ruta absoluta al módulo de pruebas. El servidor temporal expone exclusivamente los archivos necesarios en loopback. La partida de prueba con incursión activa queda fuera del paquete. Para integrar en otro sitio conservar las rutas relativas de los archivos de `$WEB` y servir los archivos de la lista permitida de `verify.cjs`, incluidos los módulos de ejecución, `selector.wgu`, las ampliaciones `full-biomeN.rgba` y `full-cultureN.rgba`, los JSON de inicio, `index.html`, `hud.mjs`, `placement-stream.mjs`, `hud.wgu`, `sky-day.rgba`, `sky-night.rgba`, `water-slope.rgba`, `environment-day.rgba`, `environment-night.rgba`, `groundN.wgl` y `propsN.wgl` para N de 0 a 5, los paquetes `placedN.wgl` generados, `wild-webgpu.js` y `wild-webgpu.wasm` del directorio gráfico. La página es un banco de validación. Comprueba los colores de un cuadro de prueba y el dibujo de la cabecera en tres resoluciones. El verificador conecta la cabecera a una partida, mantiene las publicaciones durante los impactos, comprueba el cambio al amanecer y compara la misma zona después de reabrir el guardado. La prueba separa un cambio de saldo con cámara fija de los cambios por rotación y noche. Para comparar con el control nativo `checkSky`, definir `WILD_HUD_PNG` con una ruta de captura. Los archivos adicionales de día, noche y giro usan 640 × 360 y los mismos ángulos. Excluir la franja del HUD al comparar. Solo el banco de validación lee píxeles y espera a la cola de la GPU.

## Contrato de campaña

Crear un worker de tipo módulo por sesión con `campaign-worker.mjs`. Enviar un único mensaje pendiente `{id,command}` con identificador entero positivo y acción de comienzo `{action:"start",snapshot}`. El guardado es una cadena. Esperar una respuesta `{id,frame}` con un ArrayBuffer transferido. La cabecera WGP1 ocupa 12 bytes, con longitudes de JSON UTF-8 y bloque de poses en dos enteros de 32 bits little-endian después de la firma ASCII. Verificar los recibos de avance antes de enviar tiempo adicional. Finalizar con `{action:"close"}` y esperar `{id,closed:true}`. Tratar un error como fatal y liberar el worker.

Las rutas de recursos se resuelven desde el módulo. Se descargan 22 archivos de movimiento al iniciar para mantener síncrona la admisión. Al primer uso, MEMFS recibe la propiedad de los bytes y se elimina la referencia de la caché. Falta medir coste de arranque y memoria, y decidir la residencia por demanda. Ninguna orden consulta el dispositivo gráfico.

### Tutorial en la superficie de validación

El consumidor de actores recibe la lectura confirmada y el idioma junto a la vista. Solo viajan el texto y los campos de presentación. El perfil sigue en la autoridad. El retrato solicita el guardián al mismo cargador que los hechizos. Comparte las mallas, el sombreador HLSL y el panel compacto de Windows. La última región de uniformes se actualiza con el reloj de presentación mientras la campaña está pausada. El vórtice del retrato y el del mundo tienen uniformes distintos para coexistir en un mismo pase. Al desaparecer el retrato cesa el repintado continuo.

Para la comprobación en Edge, define WILD_TUTORIAL_SITES con la ruta absoluta de generated/world-sites.h del build nativo antes de ejecutar verify.cjs. El objetivo wild-webgpu-tutorial prepara los recursos de voz y gestos. WILD_TUTORIAL_DIR admite una carpeta alternativa con esos recursos. WILD_HUD_PNG activa capturas. El arnés abre un terreno aleatorio y el primer poblado generado desde el selector, con un perfil de prueba y sesiones independientes en español e inglés. Comprueba los dos primeros mensajes con audio, expresión facial, cambio de página y tamaño, entrada por puntero y teclado y liberación al cerrar.

Llama a hud.enableGuide() desde una interacción del jugador para habilitar Web Audio. Conecta tutorialInput(canvas, hud, send) a la misma superficie e invoca controls.publish(state) y hud.publish con el estado confirmado. La promesa de send se resuelve tras presentar la respuesta del Worker. Al salir, llama a controls.close() y hud.close(). La simulación no espera al audio ni al modelo. C++ recibe el reloj de reproducción y calcula el gesto y el rostro. La primera voz espera a que el retrato esté visible y a que termine el intento de cargar los gestos. Si falla la preparación de gestos, sigue con la pose de reposo. Cambiar o cerrar la lectura cancela el inicio pendiente. El arnés envía cada orden de avance al Worker tras la interacción real con la lectura en pantalla. El controlador escucha el final natural de la locución para solicitar el avance automático, salvo en contratación. Una interrupción manual conserva su propia orden. Al seleccionar una herramienta, el host solicita tutorialGuide a la campaña y publica la respuesta confirmada con guide. El objetivo solo se muestra mientras esa publicación siga vigente. El arnés verifica el centro, con fin natural en español y cierre manual en inglés. La captura site-es muestra el destino. El tutorial web permite seleccionar el centro con B y la siembra con C. Intro acepta el lugar confirmado por el motor y usa el primer cultivo en la siembra guiada. N construye en el lugar recomendado para el centro. Tras cerrar manualmente una locución se respeta la ausencia de señalización. Los botones Construir y Cultivar activan las mismas herramientas. Con una herramienta activa, pulsa directamente sobre el terreno o usa la opción sugerida si está disponible. Cancelar o Esc vuelve al selector. Un rechazo de la campaña permite volver a intentarlo.

Para mantener alineados los controles y la imagen, publica primero el estado con controls.publish y luego con hud.publish antes del próximo cuadro. La posición CSS del puntero se convierte a píxeles del lienzo. El módulo C++ usa la cámara del cuadro presentado y las alturas residentes con el mismo trazado de rayo de Windows. Se descartan movimientos de arrastre, pulsaciones sin soltar en el mismo control, cambios de tamaño sin un cuadro nuevo y rayos sin terreno válido. La simulación recibe únicamente la orden de juego y decide si la acepta.

Con el tutorial conectado y sin una lectura o contratación abierta, arrastra con el botón izquierdo para desplazar la cámara, usa el derecho para girar y la rueda o las teclas + y − para acercar o alejar. R recupera el encuadre de partida. A más de 24 m del origen también aparece **Al centro** si hay espacio en pantalla. En pantalla táctil, un dedo desplaza y dos dedos permiten girar y cambiar la distancia. Un arrastre cancela la colocación incluso si se vuelve al punto de inicio. El controlador restaura el comportamiento táctil del lienzo al cerrarse.

La vista C++ calcula la altura al dibujar, una vez por cuadro con movimiento. El punto de terreno corresponde al último cuadro presentado. Mover la cámara durante el vuelo del guardián permite apartarse de su encuadre sin cambiar el destino recomendado. hud.view restablece la dirección de referencia. La prueba de navegador compara puntos de terreno antes y después del movimiento, recupera el encuadre con R y comprueba la construcción y la siembra libres en una cámara desplazada.

En contratación, los botones de las cuatro tarjetas permiten sumar y restar con el puntero. Las teclas 1–4 suman y Mayús con la misma tecla resta. Re Pág y Av Pág cambian la página del texto. Intro confirma la selección. Los salarios provienen de la publicación de campaña. El host web de prueba carece de menú de regreso y omite ese botón. La prueba española usa la guía y la inglesa interrumpe la voz y siembra libremente. Ambas contratan, cierran basic.work y comprueban que continúa el reloj. WILD_HUD_PNG guarda capturas de las dos rutas.

## Panel de partida

El puntero y el primer contacto táctil actualizan la mira con la cámara y la superficie que usa Windows. La vista previa se dibuja en el pase de efectos de WebGPU. Apuntar no envía órdenes. Al escoger una herramienta nueva se retira el rechazo anterior para poder leer la instrucción vigente. Las órdenes por coordenadas, incluido Escudo, no arrastran el identificador de un objetivo anterior.

El recorrido nocturno de `verify.cjs` guarda una copia de la incursión en IndexedDB con un UUID nuevo. Comprueba en pausa el foco de amenaza, el aro de Ataque y la elección de la bestia. Un Escudo que solapa al animal debe rechazarse sin agotar el hechizo. El segundo intento protege un cultivo cercano. El guardado del día 8 solo comprueba Despertar bloqueado porque su progreso es cero.

El navegador utiliza WorldControls para el menú, las tarjetas, los objetivos y la confirmación de salida. HudActions sitúa la columna y el medidor en las dos plataformas. El tutorial atenúa los controles bloqueados y reserva la pulsación para la herramienta indicada. La contratación inicial conserva su propio panel. Durante la partida libre se usan los permisos, la energía y los objetivos de la última publicación del Worker. La autoridad vuelve a validar cada orden.

Conecta tutorialInput(canvas, hud, send, playback, {back, save}) al iniciar la sesión. El anfitrión debe proporcionar back para cerrar la partida y volver a su menú tras la confirmación. La función opcional save recibe el JSON del punto de control y tiene prioridad sobre store. Si se omiten ambos, el navegador solicita una descarga. El banco de prueba usa IndexedDB y pasa únicamente el identificador de la ranura a la siguiente página. Escape cancela la herramienta o el panel actual, y abre Menú si no hay ninguno. B, C, M y H abren construcción, cultivo, magias y contratación adicional cuando estén disponibles.

El reloj se suspende mientras hay un panel abierto y conserva la pausa manual. Las órdenes que llegan durante un avance esperan a su confirmación. Si entre tanto se bloquea la partida, se descarta la orden pendiente. La presentación nunca decide si se ha gastado energía o dinero.

### Sonidos de eventos

El navegador comparte con Windows los 24 nombres y prioridades de `event-cues.inc`. Antes de configurar WebGPU, prepara junto al atlas nativo los archivos Ogg Opus de `defense/` y `media/click.opus`. CMake genera el catálogo y copia únicamente los archivos seleccionados en `effects/`. El menú y la película no precargan esos efectos.

Cada respuesta confirmada del Worker entrega sus efectos una vez. Redibujar, redimensionar y recuperar una partida no disparan eventos anteriores. La voz y los efectos comparten el contexto Web Audio. Desactivar el sonido en portada evita abrirlo. La descarga y la decodificación son asíncronas. Se admiten cuatro voces de efectos simultáneas, con prioridad para las alertas, 180 ms entre repeticiones y 500 ms de vigencia por evento. La caché conserva hasta 16 MiB de muestras decodificadas, aparte de los sonidos en reproducción y las decodificaciones pendientes.

Las pruebas de Edge siguen cada efecto Opus desde la respuesta HTTP hasta el inicio de su fuente de audio. También reconocen los motivos de partida en Opus.

### Motivos de partida

Configura `WILD_WEB_MUSIC_DIR` con el directorio convertido para SDL3. Por defecto se busca `gameplay-music` junto a `wild-ui.wgu`. Si falta `cortes.json`, CMake genera la versión sin motivos. Si existe, exige los 22 archivos Opus de cada banco A y B bajo `audio/`, con los nombres del selector compartido. Al cambiar de paquete vuelve a configurar antes de ejecutar `stage-play.cjs`. La distribución incluye los 44 cortes habilitados y excluye los archivos Opus sobrantes y el ZIP original. Si además está presente el índice de las pistas continuas, se incluye el paquete de música descrito a continuación.

La sesión solicita `musicEvents` al Worker. La primera respuesta fija el punto de partida y las posteriores aportan los eventos confirmados. `GameplayMusicInbox` y `gameplay_cues::Selection` en WASM aplican las mismas reglas de prioridad y repetición que en SDL3. Al amanecer se usa el banco del día que termina. Las actualizaciones sin eventos ni cambios relevantes se quedan en el navegador.

Web Audio prepara en serie cinco avisos del banco activo a partir del segundo 270 o durante una incursión. Reserva hasta 12 MiB de caché decodificada para ellos. La alerta y la retirada ordinarias solo se sustituyen cuando arranca su motivo a tiempo. El resto de cortes se carga a demanda. Se conserva una frase en espera, una activa y hasta 80 ms de la anterior al sustituirla. El límite de caché excluye esas voces, las descargas y las decodificaciones pendientes.

Pausar, abrir un panel o esconder la pestaña conserva la posición del motivo. El amanecer y el desenlace pueden sonar mientras el juego espera la respuesta del jugador. Salir cancela las solicitudes y descarta las decodificaciones tardías. Se usa el volumen musical inicial de SDL3 (55 %) junto al interruptor general de sonido. Los avisos urgentes no esperan a la pista de fondo.

### Música continua

Cuando `WILD_WEB_MUSIC_DIR` contiene tanto `cortes.json` como `index.json`, CMake verifica cada WRS contra su SHA-256 en el índice. La distribución añade `score/index.json` y los dos bancos de SDL3 `score/a.wrs` y `score/b.wrs`. El servidor debe conservar los bytes originales y atender peticiones HTTP Range con estado 206 y cabecera Content-Range. Si devuelve archivos completos o el decodificador produce un formato incompatible, la música de fondo se desactiva para esa sesión. La campaña, los efectos y las voces pueden continuar.

C++ selecciona el banco y la mezcla de día, noche o incursión con `GameplayMusicProjection`. Para cada tramo, WASM proporciona las posiciones y ganancias de las pistas activas según el índice a 48 kHz. El final enlaza con la cabecera mediante el mismo fundido que SDL3. La cabecera ya reproducida se salta al volver al principio. En el navegador las transiciones de escena interpolan niveles durante medio segundo. La versión web aún no implementa los cambios escalonados por compás de la variante nativa.

Web Audio programa cada grupo de pistas con un instante de inicio común. Solicita únicamente los intervalos de audio Opus necesarios, con hasta tres descodificaciones simultáneas por grupo y 1,5 s de anticipación. Las voces ya programadas retienen su audio hasta terminar. Si la red llega tarde, todas las pistas se reanudan juntas y puede oírse una pausa. El reloj musical sigue el tiempo de escucha, incluso a velocidad de juego ×5. Los motivos atenúan la música según la prioridad compartida. Pausar detiene las fuentes, cancela las solicitudes pendientes y conserva la posición. Al salir se descarta la posición.

Para comprobar ambos empalmes compila `webgpu/score-test.cpp` como C++17 con la ruta de `json.hpp` en los directorios de inclusión y pasa la ruta de `score/index.json` al ejecutable. Las pruebas de módulos usan la variable de entorno `WILD_WEB_MUSIC_DIR` para verificar las ventanas del índice contra los bancos WRS locales.

### Audio de campo

Windows y WASM comparten el catálogo de siete muestras, la atenuación desde el objetivo de la cámara y el control de tareas de `field-sounds.h`. La respuesta del Worker distingue siembra, riego y cosecha. Se procesa cada grupo de marcadores una vez, antes de que otra respuesta actualice la vista. El mezclador recibe identificadores de voz, índices de muestra y ganancia. No interviene en la simulación.

El navegador comparte el contexto de la narración y descarga las muestras bajo demanda. La caché de campo tiene un límite propio de 8 MiB decodificados. Una tarea nueva retira las voces de la anterior, incluso si su decodificación aún está en curso. Los sonidos breves caducan a los 250 ms. Al abrir un panel o pausar se interrumpe el audio de campo. Al volver, la regadera puede arrancar de nuevo si sigue activa. Los contactos ya emitidos quedan consumidos.

Para verificar el sonido de la cosecha al reabrir, ejecuta `wild-native-session-test --farm-saves DIRECTORIO_NUEVO` y asigna ese directorio a `WILD_NATIVE_HARVEST`. La prueba importa `before-pick.json` y `after-pick.json` por el selector del juego y comprueba el rechazo de una copia sin poblados. Usa un perfil temporal. Los guardados quedan fuera de la distribución.

### Despertar en una partida avanzada

Con WILD_TUTORIAL_SITES y WILD_TUTORIAL_DIR configurados, WILD_AWAKENING_SAVE puede apuntar a una copia JSON de una partida con carga completa, sin pausa de contratación, sin impacto en curso y con un cultivo o muro elegible a la vista. verify.cjs la abre en un perfil temporal de Edge, selecciona un objetivo por puntero y comprueba la cancelación por defecto, el gasto único, la geometría del aro, el guardado y la reanudación tras recargar la página. El archivo original permanece intacto. Las capturas opcionales se llaman bless-confirm y bless-spent.

Para reproducir el caso del amanecer, parte de sabana712-wave-awakening.json.gz del árbol de recursos y usa la secuencia repelWave de tests/guardian-campaign-player.test.js. Tras repeler la incursión del día 7, contrata siete granjeras mayores al comenzar el día 8. Antes de bendecir, solicita snapshot con nativeAuthorityCheckpoint activo y physicsCheckpoint en encoded. Prepara la copia con prepareWorkerCheckpoint y comprueba que savedNativeAuthorityOptions la admite. La carga se obtiene jugando la incursión.
