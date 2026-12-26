# Wild Renderer en WebGPU

## Alcance

La aplicación SDL3 de Windows y la prueba web construyen el mismo descriptor público de SDL_GPU en `ui-pipeline.h`. Windows lo entrega a SDL con sus shaders de Direct3D. En el navegador, `pipeline.h` traduce el estado a la API C de WebGPU y enlaza los módulos generados desde `shaders/ui.hlsl`. La prueba usa cabeceras SDL3, sin un controlador WebGPU de SDL ni un motor de escenas adicional. La superficie procede del canvas de Emscripten.

El adaptador admite el subconjunto de estados implementado explícitamente. Rechaza, entre otros, las tiras sin formato de índice, wireframe, stencil y sesgo de profundidad. La UI tiene Z constante en cero y activa el recorte de profundidad para funcionar sin la extensión opcional de clamp. El pase de cielo usa el descriptor SDL_GPU de `sky-pipeline.h` y los artefactos generados de `screenVS` y `skyPS` de `shaders/world.hlsl`. `world-scene.h` comparte el bloque de escena, dirección de cámara y transición de noche con Windows. La cámara recibe una dirección mundial mediante `view(x,y,z)`, con Y hacia arriba y campo vertical de 40°. El cielo se dibuja antes de la interfaz en el mismo pase de color y profundidad D32, con un único envío por cuadro.

La cabecera de partida usa la misma función C++ de Wild UI que en Windows para el reloj, el saldo y el día. El empaquetador extrae las tres placas, el blanco y los glifos del atlas nativo. Conserva sus métricas y vuelve a colocar los recortes para evitar descargar los menús y las ilustraciones de las demás pantallas.

`hud.mjs` recibe valores confirmados con `publish(estado, ancho, alto, inglés)`. Conserva únicamente el último día, hora, saldo y parámetros de pantalla hasta el siguiente cuadro del navegador. La campaña sigue en su worker, incluso si se omite un dibujo. `ui-pass.h` conserva la textura, el sampler y el pipeline, amplía el búfer de vértices cuando se agota y reemplaza la profundidad cuando cambia el tamaño. El HUD puede aparecer antes de las panorámicas. `loadSky()` solicita los archivos de día y noche en serie y al terminar solicita un nuevo cuadro aunque la simulación esté parada. Los dos mapas originales RGBA8 sRGB de 2048 × 1024 ocupan 16 MiB de datos. Se libera la reserva temporal de WASM después del envío, aunque el tamaño de la memoria lineal puede conservar su máximo. Queda el resto de la interfaz.

## Primera superficie de campaña

El mensaje de arranque admite `initialTerrain: true` junto a `id` y `command`. La respuesta añade `ground`, con el bioma, el punto de interés y un Float32Array transferible. Cada bloque contiene dos coordenadas enteras, 49 × 49 alturas y 49 × 49 triples RGB. Se toman hasta 25 bloques del terreno que la campaña ya tiene cargado. La publicación copia los datos una sola vez, nunca transfiere los originales ni solicita terreno para una cámara. Las órdenes posteriores no esperan al dispositivo ni vuelven a transportar esa superficie. Una sesión sin la solicitud sigue siendo válida.

Tras las panorámicas, `loadTerrain(ground)` obtiene únicamente la textura del bioma, extraída del WGL original. Los once niveles de resolución se generan una sola vez en el espacio de carga de esa textura. La cadena completa ocupa aproximadamente 5,33 MiB en la GPU con una descarga de 4 MiB. El adaptador web y el renderizador de escritorio comparten `world-camera.h`, `ground-grid.h`, `terrain-pipeline.h`, el color de niebla y los shaders HLSL de terreno. El navegador usa recorte de profundidad estándar para evitar una extensión opcional. Se conservan los búferes indexados entre dibujos y se emite un solo pase con cielo, suelo, objetos cuando estén listos, agua cuando corresponda y cabecera.

La prueba usa la malla de resolución completa para validar las entradas del shader. Todavía faltan la selección de geometría virtual, los cambios de residencia y de relieve, los mapas de detalle y la hierba densa. El archivo de captura con sufijo `.ground-day.png` usa una hora diurna de prueba sobre el mismo relieve y `.ground-raid.png` usa la hora de la partida.

### Agua y orillas

En la misma publicación inicial, `seed` y `waterData` permiten reconstruir la superficie del agua. Cada bloque húmedo aporta su índice en la lista de terreno, el número de componentes XYZ, los triángulos locales y 97 × 97 muestras de orilla o humedal a medio metro. Los datos se copian al publicar la vista inicial. La simulación desconoce el dispositivo y sigue avanzando si se retrasa el dibujo.

El navegador comparte con Windows la preparación del lecho en `water-bed.h`, el descriptor de la superficie y los shaders `terrainVS` y `waterPS`. El adaptador enlaza los recursos de WebGPU y carga 512 KiB de mapas de pendientes y entorno solo si hay agua. Se dibuja después del suelo y antes de la cabecera. La prueba toma dos vistas de la misma cámara separadas por tres segundos de reloj visual. La diferencia de píxeles en la parte inferior detecta cambios de la imagen, pero puede incluir cielo. Siguen pendientes los límites visibles de la superficie inicial cuando hay huecos de residencia.

### Objetos del bioma

Después de `await hud.loadTerrain(ground)`, llamar a `await hud.loadProps(ground)`. El suelo puede dibujarse durante la descarga. El worker entrega en el primer mensaje una copia de las instancias presentes en esos mismos bloques. Cada registro ocupa siete floats con posición mundial XYZ, escala, giro, radio y número de malla. No se envían instancias en los avances posteriores. El navegador pide solo el WGL del bioma de la sesión si hay objetos.

El empaquetador conserva las 20 mallas y sus atlas sin la textura de suelo ya entregada. El lector valida las vistas prestadas sobre el bloque WGL1 antes de la subida. La cadena de mipmaps usa memoria temporal reutilizable del tamaño del primer nivel reducido. El adaptador enlaza el descriptor SDL_GPU de `prop-pipeline.h` con los programas `virtualPropVS` y `propPS` generados desde HLSL. Dibuja instancias por malla en el mismo pase de terreno, antes del agua. Las instancias están en un búfer de almacenamiento y el atributo de selección proporciona sus índices absolutos.

Este control usa la geometría fuente y una selección estática para verificar la ruta gráfica. Todavía no ejecuta la selección indirecta de Wild Virtual Geometry, ni actualiza la residencia o las supresiones posteriores. Falta la hierba densa. La verificación compara una cámara fija antes y después de incorporar los objetos. Con `WILD_HUD_PNG` se conservan las imágenes `.ground-day.png`, `.ground-objects.png` y `.ground-raid.png`.

### Asentamiento y sombras solares

Tras cargar los objetos, llamar a `await hud.loadPlacement(ground, start.placed)` con la primera respuesta de campaña y después a `hud.lightScene()`. El worker añade solo los datos de las construcciones del poblado a la publicación de terreno. Las estructuras y plantas ya viajan en la respuesta de inicio. El código C++ de Windows y WASM en `world-placement-json.h` selecciona las mallas, las escalas y las etapas de cultivo. Una posición sin terreno residente se omite. Tras el inicio, pasar las publicaciones de campaña a `hud.publish`. La vista conserva las dos listas de colocación más recientes que necesita para comparar y dibujar, sin retener la respuesta completa. La simulación puede seguir enviando cambios mientras espera el navegador. La prueba usa `hud.settlePlacement()` en los puntos de captura, fuera del ciclo normal.

El empaquetador agrupa las mallas por atlas. Genera `placement-map.inc` y los archivos `placedN.wgl` para descargar solo las páginas necesarias, una por vez. La vista puede seguir dibujándose mientras llegan los archivos. Los grupos de mallas comparten los pipelines, el sampler y las cargas de cámara y escena. Se conservan las alturas del terreno inicial para colocar los objetos posteriores. La página recibe identificadores de malla estables, incluso para los modelos sin instancias visibles en ese momento. Al cambiar una página se reescriben sus instancias agrupadas por malla. Los búferes crecen por potencias de dos. Las páginas quedan residentes hasta cerrar la superficie. La última vista completa permanece visible mientras llega una página nueva. Un cierre cancela las peticiones y descarta las respuestas tardías.

El pase solar reutiliza los búferes de objetos y dibuja con `virtualPropVS` y `sunPS` sobre una textura D32 de 2048 × 2048 (16 MiB). La cola ordena este envío antes del siguiente cuadro sin esperar en CPU. Windows y WASM comparten el cálculo de la matriz solar y hasta doce luces de entrada en `world-sun.h`. Como en SDL3, el mapa solar se vuelve a dibujar al cambiar las estructuras. Las variaciones de cultivo por sí solas conservan el mapa anterior, por lo que su sombra puede quedar desactualizada hasta el próximo cambio de estructura. El verificador compara la zona bajo la cabecera con la cámara y el reloj fijos, primero al añadir el asentamiento y luego al activar las sombras. Las capturas opcionales llevan los sufijos `.ground-village.png` y `.ground-sun.png`. El control detecta diferencias, sin atribuirlas a cada malla por separado.

### Actores por demanda

Tras preparar terreno, objetos y luz, llamar a `hud.startActors()` una vez y entregar la vista actual a `hud.publish`. En cada cuadro se consume la publicación más reciente. Solo se solicita un WGA a la vez. La descarga de tamaño conocido escribe en la reserva de WASM sin guardar una vista de memoria entre lecturas. El resto de la escena puede seguir dibujándose durante la descarga. El cierre cancela las solicitudes pendientes. La prueba espera a `hud.settleActors()` para las capturas.

Windows y el navegador comparten el lector de WGA, la preparación de mallas, los tiempos y capas de animación, los uniformes y los descriptores SDL_GPU. Los shaders de personajes y sombras de contacto proceden de `shaders/world.hlsl`. Las matrices de los clips y los materiales quedan en la GPU. Las poses y materiales de cada vista se agrupan en páginas reutilizables de 64 dibujos, con una escritura por página al renovar la vista. Los cambios de cámara reutilizan estas páginas.

Al recibir una campaña WGP1, entregar a `hud.publish(estado, ancho, alto, inglés, binario)` una vista Uint8Array de la sección binaria, sin cabecera ni JSON. Conservarla intacta hasta presentar o reemplazar la vista. Se puede omitir si no hay datos binarios. La presentación conserva la pareja de estado y bytes más reciente. Si el mensaje sustituido contiene una salida de recuperación todavía vigente en la misma sesión, entrega sus transformaciones al código C++ antes de sustituirlo. No encola cuadros para dibujarlos después. Al presentar, copia el bloque a WASM y los lectores compartidos de C++ separan las salidas y las matrices físicas. La lista se acepta completa o se conserva la anterior ante un error. La vista puede saltarse mensajes, mientras que la sesión de campaña valida la secuencia completa.

Los animales en caída, rodamiento o recuperación conservan las coordenadas horizontales aceptadas por navegación. El origen vertical lo fija la física, con el giro ya incorporado en las matrices. El disco de contacto sigue en el terreno. Se agrupan las paletas activas en un búfer de almacenamiento reutilizable. Las mallas del mismo cuerpo comparten su desplazamiento. Los demás actores mantienen los bancos de animación residentes. Si falta la pose de un dueño físico se omite ese animal. Al terminar el impacto, `CampaignExitQueue` conserva la última pose de salida mientras llega el modelo. `AnimalDraw` la mezcla con el movimiento ordinario durante 0,30 s de simulación. Cambiar de sesión o retroceder el reloj descarta el historial. No se repite una salida al dibujar de nuevo la misma publicación.

El presentador utiliza el mismo muestreo C++ de las bestias que SDL3. Antes del primer WGA de cada especie pide los archivos de movimiento y apoyo al mismo origen que el worker. Comprueba el orden de los huesos al admitir el WGA. Los dos módulos WASM tienen memorias independientes y cada uno retiene sus datos decodificados. Los bancos WGA siguen completos. El límite de muestreo ordinario es de 128 animales por vista.

El catálogo incluye cuatro perfiles de granjero y cinco especies. Faltan el guardián, la actuación completa, los niveles de textura y la expulsión de modelos. La preparación y la subida al terminar una descarga todavía son síncronas. La prueba compara el mismo encuadre con y sin personajes para comprobar visibilidad. No mide la fluidez.

### Efectos de defensa

La publicación de actores incluye `defense.effects` con las posiciones, radios y edades confirmadas. La vista C++ utiliza el mismo lector de filas, generador de vértices, descriptor SDL_GPU y fuentes `defenseVS` y `defensePS` de `shaders/world.hlsl` que Windows. La superficie web interpola sobre los bloques de terreno residentes. No duplica sus alturas ni pide trabajo a la simulación.

El pase se prepara con el terreno y dibuja después del agua con mezcla alfa y prueba de profundidad sin escritura. En navegador se activa el recorte de profundidad habitual de WebGPU porque el dispositivo se solicita sin la extensión opcional `depth-clip-control`. La capacidad del búfer se reutiliza. Al recibir una lista vacía se descarta el recuento anterior y los giros de cámara solo actualizan los uniformes del pase.

El control de imagen quita temporalmente una clase de efecto en la vista y vuelve a dibujar el mismo estado completo. Exige una variación de vértices y de píxeles bajo el HUD. El escudo tarda 0,35 s en empezar a aparecer y 0,90 s en alcanzar su opacidad estable. La prueba usa el reloj confirmado de una incursión independiente para no cambiar el guardado del ataque. La publicación `gesture` identifica una invocación por su instante, origen, contacto y clase de hechizo. El navegador pide `guardian.wga` cuando lo necesita. Si tarda en llegar, las demás vistas siguen avanzando. Una llegada posterior a los 2,2 s de la invocación deja el recurso disponible para la siguiente sin volver a mostrar el gesto caducado.

El guardián comparte con Windows el lector C++, las poses WGA, los emisores en las manos, el trazado de haces y los parámetros del vórtice. Al acercarse o alejarse se recalcula el grosor de los haces que lo requieren. El vórtice se dibuja tras la defensa, con mezcla aditiva, profundidad sin escritura y vértices procedurales generados por `shaders/vortex.hlsl`. En ataque y escudo el control web conserva la cámara y compara la misma publicación sin invocación, con el guardián y sus haces, y con el vórtice activado. La invocación usa también el banco facial WGF. El guía del tutorial sigue pendiente en navegador.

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

Para la simulación, usar el directorio de compilación nativo con sus cabeceras de movimiento generadas, y un directorio de salida web nuevo. El primer bloque usa el compilador Emscripten y el segundo usa el compilador de escritorio. Los scripts de empaquetado y el servidor local de pruebas usan Node en desarrollo. En el navegador solo se necesitan archivos estáticos con tipos MIME de módulos JS y WebAssembly, servidos por HTTPS o localhost.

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

`PLAYWRIGHT_CORE` es la ruta absoluta al módulo de pruebas. El servidor temporal expone exclusivamente los archivos necesarios en loopback. La partida de prueba con incursión activa queda fuera del paquete. Para integrar en otro sitio conservar las rutas relativas de los archivos de `$WEB` y servir únicamente `index.html`, `hud.mjs`, `placement-stream.mjs`, `hud.wgu`, `sky-day.rgba`, `sky-night.rgba`, `water-slope.rgba`, `environment-day.rgba`, `environment-night.rgba`, `groundN.rgba` y `propsN.wgl` para N de 0 a 5, los paquetes `placedN.wgl` generados, `wild-webgpu.js` y `wild-webgpu.wasm` del directorio gráfico. La página es un banco de validación. Comprueba los colores de un cuadro de prueba y el dibujo de la cabecera en tres resoluciones. El verificador conecta la cabecera a una partida, mantiene las publicaciones durante los impactos, comprueba el cambio al amanecer y compara la misma zona después de reabrir el guardado. La prueba separa un cambio de saldo con cámara fija de los cambios por rotación y noche. Para comparar con el control nativo `checkSky`, definir `WILD_HUD_PNG` con una ruta de captura. Los archivos adicionales de día, noche y giro usan 640 × 360 y los mismos ángulos. Excluir la franja del HUD al comparar. Solo el banco de validación lee píxeles y espera a la cola de la GPU.

## Contrato de campaña

Crear un worker de tipo módulo por sesión con `campaign-worker.mjs`. Enviar un único mensaje pendiente `{id,command}` con identificador entero positivo y acción de comienzo `{action:"start",snapshot}`. El guardado es una cadena. Esperar una respuesta `{id,frame}` con un ArrayBuffer transferido. La cabecera WGP1 ocupa 12 bytes, con longitudes de JSON UTF-8 y bloque de poses en dos enteros de 32 bits little-endian después de la firma ASCII. Verificar los recibos de avance antes de enviar tiempo adicional. Finalizar con `{action:"close"}` y esperar `{id,closed:true}`. Tratar un error como fatal y liberar el worker.

Las rutas de recursos se resuelven desde el módulo. Se descargan 22 archivos de movimiento al iniciar para mantener síncrona la admisión. Al primer uso, MEMFS recibe la propiedad de los bytes y se elimina la referencia de la caché. Falta medir coste de arranque y memoria, y decidir la residencia por demanda. Ninguna orden consulta el dispositivo gráfico.

### Tutorial en la superficie de validación

El consumidor de actores recibe la lectura confirmada y el idioma junto a la vista. Solo viajan el texto y los campos de presentación. El perfil sigue en la autoridad. El retrato solicita el guardián al mismo cargador que los hechizos. Comparte las mallas, el sombreador HLSL y el panel compacto de Windows. La última región de uniformes se actualiza con el reloj de presentación mientras la campaña está pausada. El vórtice del retrato y el del mundo tienen uniformes distintos para coexistir en un mismo pase. Al desaparecer el retrato cesa el repintado continuo.

Para la comprobación en Edge, define WILD_TUTORIAL_SITES con la ruta absoluta de generated/world-sites.h del build nativo antes de ejecutar verify.cjs. El objetivo wild-webgpu-tutorial prepara los recursos de voz y gestos. WILD_TUTORIAL_DIR admite una carpeta alternativa con esos recursos. WILD_HUD_PNG activa capturas. El arnés usa el primer pueblo generado, un perfil en memoria y sesiones independientes en español e inglés. Comprueba los dos primeros mensajes con audio, expresión facial, cambio de página y tamaño, entrada por puntero y teclado y liberación al cerrar.

Llama a hud.enableGuide() desde una interacción del jugador para habilitar Web Audio. Conecta tutorialInput(canvas, hud, send) a la misma superficie e invoca controls.publish(state) y hud.publish con el estado confirmado. La promesa de send se resuelve tras presentar la respuesta del Worker. Al salir, llama a controls.close() y hud.close(). La simulación no espera al audio ni al modelo. C++ recibe el reloj de reproducción y calcula el gesto y el rostro. La primera voz espera a que el retrato esté visible y a que termine el intento de cargar los gestos. Si falla la preparación de gestos, sigue con la pose de reposo. Cambiar o cerrar la lectura cancela el inicio pendiente. El arnés envía cada orden de avance al Worker tras la interacción real con la lectura en pantalla. Quedan pendientes la señalización en el mundo y el recorrido web completo.
