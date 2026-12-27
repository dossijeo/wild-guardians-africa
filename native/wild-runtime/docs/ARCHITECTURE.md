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

## Contrato de ejecución nativa

La campaña puede conservar guiones JavaScript. Wild Engine y Wild Runtime deben mantener en C++ los datos de física y animación por actor. En Windows se compilan de forma nativa. Para web, el objetivo es compilar el mismo núcleo a WASM y compartir su memoria dentro del módulo. La frontera de scripting admite órdenes y resultados de juego. El objetivo es retirar de esa frontera la serialización de huesos, las llamadas por articulación y los viajes de ida y vuelta por actualización.

- Wild Physics posee el paso de simulación y los estados válidos. El reloj recibe tiempo de simulación, ya ajustado a velocidad y pausa. Una sesión sin renderer debe llegar al mismo estado. El paso de 60 Hz se aplica a la física de actores. Se mantiene el integrador de campaña.
- Wild Animation transforma poses en matrices de dibujo. Cada tarea tiene memoria temporal exclusiva. El productor conserva la entrada durante la lectura y publica una vista completa solo tras el éxito. Un fallo gráfico nunca invalida la simulación.
- Wild Runtime gestiona presupuestos, memoria alineada, tareas y vida útil de las vistas. Wild Renderer y Wild UI consumen publicaciones completadas. Hay que separar el acuse de lectura en CPU de la retirada de un recurso aún en uso por la GPU.
- Preparar bytecode de shaders durante la construcción y programar la creación de pipelines antes del primer uso. Medir por separado compilación, creación de pipeline y espera de GPU. La alineación permite ensayar SIMD tras medir el camino escalar.

La transición es aditiva. El proceso de campaña vigente mantiene su implementación mientras se verifican los reemplazos. Las siguientes entregas de ejecución de animación y física serán C++17. Los controles de referencia y herramientas de construcción pueden usar JavaScript.

## Construcción en paralelo

El prototipo `actors/` queda como referencia de comportamiento para Wild Animation y Wild Physics. La aplicación vigente se mantiene como referencia funcional. Se incorporan familias completas de modelos, acciones, respuesta física y accesorios. Se ensambla cada conjunto antes de contrastarlo en una sola prueba integrada. Reservar la prueba completa del juego para la integración de la ruta candidata. El cambio de ruta es una decisión posterior a la comparación de funcionalidad, memoria y cadencia.

La entrada del prototipo es `actors/index.mjs`. Sus módulos son portables entre Node y navegador. El control de desarrollo usa el motor anterior como referencia. Las reglas reciben y publican datos sin esperar al dibujo. La selección de pose funciona aunque todavía no se haya solicitado el modelo. El visor conserva sus propios recursos, por lo que la simulación no tiene que abrir un WGA completo por cada especie.

- `createActorProjection(config)` transforma un estado confirmado en las filas del protocolo actual. El consumidor suministra trabajadores, especies, recuperaciones, velocidades y tiempo de salida. `createPoseResolver` expone las mismas acciones con sus nombres originales.
- `openActorModel(bytes)` conserva vistas del paquete WGA1. `samplePalette` combina tiempos y capas de recuperación. `skinPoint` devuelve una posición local a partir de la paleta. El consumidor es dueño de las matrices de salida. Los accesorios rígidos se evalúan solo si la animación los incluye.
- `openPhysicalRig(bytes, decoder)` lee de la preview GLB la jerarquía y las matrices inversas. El consumidor puede inyectar el decodificador de meshoptimizer. El esqueleto compilado reutiliza espacio de trabajo y separa la traslación de la raíz de la paleta. Procesar las escrituras de un mismo esqueleto en serie.

Desde este directorio, con Node 20, arte ya preparado y dependencias de desarrollo instaladas en la raíz web, ejecutar el conjunto final de actores con `node actors/check.mjs <raíz-web> <directorio-world/actors>`. El oráculo y los módulos de prueba quedan fuera de la entrada de distribución. El control compara estados, bancos de animación, puntos de malla y poses físicas. No mide tiempo de cuadro ni memoria.

### Reparación, impactos y guía

- `openRepair(bytes, decoder, bones)` toma la preview comprimida de un trabajador, el decodificador Meshopt y los nombres de Walk_Skip. `sample(time,loop,out,tool)` escribe la paleta de Dig y opcionalmente la matriz de Prop_Hoe. La azada está en las previews y falta su geometría en los WGA de referencia.
- `createPhysicsProjection()` recibe esqueletos mediante register/release. Cada llamada a `project(reply,state)` devuelve filas independientes y una lista de identidades pendientes. Al recibir un esqueleto, proyectar únicamente el estado vigente. Una petición de recurso nunca bloquea la simulación.
- `createGuardianPlayer({model, face, tracks, gestures})` consume el WGA, el banco WGF abierto con el SHA-256 verificado del WGA y los documentos guardian-tracks y gestures de tutorial. `sample(params)` elige la pose de base, aplica el gesto de la voz vigente y da al brazo prioridad al señalar. La paleta y los pesos se reutilizan hasta la siguiente muestra. El consumidor debe terminar su lectura o copiar antes de ese momento. `interrupt()` cancela el viaje y el anfitrión debe retirar también la generación de voz.
- El control conjunto usa el árbol de compilación con banco facial habilitado. Busca guardian-reference.json y guardian-face-reference.json cuatro directorios por encima de world/actors y los documentos de voz en la carpeta tutorial del ejecutable. La referencia de desarrollo usa Three y queda fuera del componente. El micrófono, la salida de sonido y el dibujo quedan fuera de este control CPU.

### Preparación de cuadros y carga progresiva

`createActorView(config)` reúne estado, publicaciones físicas y recursos residentes. `frame(state,reply)` devuelve los dibujos preparados y los recursos que faltan. Cada actor tiene su propia paleta, válida hasta el siguiente cuadro. Una pose física incluye su propia orientación y mantiene la traslación de raíz separada. No sustituirla por una animación de marcha mientras se espera al esqueleto.

`createActorResidency(view,load)` es un propietario opcional de la vista. Solicita una vez cada modelo ausente mediante `load(id,{signal})`. El cargador devuelve una promesa con model y los recursos asociados rig, repair, hoe y dispose según proceda. Una entrega tardía tras release, reemplazo o cierre se descarta. El propietario decide cuándo liberar cada modelo y cómo reintentar un fallo explícito. El consumidor debe pasar el estado vigente cada cuadro. Programar la decodificación pesada fuera del hilo de dibujo es responsabilidad del cargador.

Para reparación, instalar las cuatro piezas de `readHoe` junto a `openRepair`. La transformación de cada pieza es la matriz de herramienta por la matriz local, antes de colocar al actor en el mundo. Los índices remiten a los materiales y texturas del WGA. `sampleFaceVertex` permite comprobar en CPU los desplazamientos de posición y normal anteriores a la deformación esquelética del guardián. El dibujo de la aplicación sigue su ruta habitual.

### Banco único de granjeros con azada

La conversión normal genera un WGA por granjero en `world/actors` para SDL3 y WebGPU. Incorpora las cuatro piezas de la azada y las 70 muestras de Dig al banco con sus expresiones. Antes de reemplazar el archivo comprueba las matrices contra la previsualización, los diez clips existentes, las mallas y los canales faciales. Los archivos ya enlazados en otras compilaciones conservan sus bytes. Regenerar los recursos al actualizar un paquete de diez clips.

`wild-worker-bank-test` comprueba la selección de los once clips, los accesorios y las transiciones de los cuatro perfiles. Para revisar el dibujo en D3D12, apuntar `WG_DIG_CAPTURE_DIR` a un directorio vacío y ejecutar `wild-world-render-test`. Guarda dos poses de reparación y una de reposo por personaje.

### Variante de partida con Wild Actors

La opción de compilación `--wild-actors` selecciona la proyección de `actors/live-projection.mjs`. Las filas de movimiento y las matrices para los impactos conservan el protocolo de la sesión. La primera pose física de cada especie espera la lectura y la preparación en CPU de su esqueleto. La simulación no consulta la GPU. El proceso de partida aún utiliza Three.js para la física y un único decodificador Meshopt para las dos rutas.

Desde el directorio del componente, con `wild-native` compilado en Release, usar dos directorios nuevos y separados. Deben existir las carpetas padre. Para generar la variante estándar de referencia basta con compilar el juego normalmente.

```text
node convert-live.cjs <web> <motor-nuevo> --wild-actors
node stage-wild-actors.cjs <build>/bin/Release <motor-nuevo> <copia-nueva>
node actors/compare-live.cjs <build>/bin/Release/engine <copia-nueva>/engine <web>/tests/fixtures/sabana714-d5-center-moving-approach.json.gz
```

La copia incluye el ejecutable y los recursos de la compilación, los cuatro trabajadores ampliados y el nuevo motor. El inventario `campaign.inputs.json` permanece en el directorio del motor nuevo. Su campo `threeBytes` suma las contribuciones de Three al JavaScript generado por esbuild. Para separar las partidas de prueba, definir `WG_NATIVE_PROFILE` en el proceso que lanza el ejecutable con la ruta de un perfil temporal. Si falla la preparación, usar un destino nuevo tras revisar la salida parcial.

### Datos de física animal

`openPhysicsAsset(bytes, decoder)` recibe un GLB de previsualización y el decodificador Meshopt. Selecciona las posiciones, influencias, matrices inversas y canales de animación. Omite las vistas que solo contienen información de dibujo. Devuelve tres colecciones que el consumidor debe tratar como datos de solo lectura y puede compartir entre animales de una especie.

- `skeleton` contiene nodos por índice glTF, recorrido con padres antes que hijos y esqueletos en orden de origen. Cada nodo conserva la matriz local y, si admite animación, los valores de reposo en orden posición, cuaternión y escala. Los nodos con matriz explícita tienen `rest: null`.
- `meshes` contiene una entrada por primitiva con piel. Sus cuatro influencias por vértice usan índices locales al esqueleto y pesos normalizados.
- `clips` conserva el orden original. El tiempo empieza en cero y la corrección horizontal de cadera sigue la regla de la simulación. `samplePhysicsTrack(track, time, out, offset)` escribe una muestra en un Float32Array del consumidor. Cada instancia animada necesita sus propias transformaciones.

La prueba conjunta `node actors/check.mjs <web> <directorio-de-WGA-originales>` contrasta las cinco especies con los lectores de la simulación. Comprueba los datos de reposo, vértices, pistas completas y muestras entre claves. El campo `arrayBytes` cuenta una sola vez cada búfer de las matrices, atributos y pistas devueltos. Excluye los objetos JS, los datos transitorios y la GPU.

### Poses físicas y vértices en el mundo

Cada animal conserva un `createPhysicsPlayer(asset)` y un `createPhysicsPalette(asset)` propios. Pueden compartir el mismo recurso inmutable. El consumidor usa los resultados antes de la siguiente actualización de esa instancia. Las matrices son Float64Array en orden de columnas.

```js
const world = player.sample(clip, seconds, root);
const palettes = palette.update(world);
const mesh = asset.meshes[part];
scanPhysicsPoints(mesh, palettes[mesh.skin], indices, points);
```

El tiempo es finito y no negativo. El reproductor limita la muestra al final de la animación. Usar `null` como clip para volver al reposo. La raíz opcional incorpora la transformación del modelo. El muestreo pondera las cuatro influencias en el espacio mundial con la convención del esqueleto físico de la simulación. `indices` es un Uint32Array o `null` para recorrer la malla completa. La salida requiere tres valores Float64 por punto en un búfer independiente. Para un punto aislado se puede usar `samplePhysicsPoint(mesh, palettes[mesh.skin], index, points, offset)`.

La comparación en CPU usa el animador anterior y la función de muestreo de la simulación con una raíz trasladada y girada. Cubre el reposo, cuatro instantes por clip, el regreso al reposo y dos instancias por especie. Las correcciones de postura, el terreno y la mezcla entre animaciones quedan fuera de esta prueba.

### Contacto de las mallas físicas

Al abrir cada modelo inmutable, `buildContactMask(asset, mesh, masks)` combina la tabla de exclusión del arte con el peso de los huesos de la cola. El anfitrión proporciona la tabla. `buildContactIndices(mesh, excluded)` conserva el primer vértice de cada grupo con posición, huesos y pesos idénticos. Un representante de −1 indica exclusión. Las coordenadas de textura pueden diferir. El contrato se limita a estas mallas físicas sin objetivos de deformación adicionales.

`createContactBounds(asset, contacts)` recibe un resultado por malla en el orden de `asset.meshes`. Su método `expand(palettes, bounds)` amplía un Float64Array de seis posiciones, primero mínimos XYZ y luego máximos XYZ, a partir de las matrices afines en espacio de mundo. Para empezar sin límites previos usar tres infinitos positivos y tres negativos. Reutiliza el destino sin materializar todos los vértices animados. La prueba conjunta compara cada máscara, índice y representante con la referencia, y ejercita tanto la caja vacía como la unión con una existente.

### Apoyo de las patas sobre terreno

`buildSupportSamples(asset, contacts)` selecciona extremos por hueso y conserva muestras espaciadas a lo largo de cada malla. La cabeza y la mandíbula usan 96 direcciones adicionales. El muestreo regular respeta el índice original incluso si coincide con otro vértice. `buildFootSamples(asset, samples)` extrae los extremos inferiores de los candidatos con más de la mitad del peso en huesos Foot o ToeBase. Ambas listas pueden compartirse entre instancias de un mismo modelo.

Cada instancia de `createTerrainSupport(asset, feet)` reutiliza su memoria de trabajo. `lift(palettes, surface)` calcula la elevación vertical adicional en espacio de mundo, con 0,01 unidades de holgura y un mínimo de cero. Recibe una función de altura del terreno y las matrices de la pose ya situada. El llamador aplica el desplazamiento. No requiere acceso al dibujo ni a recursos de GPU. La referencia de prueba restaura las matrices inversas de las mallas entre las dos superficies planas, la pendiente y el terreno ondulado.

### Altura inicial de una pose

`buildGroundSamples(asset)` selecciona vértices pares por debajo de 0,45 en reposo y excluye las influencias flexibles de cola y tela trasera según los pesos originales. Esta selección es independiente de los extremos de las patas. `createGrounding(asset, samples)` prepara una instancia por actor. Su método `lift(palettes, parentInverse, scaleY)` recibe la pose a altura local cero y devuelve cuánto elevarla respecto al padre para dejar 0,022 unidades multiplicadas por la escala vertical. Nunca la baja.

`createGroundRows(asset)` proyecta las matrices de los huesos sobre el eje Y del padre. Reutiliza cuatro valores por hueso y aplica la traslación inversa del padre una sola vez por punto. El anfitrión debe actualizar las matrices de la pose elevada antes de medir la holgura adicional sobre el terreno. El comprobador expone la rutina original privada únicamente dentro de la compilación en memoria de las pruebas.

### Marcha y correcciones por especie

`createWalkPlayer(asset, species, {hooves: false})` conserva la interfaz de `createPhysicsPlayer`. Solo en Walking inclina el tronco del león cinco grados hacia delante. Antes de cada muestra restaura las transformaciones locales que corrigió en la anterior y vuelve a calcular las matrices mundiales afectadas. Las matrices de salida pertenecen a la instancia.

El cargador físico original deja las mallas sin nombre y el ajuste visual del jabalí busca `Mesh_0_1`. Por ello las pezuñas se activan expresamente con `hooves: true`. El ajuste usa los dos triángulos de la suela de la primitiva de 16.800 vértices de Mesh_0. Se aplica con escala de modelo unitaria, sin reflexión ni cizalla, y se atenúa a medida que se levanta cada pie. Para contrastarlo se enlaza esa primitiva por nombre solo en una prueba con la rutina visual original. La comparación predeterminada mantiene los nombres del modelo físico intactos.

### Pose ordinaria integrada

`prepareAnimalBase(asset, species, animals, masks)` prepara una sola vez por modelo el catálogo de animaciones, contactos y muestras del cuerpo, suelo y patas. Usa las definiciones de especies y máscaras suministradas por el anfitrión. La escala admitida es la unitaria de los cinco modelos originales. Cada animal necesita su propio `createAnimalBase(prepared)`.

`sample(animal, elapsed, surface)` elige la pose, calcula la orientación y la altura del padre, anima los huesos y aplica las dos elevaciones en orden. `surface(x, z)` proporciona una altura mundial. La salida contiene la pose, la raíz del padre, las matrices locales y mundiales, las paletas y ambas elevaciones. La raíz se conserva a la altura de la superficie. La traslación se aplica solo a las matrices mundiales y a las paletas.

La instancia reutiliza la salida hasta la siguiente muestra. Si el consumidor necesita un histórico debe copiar los datos que conserve. La prueba compara el conjunto en un plano, una rampa y una superficie ondulada, con las mallas reales. La animación ordinaria se puede usar sin perfiles de ataque.

### Impactos del guardián

`createAnimalBase(prepared, {profiles})` acepta los perfiles originales de ataque. Para un golpe activo captura la última pose sin reacción antes de avanzar la animación. Mezcla esa orientación con la del nuevo instante durante 0,16 segundos y aplica el movimiento amortiguado del tronco y la cabeza. Calcula la holgura sobre el terreno después de recomponer el modelo. Conserva las matrices locales originales para que los golpes sucesivos no acumulen giros.

El tiempo de efecto se mide desde `impactAt` cuando está presente y desde `at` en caso contrario. El identificador temporal del golpe permite distinguir un segundo impacto sobre el mismo animal. El ajuste termina tras 1,1 segundos. Sin perfiles la instancia omite las matrices auxiliares de impacto y rechaza golpes. La caída y la recuperación requieren otra ruta.

### Captura para la caída

`createRagdollCapture(asset, links, restWorld)` prepara los 14 segmentos a partir del esqueleto y las definiciones de la simulación. Se inicializa una vez con las matrices mundiales en reposo bajo una raíz identidad. Resuelve la jerarquía física por ascendencia real. Para modelos sin marcador de dedo calcula un extremo virtual local al pie, sin añadir huesos a la malla animada.

`capture(world)` calcula las posiciones mundiales, los índices de los padres físicos, las longitudes y las orientaciones relativas de los huesos respecto a cada segmento. Las orientaciones se almacenan en cuaterniones XYZW. Cada instancia reutiliza su resultado hasta la próxima captura. Los datos se contrastan con un clon del esqueleto original para aislar los marcadores auxiliares creados en la prueba.

### Ajuste de cuerpos de colisión

`createColliderFit(prepared, links, restWorld)` prepara los marcos de los 14 segmentos. `fit(world, palettes)` usa las matrices de la misma pose. Agrupa los vértices por hueso físico y comparte los puntos de contacto entre cabeza y cuello según sus pesos. Obtiene radio, semialtura, centro y envolvente mediante cuantiles y 96 direcciones de apoyo. Cada grupo se dimensiona antes de escribir en los búferes y reutiliza un vector de trabajo para los cuantiles.

El primer ajuste ordinario guarda los índices extremos por modelo preparado. Otras instancias del mismo modelo reutilizan esa selección. Con `{refit: true}` se examina la postura completa sin leer ni sustituir la selección de pie. Los duplicados mantienen su peso estadístico y se reutiliza el primer punto deformado de cada grupo de vértices equivalentes. Las pruebas comparan también el orden de las coordenadas y los recuentos de muestras.

### Transferencia entre el cuerpo físico y la animación

`createBodySnapshot(asset, links, restWorld)` devuelve una función que escribe en un Float64Array de 98 valores el centro y la orientación de cada segmento. Usa las longitudes y las orientaciones relativas de la captura inicial para conservar el giro en torno al eje de cada segmento.

`createBodyBinding(asset, links, restWorld)` proporciona `bind(local, captured)` y `apply(local, modelRoot, snapshot, weight)`. El primero conserva los datos de la captura y la postura de los huesos sin cuerpo físico. El segundo admite instantáneas de 32 o 64 bits y mezcla ambas posturas en un recorrido de padres a hijos. Solo la pelvis recibe la traslación física. Las matrices locales y mundiales devueltas pertenecen a la instancia y se reutilizan. La animación de entrada permanece intacta.

### Caídas con el simulador compartido

`createAnimalFall(prepared, links, restWorld)` captura la pose animada, ajusta los colisionadores y registra al animal en el simulador que recibe en `begin`. El propietario del mundo conserva el reloj, avanza todos los cuerpos y libera el simulador. `sample` reutiliza las matrices de salida y solo lee la pose física del actor registrado. `release` comprueba la identidad del actor antes de retirarlo, incluso cuando el identificador ya se ha reasignado. El componente funciona sin Three.js y sin acceso al dispositivo gráfico.

El ensayo inyecta `BeastRagdollSolver` con Rapier, un suelo plano y una postura de carrera desplazada y girada. Exige impulso de contacto positivo y compara matrices mundiales y paletas con el enlace original a los pasos 0, 30, 90 y 150, con influencia física del 0 %, 40 % y 100 %. Ambos enlaces reciben la misma trayectoria. La prueba cubre la transferencia de la simulación al esqueleto. Quedan por medir el coste y el comportamiento en partida.

### Incorporación desde la postura física

`decodeAnimalRecoveries` lee las pistas de `wg-recovery/1` como vistas del mismo `ArrayBuffer`. El propietario del banco debe mantener intactos esos datos mientras se usen los clips. `createAnimalRecovery` conserva la posición y rotación de cada articulación en las dos posturas de referencia. Calcula el desplazamiento de la cadera al preparar el clip y reutiliza las matrices y paletas en cada llamada a `sample`. El consumidor debe copiar los resultados si quiere conservarlos tras la siguiente muestra.

El reproductor toma el tiempo absoluto desde la caída. Mezcla la postura física durante 0,65 s, reproduce el clip durante 3,1 s y vuelve a la postura animada en 0,3 s. El control compara esos 4,05 s a 60 muestras por segundo con `AuthoredBeastRecovery`, incluyendo el final, una muestra posterior y dos saltos atrás. Se comprueban las cinco especies y la conservación del banco y las poses de entrada. La referencia de este ensayo omite superficie y obstáculos.

### Apoyo durante la incorporación

`createGroundedRecovery` recibe la preparación del animal, el clip, las poses locales de pie y caída y una función de altura del terreno. Conserva la raíz de la primera muestra y mide la separación inicial respecto al suelo. El reproductor adapta la inclinación de la cadera mientras el animal está tumbado, aplica el ajuste articulado de los huesos de tela cuando corresponde y corrige la altura. Reutiliza el conjunto de puntos de apoyo y las matrices del reproductor. El resultado `lift` representa la corrección vertical final.

El ensayo inyecta las mismas superficies en la referencia y el componente independiente. Evalúa nueve instantes por superficie y especie, incluyendo la entrada, el final y un salto atrás. Las dos superficies son analíticas. El ensayo excluye colisiones con otras entidades y obstáculos sólidos.

### Seguimiento cinemático de los cuerpos

`createRecoveryFollow` copia la raíz, las longitudes y las orientaciones capturadas al iniciar la caída. `sample` convierte las matrices de la recuperación a 14 posiciones y orientaciones de cuerpo en una vista reutilizable de 98 valores de 32 bits. `follow` entrega una meta cinemática al simulador. La pose inicial debe estar en otro búfer. El propietario conserva el control del paso común de Rapier y de la vida del actor.

`recoveryRollTarget` obtiene la orientación objetivo y el cambio de rumbo que mantiene el sentido del cuerpo caído. Se contrasta el cálculo con el original para las cinco especies y cinco configuraciones adicionales por especie, con casos a ambos lados del umbral de 0,25. El control de seguimiento compara ocho instantes por especie y verifica los pesos 0, 0,4 y 1 con pasos explícitos de Rapier en terreno plano. La ejecución dinámica del giro se comprueba por separado.

### Giro dinámico y plazo de recuperación

`beginAnimalRoll` toma la postura a los 0,65 s, mantiene la posición de la raíz y aplica el cambio de rumbo mundial. Solicita un giro dinámico al simulador existente. El dueño del mundo avanza el reloj y consulta `status()` para distinguir un giro en curso, la llegada y el agotamiento del plazo. La sesión rechaza un segundo inicio y deja de ser válida si cambia el actor o su giro.

Por cada especie se restauraron copias del mismo estado de Rapier tras 150 pasos de caída. Se ejecutaron el plazo ordinario y uno de 0,01 s sujeto a las prórrogas del simulador. Los diez resultados coincidieron con la referencia. Con orientaciones calculadas por separado, la mayor diferencia por componente de orientación fue inferior a 0,000000018. El jabalí completó su giro ordinario en 122 pasos frente a 165 a 60 Hz. Al repetir con el mismo objetivo exacto coincidieron tanto el número de pasos como la pose física final en los diez casos. La equivalencia temporal con la animación original sigue pendiente de evaluación en partida.

### Recuperación alternativa tras un giro incompleto

`createAnimalRescue` utiliza la pose física al vencer el plazo, la postura de pie y la raíz que conserva el rumbo corregido. Durante 1,9 s el animal se apoya, recoge las extremidades y se incorpora. El reproductor calcula la flexión del tronco, el movimiento de la tela y los apoyos de manos y pies mediante cinemática inversa. Al modificar una articulación actualiza solo los huesos descendientes y aplaza el cálculo de las paletas hasta que se necesitan para el contacto con el suelo.

El control usa la postura obtenida al expirar el giro corto de Rapier y el `BeastRecovery` original como referencia. Se comparan matrices, paletas y elevación en nueve muestras por superficie y especie, incluyendo un salto atrás. La entrada se captura antes de corregir el rumbo y la recuperación se evalúa con la raíz girada. Los ensayos se limitan a un plano y una pendiente sintéticos.

### Ciclo de recuperación de un animal

`beginRecoveryCycle` recibe un actor dinámico después de la caída. Conserva las posturas de referencia y los datos de enlace ante la reutilización de los búferes de animación. Al acabar el giro, parte de la nueva pose física para elegir la incorporación original o la alternativa. Si falta el clip, inicia directamente la alternativa. El ciclo deja la retirada del actor en manos del propietario.

El anfitrión llama a `beforeStep` para preparar la meta, avanza una única vez el simulador compartido y llama a `afterStep` para obtener la pose. El tiempo de incorporación se calcula con el número de pasos. Los ensayos comprueban la identidad del actor, rechazan llamadas fuera de orden y contrastan tres muestras por ciclo con un reproductor reconstruido a partir de la postura de entrada. Esta comparación verifica la coordinación interna de los componentes ya contrastados con el original. La prueba cubre un animal por mundo y un paso fijo de 1/60 s.

### De la recuperación a la carrera

`createRecoveryExit(asset, finalFrame, at, duration)` conserva la posición y rotación finales de los huesos. La cadera se interpola en coordenadas mundiales para que un cambio inmediato de rumbo no gire de golpe el cuerpo. Los demás huesos mezclan sus transformaciones locales durante 0,3 s por defecto. El llamante proporciona a `sample(now, nativeFrame, root)` la pose de locomoción y su raíz del mismo instante. Los resultados se reutilizan hasta la siguiente muestra. Al recibir `done` se puede retirar la transición. La navegación sigue controlando el rumbo y la posición.

El control conjunto compara cada matriz mundial y de deformación con `BeastRecoveryExit` de la web. Cubre cinco especies, tres vías de recuperación y nueve muestras por vía, incluidos giros de −2,8 y 3,05 radianes. Invalida los datos temporales tras capturar la postura y comprueba la integridad de las entradas en cada muestra. Three.js sigue en la referencia de prueba y en la autoridad actual. La biblioteca aislada todavía no sustituye a esa autoridad.

### Reloj común de recuperación

`createCycleWorld(solver)` prepara todos los ciclos activos antes del único paso físico compartido y recoge sus poses al terminarlo. El propietario conserva los cuerpos y decide cuándo retirarlos. Cada ciclo entrega su última pose y raíz una sola vez. Un paso externo detectado o un error durante el avance invalida la instancia para evitar ejecutar dos veces una actualización parcial.

`createFixedStep` procesa hasta ocho pasos por llamada y conserva el tiempo pendiente. Se puede recuperar el retraso con `advance(0, tick)`. El control con Rapier compara dos animales de la misma especie separados 12 m, uno con animación y otro con recuperación procedural, sobre suelo plano. Quedan por validar el contacto entre ambos y el coste real en pantalla.

### Contactos durante la recuperación

`createContactEnvelope` recorre los puntos de contacto preparados y devuelve una caja mundial reutilizable sin margen. `createPeerBounds` calcula la caja de las piezas físicas de un vecino y añade 8 cm. Conserva la forma local con claves débiles y lee la transformación actual en cada muestra. `priorityPeers` selecciona solo a los vecinos anteriores por orden de admisión.

`createContactResolver` conserva la posición de referencia de la cadera. Añade 15 mm a la caja del animal, respeta la cara inicial de cada sólido y conserva el desplazamiento entre muestras con vecinos. Si persiste un solapamiento, `clearContactOffset` busca una salida horizontal sin cruzar barreras previamente despejadas. El cálculo devuelve el desplazamiento y el número de contactos pendientes. Todavía no modifica la animación ni la simulación.

### Corrección horizontal de cadera

`createSolidRecovery(prepared, reference)` recibe el punto mundial de referencia de la cadera. Su método `apply(frame, root, solids, peers)` combina las muestras de apoyo con los límites de la malla cuando hay sólidos. Comparte los datos de la malla por recurso con una clave débil. Corrige la posición mundial de la cadera y calcula su posición local con la inversa del padre antes de procesar los hijos. Reconstruye las paletas en memoria propia. La pose, el desplazamiento y el recuento de contactos pendientes se reutilizan en la llamada siguiente.

El control usa la animación de carrera con una raíz trasladada y girada. Comprueba el lado de salida, la separación lateral, la reconstrucción de paletas y la conservación de la entrada. La simulación sigue siendo la propietaria del movimiento.

### Incorporación junto a un obstáculo

`createGroundedRecovery` acepta como sexto parámetro opcional un objeto con la posición de referencia, los sólidos y, si procede, las cajas de vecinos. La pose inicial se mantiene intacta. A partir de ahí el reproductor resuelve primero los apoyos y la ropa, corrige el desplazamiento horizontal y vuelve a medir el suelo bajo la postura corregida. Los campos `horizontalCorrection` y `unresolved` permiten al propietario observar el resultado sin cambiar rutas ni posiciones de juego.

El control usa un obstáculo lateral calculado para cada especie y compara la misma secuencia en plano y pendiente con la incorporación y los contactos de la versión web. Contrasta las matrices mundiales, paletas, elevación y desplazamiento hasta los 4,05 s. No demuestra continuidad entre muestras ni equivale a una medición de rendimiento.

### Contactos en el ciclo compartido

El ciclo acepta `contacts` al dar de alta al animal. El giro elige la orientación de salida antes de aplicar la corrección lateral. La incorporación con animación usa los obstáculos y vecinos actuales. La recuperación de emergencia conserva su recorrido previo. Para iniciar la transición, `createCycleExit` toma la postura final ya corregida y devuelve una copia de la raíz de locomoción desplazada una vez en X y Z. Rechaza contactos sin resolver. El propietario decide cómo incorporar esa propuesta a la navegación.

El escenario de prueba sitúa la pared según la orientación de salida elegida por el giro y el lado inicial de la cadera antes de iniciar los pasos compartidos. Comprueba que el cuerpo sin corregir intersectaría la pared y que el corregido mantiene 15 mm de separación. El segundo animal se incorpora sin animación y sin desplazamiento lateral. Los dos continúan hacia la carrera con un cambio de rumbo. Esta prueba del componente no mide tiempos de renderizado.

### Vecinos en el reloj compartido

`createLivePeers(solver)` vincula cada identidad física a su propia lista de vecinos. `createCycleWorld(solver, livePeers)` actualiza esas listas antes de preparar las poses de cada paso. El orden de alta en el solver determina la prioridad. Cada actor tiene en cuenta solo a los anteriores. Los límites de un vecino se calculan una sola vez por paso y se reutilizan entre los actores que los necesitan.

El propietario registra los cuerpos con `bind` y los retira con `remove`. En el siguiente paso se descartan las referencias a cuerpos ausentes o reemplazados aunque se repita su identificador. Retirar el vínculo conserva el cuerpo y su ciclo. La prueba comprueba los límites en el mismo instante anterior al avance físico, incluso en ráfagas de tres pasos. La separación inicial de 12 m permite observar la prioridad sin provocar un choque.

### Altura de los contactos entre animales

Durante la incorporación, un cuerpo puede quedar por encima del vecino antes de ajustarse al suelo y penetrar en él tras el ajuste. Cuando hay vecinos, el reproductor estima la altura de apoyo y usa esa altura para resolver las cajas. Si se desplaza en horizontal, vuelve a medir el suelo bajo la postura corregida. Sin vecinos conserva la secuencia previa.

La prueba utiliza dos animales de la misma especie en Rapier, con raíces separadas al inicio 1,5 o 2,5 m en los casos aceptados. Observa los 243 fotogramas de cada incorporación con animación. Compara los límites del animal que cede el paso con la caja del vecino usada al inicio del paso. Exige solapamiento previo y separación posterior, sin corrección recíproca. Es una medida de las envolventes de contacto sobre terreno plano. No acredita ausencia de intersección de las mallas entre instantes ni la calidad visual de los desplazamientos, que alcanzaron 1,94 m en el rinoceronte.

### Primer núcleo C++ de movimiento

`motion/pose.h` define TRS de 80 bytes y matrices de 128 y 64 bytes con alineación de 16 bytes. `animation/wild-animation.h` recibe un esqueleto ya ordenado y lo comparte entre actores. `Rig::evaluate` recorre los huesos en orden de escena y emite matrices float en orden de articulaciones. La traslación de raíz se aplica una sola vez en la instancia. El llamante proporciona espacio temporal y destino independientes.

`physics/fixed-step.h` acumula nanosegundos multiplicados por 60. Cada paso consume mil millones de unidades tras la confirmación del propietario. El límite de pasos por llamada permite conservar trabajo pendiente. La integración física y la publicación concurrente aún están pendientes.

Compilar `wild-animation-test` con CMake y ejecutar CTest para el reloj y los controles sintéticos. Para comparar con los datos originales, ejecutar `node actors/check.mjs <raíz web> <carpeta WGA> <salida.json>` y después `wild-animation-test <salida.json>`. El archivo temporal contiene una pose transformada y dos fases de carrera por especie. El contador de new y new[] solo cubre la evaluación en CPU tras preparar la memoria. El juego aún usa la ruta anterior.

### Intercambio de movimiento en CPU

`PoseArena` prepara una zona contigua de transformaciones. Se reserva por actor y se restablece una vez que la animación ha terminado de leerla. `PaletteBatch` reutiliza espacio temporal entre actores y escribe las matrices directamente en el bloque de salida. Cada entrada aporta identidad, posición, desplazamiento y longitud. Una reserva o evaluación fallida deja intacto el prefijo publicado. El coste de buscar por identidad es lineal en el número de actores. Las capacidades se fijan al construir estos objetos.

`FrameExchange` coordina tres bloques entre un productor y un consumidor. Un intercambio atómico entrega la propiedad de la última publicación. El productor puede recuperar una publicación sin leer. El bloque que está leyendo el consumidor queda protegido hasta su liberación. Este mecanismo sirve para imágenes reemplazables. Las órdenes y los eventos de juego requieren su propia cola fiable. El lector debe completar la lectura en CPU antes de liberar su bloque. Una transferencia que retenga punteros necesitaría alargar esa vida útil. La retirada de recursos GPU sigue requiriendo sincronización independiente.

### Reproducción de clips

`animation/clip.h` conserva las pistas validadas por hueso y canal. Las claves de tiempo están ordenadas y los canales de una pista tienen tamaño fijo. Se usa búsqueda binaria, selección discreta STEP, interpolación lineal para posición y escala y SLERP por el arco corto para rotaciones. El muestreo escribe sobre una zona separada de la pose de reposo y restaura los canales ausentes antes de aplicar el clip. El propietario decide si repite la animación. Las pistas mantienen el último valor al superar su duración.

En el control de desarrollo, `actors/check.mjs` emite con la opción de referencia los canales originales preparados y cinco muestras por clip. El generador contrasta las matrices locales con el reproductor de referencia y exige que cada pista corresponda a un hueso. `wild-animation-test` contrasta los diez valores TRS por hueso en el inicio, dos instantes intermedios, el final y un instante posterior. El JSON es exclusivo de pruebas. Todavía no se ha cambiado la ruta jugable.

### Recursos de movimiento WGM2

El objetivo opcional `wild-motion-packs` prepara un archivo por especie a partir del GLB original. `animation/export-motion.mjs` se ejecuta en la construcción. La lectura en C++17 usa `readMotionAsset` sin Node, Three, SDL ni JSON. El resultado conserva sus datos tras liberar el archivo de entrada. El límite es de 32 MiB por archivo. El tamaño en disco no predice la memoria residente, que incluye los vectores y la memoria temporal de carga.

La cabecera little endian contiene la firma WGM2, el tamaño total, los recuentos de nodos, articulaciones y clips y el identificador de especie. La jerarquía se guarda en orden de recorrido con las matrices locales y la pose de reposo de cada hueso. La tabla de articulaciones mantiene el orden de la primera piel y las inversas de enlace. Cada pista referencia un hueso por orden de recorrido y guarda canal, interpolación y claves float. El lector rechaza dimensiones, jerarquías, referencias, nombres, tiempos y valores inválidos, así como datos truncados o sobrantes.

Para comprobar los paquetes, añadir a `wild-animation-test <salida.json>` un segundo argumento con la carpeta de archivos WGM2, por ejemplo `motion-packs/Release` dentro del directorio de compilación. Se contrastan las identidades de huesos y clips, los canales muestreados y las paletas. Este control no carga recursos de GPU.

### Reproducción de un lote de actores

`motion/playback.h` consume vistas de recursos WGM2 ya preparados y un tiempo por actor. El productor muestrea directamente en la memoria de poses, aplica la raíz y el modelo y escribe las paletas contiguas. Si falla cualquier actor, descarta el lote entero antes de publicarlo. El llamante retiene los recursos hasta que termina la evaluación. La simulación conserva su propio estado.

`motion/palette-upload.h` valida capacidades y solapes y copia el bloque de matrices en una sola operación. Los desplazamientos de actor se expresan en unidades de cuatro floats, como en el shader del mundo. El control de desarrollo compara los valores copiados con Three para cinco tiempos simultáneos de cada clip. La instrumentación de new y new[] cubre por separado el recorrido desde el muestreo hasta la copia en RAM. La preparación de recursos, el controlador gráfico y la entrega al dispositivo quedan fuera de esa medición.

### Control de movimiento en D3D12

Construir `wild-motion-packs` y `wild-world-render-test`. Ejecutar `wild-world-render-test --motion <carpeta WGM2>` con los recursos de mundo y WGA junto al ejecutable. La variable opcional `WG_MOTION_CAPTURE_DIR` apunta a una carpeta existente y vacía para conservar las imágenes. El ensayo usa el renderer de mundo y un destino de lectura sin ventana. Comprueba el orden de articulaciones de todas las animaciones WGA antes de dibujar cada especie. Se distingue el orden de recorrido de huesos del orden de matrices que consume la piel.

La prueba mantiene fijos el escenario, la cámara y la iluminación. Muestra las fases 0,15 y 0,57 de carrera y repite la primera. La vuelta exige igualdad de todos los bytes. El adaptador de prueba copia la paleta al vector de `WorldActor` y deja la traslación en la instancia. Esta prueba evalúa imágenes estáticas y compatibilidad del formato. No mide cadencia, asignaciones del renderer, contacto con el suelo o la sesión jugable.

### Estado ordinario de animales

`motion/animal-playback.h` selecciona la pista y el instante de reproducción con los tiempos lógicos del catálogo de campaña. Estos tiempos pueden diferir de la última clave float del archivo. Para los ataques conserva el identificador de golpe como clave de reproducción. La espera distingue la ausencia de ruta de una ruta vacía. Las vistas de texto del estado y del resultado requieren que las cadenas de origen sigan vivas.

`motion/animal-root.h` usa el rumbo confirmado o el primer punto de ruta y la altura facilitada por el motor. Puede conservar una orientación de caída, aunque el selector ordinario rechaza animales caídos. La prueba de desarrollo contrasta nombre, clave, bucle, tiempo y matriz de raíz con la referencia. Los controles de caída, impacto y recuperación requieren su propia ruta.

### Correcciones de marcha en C++

`animation/walk.h` describe la corrección opcional que usa el escritor de cada pose de marcha. El león inclina cinco grados la columna sobre el eje del modelo. El jabalí ajusta la orientación de cada pezuña según su altura relativa y conserva la animación del pie levantado. Las anclas y normales se calculan durante la preparación a partir de seis vértices del modelo original. Los índices corresponden al recorrido del esqueleto, por lo que la cabecera debe generarse con los mismos modelos que los archivos WGM2.

El escritor aporta matrices locales reutilizables. La corrección deja intactas las transformaciones originales del clip. El recorrido vuelve a calcular las matrices desde el primer nodo modificado. El control de desarrollo cubre 40 fases de cada especie con dos rumbos y tolerancia de 0,00002. La corrección de pezuñas se solicita expresamente en esta prueba. La ruta de referencia de física ordinaria solo activa por defecto el ajuste del león.

### Apoyo de los animales

El objetivo `wild-motion-packs` prepara un WGS1 por especie junto a WGM2. Cada muestra conserva posición, cuatro índices de articulación y cuatro pesos. El exportador comprueba que las distintas mallas comparten las mismas inversas de enlace y remapea los índices a la primera piel del modelo. El lector C++ valida tamaños, pesos e índices antes de entregar los datos.

`measureLift` toma una vista de las matrices del animal y el origen mundial separado. Primero calcula la elevación necesaria para dejar 22 mm de margen local. Después evalúa el terreno bajo los pies con 10 mm de margen adicional sobre la superficie. Devuelve ambas correcciones sin escribir en las poses. La consulta de altura pertenece al llamador y puede ejecutarse sin dispositivo gráfico. Esta ruta cubre marcha y carrera a escala unitaria. Los impactos y la recuperación requieren sus propias transformaciones.

### Duración y aplicación del apoyo

El generador `export-actions.mjs` convierte las duraciones de `animal-actions.json` a constantes C++ de doble precisión. Al preparar el modelo se busca cada duración por especie y nombre del clip para conservar el orden del paquete. Esto evita que el último tiempo de una pista redondeado a precisión simple determine el reinicio del ciclo.

`motion::sampleGrounded` usa el mismo almacén de poses y el mismo bloque de matrices que `samplePlayback`. Cada actor aporta una referencia a sus muestras de apoyo. El cálculo comprueba la especie y el número de articulaciones y aplica ambas elevaciones a la traslación vertical de cada matriz. El origen y las transformaciones locales permanecen intactos. Solo se puede publicar el lote después de una devolución satisfactoria. Un fallo vacía los dos contadores de salida y permite reutilizar la memoria en el siguiente intento.

### Muestreo con terreno y prueba de dibujo

`motion::AnimalSampler` conserva referencias a WGM2 y WGS1 ya descodificados. Reserva al construirse el espacio de una pose y las duraciones de las acciones. Solo el león necesita matrices auxiliares para la corrección de marcha. Cada llamada consulta el suelo bajo el actor, elige el clip y calcula la paleta con apoyo. La siguiente llamada invalida la vista anterior incluso si falla. El productor debe consumir el resultado antes de reutilizar el muestreador.

`wild-world-render-test --motion <directorio>` lee los paquetes, coteja el orden de los huesos con WGA y usa la altura del mundo bajo cada punto de apoyo. Con `WG_MOTION_CAPTURE_DIR` en una carpeta vacía guarda dos imágenes por especie y recorrido. Los sufijos `walk` y `run` indican apoyo activo. Las capturas sin sufijo conservan la carrera de control. El adaptador de prueba copia la paleta a `WorldActor::bones` y hace lecturas de GPU para comparar fotogramas. Esas operaciones quedan fuera de la medición de asignaciones del muestreador.

### Respuesta física a los golpes del guardián

`wild-physics` recibe el instante efectivo del impacto, el punto y la dirección en coordenadas mundiales, la altura del suelo, la intensidad y el perfil de la especie. El generador de perfiles toma masa y reacción del catálogo de campaña durante la compilación. La respuesta se evalúa en función de la edad del impacto durante 1,1 segundos. Solo un resultado activo modifica la salida. Esta fórmula puede evaluarse directamente sin integrar fotogramas intermedios.

La transición desde la orientación capturada hasta la animación en curso dura 160 ms. Las articulaciones reactivas reciben un giro local y el modelo recibe una rotación alrededor de los ejes mundiales. Los cálculos conservan posición y escala y operan sobre transformaciones C++ del motor. El ensayo compara ambas rotaciones y una articulación pasiva con la implementación web original, incluida la equivalencia de signo en los cuaterniones.

### Historial de reacción por animal

Cada actor en seguimiento continuo necesita su propio `AnimalSampler`. Con un identificador nuevo se descarta la historia anterior. La clave del golpe distingue una captura nueva de varias muestras del mismo impacto. El reloj comienza en el instante efectivo de contacto, que puede ser posterior a la clave. Para el primer golpe sin historial se usa la pose de reposo.

`ImpactPose` conserva la última orientación de cada hueso antes de la reacción. Ante otro golpe captura esa base para interpolar sin acumular rotaciones. Un bloque de transformaciones y tres de cuaterniones se reservan al construir el muestreador. Al confirmar la muestra se intercambian los bloques de historial. Si el cálculo falla, se vacía el lote de salida y se conserva la última historia confirmada.

El cálculo usa la separación del suelo de la pose original y comprueba el terreno bajo los pies una vez aplicada la reacción. La corrección de columna del león entra en la pose capturada y se aplica una sola vez. Las pruebas comparan las matrices finales, incluido el origen, con la referencia de desarrollo. Esta ruta cubre golpes sin derribo.

### Control de impacto visible

La prueba `--motion` mantiene también una fase de marcha o carrera fija al 35 % del ciclo. El mismo modelo recibe un golpe lateral y se captura a los 95 ms. Los archivos `-baseline.png` y `-hit.png` permiten comparar la reacción sin que cambien la postura de origen, la cámara ni el suelo. Se exige que la repetición produzca la misma imagen y que la muestra posterior a la expiración coincida tanto con la referencia inicial como con una instancia independiente sin historial. La prueba comprueba la pose sobre el terreno. No mide la fluidez de una secuencia ni incluye derribos.

### Segmentos físicos de la caída

La compilación obtiene los 14 segmentos del catálogo de caídas. `bindLinks` resuelve los nombres una vez al preparar el modelo y distingue el antecesor real de cada hueso del enlace configurado para la simulación. Cuando faltan las puntas de los pies, calcula sus extremos en el sistema local de cada pie a partir de la postura de reposo.

`captureFrame` recibe las matrices del esqueleto en el orden de recorrido y suma por separado el origen del animal. Cada segmento guarda sus extremos mundiales, su longitud y la rotación relativa entre el eje longitudinal y el hueso. Si encuentra datos inválidos, conserva la salida anterior. El ensayo compara 490 segmentos con la referencia, incluidas las dos puntas virtuales de cada especie. Se evalúan los clips originales sin corrección de marcha para aislar la captura.

### Conversión entre poses y cuerpos físicos

`snapshotBodies` produce 14 centros y orientaciones en coordenadas mundiales. Usa las longitudes y rotaciones relativas del instante de captura. Las matrices del esqueleto se calculan sin la traslación de la raíz, que se añade una sola vez. `BodyBinding` reserva memoria para un modelo al construirse y conserva una copia de la postura de partida. El recurso de animación debe seguir vivo durante el uso del vínculo.

`apply` convierte la cadera al espacio local del padre, mezcla las rotaciones y recupera la postura de los huesos pasivos según el peso. `view()` presta el resultado hasta la próxima operación y queda vacía si falla la aplicación. Esta ruta es independiente de SDL y del dispositivo gráfico. La comparación de desarrollo usa capturas de marcha y carrera con el origen desplazado y mide las matrices de todo el esqueleto tras modificar la cadera y una orientación.

### Preparación del derribo

`prepareLaunch` toma una captura mundial y el impulso solicitado. Calcula la orientación desde el eje Y, dimensiones de cápsula, masa y amortiguación angular por segmento. `prepareHinges` usa la jerarquía del modelo para expresar las anclas y marcos de cada bisagra en los espacios locales del padre y del hijo. Los resultados ocupan arreglos de tamaño fijo. Los errores conservan la última salida válida.

El control de desarrollo registra las llamadas del juego a un doble numérico de Rapier. Compara los parámetros de creación e impulso para una pose de marcha con origen desplazado, además de casos sintéticos de dirección vertical y entradas inválidas. La dinámica y los contactos quedan fuera de este control.

### Ajuste de volúmenes de colisión

`fitCollider` recibe puntos locales de un segmento y un espacio de trabajo reutilizable de un `double` por muestra. Calcula el centro y las dimensiones de la cápsula por cuantiles. Si hay menos de ocho puntos devuelve una forma vacía para conservar la cápsula predeterminada. `selectHull` identifica los puntos extremos en 96 direcciones precalculadas y conserva el primer índice en caso de empate. En grupos de 128 puntos o más comparte las cotas de cada bloque de 32 entre todas las direcciones.

Los índices resultantes se refieren al grupo de entrada. Hay que copiar las coordenadas elegidas antes de reutilizar ese grupo. El contraste incluye selección exhaustiva en grupos sintéticos y comparación con las coordenadas de la referencia de desarrollo en las cinco mallas en reposo. El tamaño del espacio de cuantiles excluye los puntos de entrada y la geometría de salida.

### Puntos de colisión por modelo y postura

El conversor WGC1 selecciona una vez los apoyos de cada malla en reposo y conserva el orden de la segunda pasada de ajuste del juego. Cada paquete contiene la especie, el número de articulaciones y 14 grupos de posiciones, índices de articulación y pesos. Se conservan las muestras compartidas entre grupos. El lector comprueba tamaños, pesos, índices y valores finitos antes del uso.

`ColliderPose` conserva referencias a los dos recursos de modelo y reserva al construirse el espacio necesario para la paleta y el grupo más numeroso. Combina las matrices de nodos con las matrices inversas de enlace en doble precisión y aplica una vez el origen. Transforma los puntos al sistema de cada segmento y copia los extremos a la salida del llamador. Si falla el ajuste se descarta la salida completa. El control de carrera reproduce la selección reducida de la referencia. La comparación con un ajuste que vuelve a recorrer toda la malla en cada postura queda fuera de esta prueba.

### Lanzamiento con volúmenes ajustados

`prepareFittedLaunch` conserva los extremos locales de cada segmento y sus dimensiones ajustadas. Los grupos sin muestras usan la cápsula predeterminada. El ajuste ya incorpora la escala y las coordenadas de la envolvente ya están referidas al centro del segmento. El desplazamiento de la cápsula ajustada se guarda por separado.

`supportPoint` transforma la dirección mundial al espacio local del cuerpo y devuelve el extremo en coordenadas mundiales. El control de desarrollo compara los vértices tras su conversión a Float32 con los enviados a un doble de Rapier. También contrasta la altura mínima con un recorrido completo de los puntos rotados. La prueba cubre la geometría de entrada y deja pendiente la construcción del sólido y la respuesta a los contactos.

### Masa e inercia local de los segmentos

`buildHull` triangula la envolvente de hasta 96 apoyos en memoria fija. Verifica contención, orientación y cierre de las caras. La visibilidad usa una tolerancia de 10⁻¹² de la diagonal del volumen. En las caras finales se admite cuatro veces esa distancia para absorber la deriva acumulada al incorporar puntos casi coplanares. La prueba incluye un sólido con las 188 caras posibles, duplicados y casos degenerados. `bodyMass` integra los momentos de los tetraedros desde una referencia interior y expresa el tensor en el centro de masas local. Las cápsulas tienen solución analítica. No se repite este cálculo en cada paso.

El primer contraste directo con Rapier detectó discrepancias. Para determinar si procedían de la geometría, el control independiente aplica una cuadratura de cuatro puntos por tetraedro a las caras que devuelve el propio motor. Exige un error de centro de hasta 10⁻⁷ m y de tensor de hasta 10⁻⁶ en norma de Frobenius relativa. El máximo observado en la pose de carrera fue 1,33 × 10⁻⁸ m y 3,26 × 10⁻⁸ respectivamente.

Se conserva la comparación con `localCom` y `effectiveAngularInertia`. El control exige una distancia de centro de hasta 0,25 mm y un error de traza de hasta el 0,5 %. Además registra por separado los cuerpos que superan 10⁻⁵ m de distancia o 10⁻⁴ de diferencia relativa del tensor completo. En las cinco especies fueron 17 de 70. La distancia máxima fue de 0,1962 mm y el error máximo de traza del 0,145 %. La traza no detecta cambios de ejes. En el segmento 12 del jabalí, de `RightLeg` a `RightFoot`, la diferencia relativa del tensor completo alcanzó el 31,07 %. Se conserva el tensor geométrico y queda abierta la comparación de trayectorias bajo restricciones.

### Cuerpos rígidos en movimiento libre

`startBody` calcula la inercia inversa local una vez. La velocidad lineal pertenece al centro de masas y ambas velocidades se expresan en el espacio mundial. `freeStep` aplica gravedad y amortiguación a intervalos de 1/60 s. Después gira el cuerpo alrededor del centro de masas y reconstruye el origen del segmento. Los fallos conservan el estado anterior. El paso libre omite los efectos giroscópicos.

El control compara las velocidades iniciales con Rapier antes del primer paso. También resuelve el impulso sobre el tensor geométrico mediante eliminación con pivoteo en una referencia de desarrollo independiente. El máximo relativo de la velocidad angular fue de 3,97 × 10⁻⁸ respecto al cálculo geométrico. El centro de masas inicial difirió hasta 0,197 mm del valor de Rapier. El avance de cada cuerpo durante un segundo se contrasta con la suma cerrada de las velocidades amortiguadas. Las trayectorias articuladas y los contactos requieren pruebas aparte.

### Bisagras de Wild Physics

`articulatedStep` avanza 14 cuerpos enlazados por 13 bisagras a 60 Hz. Primero actualiza las velocidades con gravedad y amortiguación. Después prepara las filas de impulsos con los brazos medidos desde el centro de masa y las anclas referidas al origen geométrico. Las filas angulares corrigen la desalineación de los ejes, limitan el giro en X local y lo amortiguan una vez por paso. Doce barridos alternan el sentido de recorrido del árbol antes de integrar la pose. Solo se publica el conjunto completo si se valida todo el paso.

La prueba de vuelo de cinco especies exige menos de 1 mm de deriva lineal y medio grado de deriva angular durante el primer segundo. Mide la estabilidad interna de las restricciones. Aún falta comparar trayectorias con Rapier y medir el coste de varios animales en juego.

### Caída contra un plano

`planeStep` usa el mismo reloj de 60 Hz. Subdivide cada paso en cuatro para actualizar los puntos de apoyo de los 14 segmentos y resolver ocho veces las bisagras y los contactos en cada subpaso. El plano se define por una normal unitaria y una distancia firmada al origen. Cada segmento aporta un punto de apoyo de su envolvente o cápsula. El impulso normal se mantiene positivo o nulo y las dos componentes de fricción se limitan juntas en el disco de Coulomb. Los impulsos se acumulan dentro del subpaso.

Al final del paso, el árbol de anclas fija las posiciones relativas dadas las orientaciones. Una traslación común conserva el centro de masa del conjunto. Si algún soporte atraviesa el plano físico, todo el conjunto se eleva lo justo a lo largo de la normal. La corrección posicional conserva las velocidades calculadas. Los controles de penetración y anclas miden el resultado después de esta corrección. Quedan fuera las colisiones entre animales, el reposo completo, la penetración entre muestras y la equivalencia de trayectoria con Rapier.

### Contactos con el terreno

`terrainStep` recibe una vista de solo lectura sobre alturas de parcelas de 49 × 49 muestras. El propietario mantiene vivos los datos durante el paso. La física interpola los dos triángulos de cada celda directamente, sin consultar la presentación. Una parcela ausente en cualquier muestra cancela el paso y deja intactos los cuerpos.

Para cada segmento se elige el vértice con menor distancia vertical y se calcula el impulso con la normal del triángulo correspondiente. La cápsula alternativa aproxima el apoyo a partir de sus extremos. La corrección final se aplica en vertical para conservar las coordenadas horizontales. Un contacto por segmento no captura todas las intersecciones entre caras o aristas. La prueba con los seis biomas mide la separación entre anclas en cada paso y contrasta los vértices finales con una consulta independiente del terreno en el ejecutable de pruebas.

### Animaciones para levantarse

`readRecovery` resuelve los canales de una especie contra sus huesos al leer el banco original. El paquete de validación conserva el manifiesto y binario separados de la aplicación. Cada clip guarda una única tabla de tiempos para todos sus canales. Con las cinco especies cargadas, esta organización evita 138 copias de 497 tiempos de 32 bits, equivalentes a 274 344 bytes de datos. El lector conserva también la ruta de pistas con tiempos independientes para otros clips.

`sampleRecovery` recibe dos poses locales y escribe en un tercer búfer del llamante. Mezcla la pose caída durante 0,65 s, reproduce el movimiento en 3,1 s y vuelve a la pose de pie durante 0,3 s. El desplazamiento final de la cadera se calcula respecto a esa pose de pie. El muestreo usa C++ y comparte la búsqueda del intervalo entre los canales. La comprobación de matrices locales usa el reproductor JavaScript solo para generar las referencias fuera del juego.

### Enlace de la física con la animación

`startFall` prepara los 14 cuerpos en una sola operación. `fallSnapshot` entrega orígenes geométricos y orientaciones al esqueleto. `FallRecovery` conserva la pose local de partida en el vínculo físico y reutiliza su última salida como pose caída. Al iniciar la recuperación, los cambios posteriores en los cuerpos ya no alteran esa pose. Solo hace falta un búfer adicional de transformaciones locales para muestrear la animación de levantarse.

El propietario decide cuándo iniciar la recuperación y aporta el tiempo de simulación. Las vistas son prestadas hasta el siguiente cambio de estado. Los errores invalidan la vista y permiten volver a intentar la operación. La raíz y el modelo conservan la transformación del inicio. Aún falta adaptar el apoyo al relieve y seguir el desplazamiento del animal.

### Apoyo durante la recuperación

`motion/rise-grounding.h` recibe la pose de `FallRecovery` y una función de altura del terreno independiente del renderizador. Cada recuperación simultánea utiliza su propio espacio de trabajo. Los datos del esqueleto y el banco de puntos son inmutables y deben sobrevivir a ese espacio. El exportador genera `<species>.recovery.wgs1` con las muestras de la malla completa, entre 1174 y 1857 puntos por especie. La ejecución C++ no requiere el exportador.

Se registra en tiempo cero el despeje mínimo inicial sin alterar la pose. En las muestras siguientes la pendiente se calcula a 60 cm a cada lado de la cadera. Su inclinación se limita a 0,35 radianes y se atenúa a lo largo de la animación. El objetivo de despeje converge a 1 cm en 650 ms, o en 150 ms si el animal empieza bajo la superficie. La corrección vertical se transforma al espacio local del padre. `view()` y `palette()` se prestan hasta la siguiente muestra o reinicio. Si falta altura válida, ambas salidas se invalidan y el consumidor puede reintentar sin perder el despeje inicial. La prueba sobre dos superficies usa el mismo medidor para comprobar el resultado, con un control sintético independiente de las transformaciones y el objetivo.

### Contacto de tela al levantarse

`bindCloth` clasifica las muestras del banco de recuperación al preparar el espacio de trabajo. Cada punto sigue el hueso de mayor peso y se incluye en todos sus antecesores de la cadena `ClothRear`. Las listas de cuerpo y tela son disjuntas. Las cadenas del león tienen 12 articulaciones y las del rinoceronte 15.

`RiseGrounding` ajusta primero la cadera con las muestras del cuerpo. En dos pasadas, cada articulación gira hacia la posición que da 1,5 cm de margen al punto más bajo de su grupo. Cada giro se limita a 0,6 radianes y se atenúa a la entrada y salida. Al cambiar una rotación se reevalúa el esqueleto antes de procesar el grupo siguiente. El ajuste vertical final vuelve a medir el conjunto completo. Este mecanismo corrige la pose con los huesos existentes y no simula tejido libre.

### Separación durante la recuperación

`physics/contact-offset.h` trabaja con listas prestadas de cajas alineadas con los ejes. `resolveOffset` añade un margen de 1,5 cm y hace cuatro pasadas, primero con los otros animales y luego con los sólidos. Una lista de animales vacía conserva el desplazamiento acumulado. El puntero nulo lo omite sin modificarlo. Si quedan contactos y hay otros animales, `clearOffset` busca el desplazamiento horizontal más corto entre caras candidatas, descartando los que atraviesan una barrera sólida desde fuera. La búsqueda exhaustiva en el peor caso tiene coste cúbico en el número de vecinos. Se deben entregar solo los obstáculos relevantes para el animal.

El resultado separa los errores de entrada de los contactos que siguen sin resolverse. `shiftRise` transforma el desplazamiento mundial a los ejes locales de la cadera. CTest genera las secuencias de contraste con el módulo JavaScript de referencia fuera del juego.

### Cajas de contacto de la malla animada

`RiseGrounding::sample` acepta opcionalmente los contactos de la escena. La caja se calcula con las muestras de recuperación tras corregir la tela. Si se aportan sólidos, se exige además el banco de vértices representativos `<species>.contact.wgs1`. Contiene entre 10 385 y 11 568 puntos por especie. Las instancias pueden compartirlo. Sin sólidos se evita leerlo.

Cuando hay vecinos se predice la altura de apoyo antes de separar las cajas. Tras un desplazamiento horizontal se recalcula la paleta y se vuelve a consultar el terreno. Solo se conserva la separación entre animales si toda la muestra tuvo éxito. `contacts()` expone el resultado mientras la pose siga disponible. El límite de cada obstáculo lo aporta el llamador y la corrección modifica la pose de presentación, sin escribir en la lógica de campaña.

### Control de recuperación en D3D12

`wild-world-render-test --motion <directorio-de-motion-packs>` usa el terreno de la escena y registra seis poses por especie. Parte de una muestra de carrera, avanza 150 pasos de física y después 243 pasos de recuperación a 60 Hz. Comprueba que las rotaciones y escalas finales coinciden con la postura inicial, permitiendo el ajuste vertical. Compara los píxeles de la caída y el inicio de la recuperación y vuelve a dibujar el instante de 0,65 s después de los demás. El reloj visual se fija a cero para aislar los cambios del esqueleto.

Con `WG_MOTION_CAPTURE_DIR` apuntando a una carpeta vacía, el control guarda cinco imágenes nuevas por especie además de las de marcha, carrera e impacto. El ensayo usa una cámara fija, un impulso de prueba y un animal cada vez. La lectura de píxeles sincroniza la GPU y no mide la fluidez de la partida. La postura de 0,65 s merece revisión en movimiento, en especial el apoyo del rinoceronte entre la hierba.

### Instancias de caída y coste de CPU

`motion/recovery-instance.h` conserva los cuerpos físicos y el espacio de trabajo hasta su reutilización. `fallStep` avanza un paso de física. La decisión de iniciar la recuperación corresponde al llamador. `beginRise` expone la edad cero y `riseStep` avanza a 60 Hz. Un fallo de superficie permite repetir la operación sin consumir ese paso. Un fallo del cálculo físico invalida la caída hasta un nuevo inicio. La pose y la paleta se prestan hasta la siguiente operación. Los recursos y el lanzamiento ajustado deben permanecer vivos mientras se usan.

`wild-animation-test --crowd <directorio-de-motion-packs>` prepara cinco especies y dos instancias por especie sobre Sabana, semilla 712. Reproduce grupos de 1, 5, 10 y 10 animales en serie. Comprueba los resúmenes de los componentes de cada paleta en 393 pasos por instancia y exige que las dos copias de una especie tengan poses distintas. El reloj excluye esas comprobaciones. La primera muestra de recuperación incluye el inicio de la transición.

En una ejecución Release, la preparación de diez instancias y sus lanzamientos solicitó en total 2 107 944 bytes al contador de `operator new`, incluidos temporales y excluidos los recursos comunes. Esta suma no mide memoria residente. Durante el recorrido no se observaron nuevas solicitudes en ese contador. El percentil 95 por paso para cinco animales fue de 2,05 ms en caída y 1,46 ms en recuperación. Con diez animales, ningún paso medido superó 16,667 ms. Estas cifras corresponden a un control de CPU aislado en este equipo. Queda medir la partida completa con la GPU en marcha.

### Publicación de poses independientes del dibujo

`motion/palette-exchange.h` reserva tres lotes para un productor y un consumidor. Cada publicación agrupa identificadores, orígenes y matrices de articulaciones ya calculadas. Las secuencias son crecientes. Un fallo de validación cancela el lote completo y permite reintentar la misma secuencia. Un lote válido sin actores comunica una escena vacía. El lector adquiere el último lote completo y lo mantiene hasta `release()`. Se pueden descartar poses intermedias sin descartar pasos del reloj físico. Este canal transporta poses, nunca órdenes de campaña.

En el control `--crowd` cada lote de diez animales contiene 32 896 bytes de matrices. El intercambio, la copia de destino y la instrumentación solicitaron en conjunto 140 216 bytes durante la preparación. El control de frecuencia de lectura usa un solo hilo para reproducir los retrasos de forma determinista. Compara los resúmenes de cada paso contra la ejecución sin publicación. Una prueba separada usa dos hilos y valida la integridad de cada lote adquirido y la llegada de la última secuencia.

### Entrega de matrices a SDL_GPU

Un animal puede indicar una fila de la paleta mediante `WorldActor::motionIndex` y una identidad no nula en `motionId`. La posición se expresa en el origen de la fila, con escala unidad y giro ya incorporado en las matrices. El actor deja `bones` vacío. Para cada modelo residente, `prepare` comprueba identidad, índice, origen y número de articulaciones antes de copiar matrices. Si aún no hay modelos residentes que usen la paleta, omite esa copia.

El lector mantiene el préstamo de `PaletteExchange` hasta que termina `WorldRenderer::prepare`. El renderer no guarda el puntero. Copia el lote completo una vez al principio del búfer mapeado y coloca después las paletas individuales y la del guía. Los desplazamientos del shader se expresan en unidades de cuatro flotantes. La capacidad conjunta se limita a 64 MiB. La ruta es optativa y aún requiere que quien llama sincronice los metadatos de los actores y la secuencia del lote.

### Lectura de poses con saltos de secuencia

`RecoveryInstance::actorPalette` presta las matrices, su identidad y su origen hasta la siguiente actualización. La física no conoce SDL ni espera confirmación del lector. `PaletteExchange` copia los datos a una de sus tres reservas. El lector llama a `projectPalette` con la última secuencia que aceptó y actores que ya tienen asignada su identidad. Solo se modifican las coordenadas y el índice de fila. Se admiten saltos de secuencia y filas adicionales. Una secuencia antigua, un actor requerido ausente, una identidad repetida o una posición que no cabe en un flotante se rechazan antes de modificar el primer actor.

El llamador mantiene las identidades estables dentro de cada sesión y entrega el mismo lote a `prepare`. El ensayo de recuperación comprueba que las seis imágenes solicitadas corresponden a la publicación más reciente. No mide cadencia de juego ni determina cuánto tarda en llegar el modelo.

### Modelos en tránsito

`AnimalSampler::actorPalette` presta una fila hasta la próxima llamada a `sample`, incluso si esa llamada falla. El productor puede publicar sin conocer la residencia del modelo. El dibujo sigue llamando a `update` durante la carga para recoger la finalización y proyectar el lote actual. Los modelos pendientes quedan fuera de la transferencia de huesos y conservan el marcador. Al hacerse residente el animal, los metadatos de `update` y la paleta de `prepare` deben pertenecer a la misma publicación.

El control `--motion` cambia la fase mientras llega el archivo. La lectura de imagen de la primera aparición se compara con una segunda representación de esa fase mediante la ruta individual. El tiempo hasta la aparición incluye esa primera lectura y excluye las capturas posteriores de contraste.

### Estado lógico de campaña

`readCampaignAnimal` toma una fila ya deserializada de `raid.animals`. Extrae el identificador numérico y conserva vistas de las cadenas de la fila. El productor debe consumirlas antes de cambiar o liberar ese almacenamiento. Se distinguen animales ordinarios, ausentes, bajo control físico y filas inválidas. Solo el primer caso escribe el resultado. Una ruta vacía conserva la diferencia entre camino presente y ausente al calcular la fase de espera.

La prueba `wild-campaign-reference-test` usa `animalPose` de la web como referencia fuera de la partida. Mide las llamadas a `new` durante la lectura de la fila ya construida, sin incluir el análisis del JSON. Comprueba los tiempos con una tolerancia de 10⁻⁸ s y verifica la identidad y finitud de las paletas. No compara el apoyo sobre el terreno, el rumbo de los recorridos ni las matrices contra Three.js. El canal de campaña jugable sigue intacto.

### Publicación de grupos con recursos compartidos

`publishAnimals` recibe estados ordinarios, un muestreador dedicado por especie y una función de altura. No necesita conocer el renderer ni el formato del guardado. `PaletteExchange::publishRows` copia cada paleta al espacio de escritura antes de pedir la siguiente, de modo que el mismo muestreador puede reutilizar la memoria. Un fallo cancela toda la publicación y conserva la última secuencia válida. Una publicación vacía permite retirar el grupo.

Este uso compartido es válido para acciones ordinarias sin historial de impacto. Los animales con reacciones o caídas conservan su propio estado. El control de memoria cubre la ruta caliente de publicación y lectura, con los activos, los muestreadores y las tres reservas del intercambio ya creados.

### Control de incursión sobre el terreno guardado

`wild-raid-motion-test` descomprime el guardado de prueba `sabana712-blessed-millet` en la compilación. Reconstruye el terreno y las construcciones, usa el reloj del guardado y muestrea las poses a la altura de cada animal. El primer encuadre cubre tres ataques y el segundo tres entradas. El control de exclusión empieza cuando el renderer confirma la residencia. Repite la toma completa para comprobar estabilidad y exige que cada animal contribuya a la imagen. Se comparan las paletas de grupo en orden invertido con las individuales calculadas en C++.

Para conservar las dos capturas se puede añadir un directorio existente como último argumento de `wild-world-render-test --raid-motion <packs> <snapshot.json> [directorio]`. Las lecturas síncronas de la GPU sirven para comparar imágenes. No miden la cadencia normal del juego.

### Transporte opcional de animales ordinarios

Con `nativeAnimals: 1` en la solicitud de inicio, el proceso de campaña conserva el orden de `actors` y entrega objetos con los campos lógicos que consume el lector de C++. De cada ruta envía como máximo el primer punto. El motor de campaña deja de calcular la pose visual de esos animales. Se conservan las tuplas de trabajadores y de animales con caída, impacto o paleta física. La opción no es compatible con el prototipo anterior `--wild-actors`.

El control con `LivePipe` verifica que las dos sesiones conservan las mismas respuestas fuera de la representación de actores, incluido el tipo de acuse de avance y su identificador. El motor usado en este ensayo indicó `advanceUnconfirmed` en los tres avances. La prueba comprueba progreso, sin atribuir un consumo exacto a esos comandos.

### Acción resuelta y vida del mensaje

`decodeLiveAnimal` copia los campos necesarios a un `WorldActor` independiente del mensaje. `sampleId` indica qué animal admite muestreo nativo. `motionId` queda reservado para las matrices preparadas que llegan al renderer. El rumbo de la vista en vivo es el confirmado por la sesión, como en la tupla anterior. En las comparaciones de guardados se usa el ángulo del siguiente destino si existe.

`sampleAction` recibe posición, rumbo y tiempo de una acción ya resuelta. Aplica la corrección de marcha y el apoyo sobre el suelo. Acepta el redondeo del extremo de la duración a precisión simple sin volver a iniciar el clip. Está destinado a las acciones ordinarias y no actualiza la historia de impactos.

### Animación de animales en sesión

En `wild-native`, `WG_NATIVE_MOTION_DIR` debe indicar una ruta absoluta, por ejemplo el directorio `motion-packs/Release` del build. Generar los paquetes con el objetivo `wild-motion-packs`. La opción se lee al abrir el mundo. Al jugar, LiveWorld pide al motor los campos lógicos de los animales ordinarios. Comprueba el marcador de la respuesta, conserva los datos de cada actor y corta la interpolación al cambiar de fuente de pose. La campaña sigue enviando tuplas para trabajadores y animales con impactos o física.

AnimalBank lee WGM2 y WGS1 por especie en segundo plano, con una carga en curso como máximo. AnimalDraw evalúa la acción tras interpolar y presta una única tanda de matrices al renderer hasta terminar la preparación del cuadro. El límite es de 128 paletas de hasta 80 articulaciones. Cada actor conserva su clip WGA mientras espera, si falla su paquete o si supera la capacidad. La simulación no consulta la disponibilidad gráfica. Cerrar el mundo descarta los datos pendientes y la sesión siguiente crea un lote vacío. AnimalDraw guarda hasta 128 asociaciones ordenadas entre índices de origen y paletas. WorldRenderer::update las valida y las aplica sobre su propia copia, conservando el índice original aunque se excluyan modelos pendientes. Las asociaciones se descartan antes de reutilizar las matrices. El renderer conserva su lista durante el dibujo. Para detectar identificadores duplicados ordena un vector reutilizable de índices sin reordenar los actores ni guardar referencias a sus cadenas.

### Prueba integrada de una incursión

`wild-raid-view-test` usa el mismo WorldView que el juego, el proceso de campaña local, el terreno y el renderer D3D12 con salida de 640 × 360 fuera de pantalla. CTest proporciona el guardado, la ruta de paquetes y un dispositivo de audio simulado. Para guardar una captura se puede añadir al ejecutable una ruta PNG libre tras el argumento del guardado. La prueba genera los vértices del HUD y captura únicamente la escena 3D.

La transición inicial consume entradas incluso con movimiento reducido. La prueba deja avanzar el reloj de presentación antes de enviar G y mantiene a cero el delta de campaña. Tras recibir el estado inicial y completar los recursos, centra la cámara en el primer animal. Compara dos lecturas del mismo cuadro y una tercera con los animales muestreados omitidos solo del dibujo. Esa diferencia acredita la contribución del grupo al encuadre. El control de dos cámaras de `wild-raid-motion-test` verifica la contribución individual de los seis actores por separado.

Tras comprobar la restauración exacta de la imagen, el control integrado alimenta el mundo con deltas de 1/60 s. Exige avance en dos publicaciones, al menos 0,08 s en el reloj del juego, identidad y tamaño de las seis paletas, variación de matrices y un cambio visible en el conjunto de la escena. El PNG opcional sigue correspondiendo al cuadro inicial.

### Perfil opcional de la incursión

Con `WG_RAID_PROFILE=1`, la prueba integrada compara por identidad la fase, el desplazamiento y la mayor variación de las matrices desde la pose inicial. Tras las lecturas de imagen, prolonga el recorrido hasta 1,5 s de campaña, 180 cuadros o la pérdida de la muestra de seis animales. Registra por separado el tiempo del hilo en `advance`, `prepare` y el envío de la escena. La clasificación distingue cuadros con y sin cambio observado del reloj. Las esperas de prueba y la lectura de la textura quedan fuera de esas medidas. El contador de reservas solo observa `new` y `new[]` ordinarios en ese hilo.

### Historial de reacción por animal

`AnimalSampler::sampleAction` acepta un `ImpactHistory` externo por identidad y esqueleto. En él se guardan dos conjuntos de rotaciones locales de hasta 80 huesos, la base más reciente antes de aplicar la reacción y la captura al inicio de cada golpe. El muestreador mantiene su memoria de trabajo compartida por especie. La reacción y el ajuste de patas deben completarse antes de confirmar la captura. El dueño reinicia el historial al reutilizarlo con otro esqueleto o sesión. La entrada sin historial sigue disponible para acciones sin impacto.

`readLiveHit` convierte la fila de campaña a valores propios. Conserva `magicImpact.at` como clave y usa `impactAt` para el comienzo visual, con `at` como valor en su ausencia. El estado físico `magicDown` excluye esta ruta. La lectura no cambia la salud, el reloj ni las órdenes.

### Golpe y prioridad de la física en sesión

En la ruta opcional de animales, la campaña proyecta dirección, punto, suelo, radio, intensidad y tiempos de los impactos. `LiveWorld` interpola el reloj visual de los animales junto con las posiciones, sin extrapolar. Un animal con `magicDown` o paleta física confirmada conserva la vía de tupla. No se aplica una reacción adicional a una pose física.

`AnimalDraw` reserva una sola tabla de 128 historiales de rotación al abrirse, unos 645 KiB adicionales. Las etiquetas de identidad y especie se recorren por separado, sin copiar la tabla al preparar cada cuadro. Un error de preparación descarta el lote y sus etiquetas. La baja de un animal, el cambio de especie o la transferencia a física retiran la etiqueta, y el siguiente ocupante reinicia el historial al adquirirla. La espera de un recurso conserva la ruta de animación horneada.

### Arranque de caída desde una acción real

`AnimalSampler::launchPose()` presta la pose local hasta la siguiente muestra. Solo se ofrece tras una acción resuelta correctamente sin reacción activa. La elevación de suelo y patas ya calculada se incluye en el modelo. El león conserva la corrección de la columna. La prueba reconstruye las matrices de deformación y contrasta cada componente con una tolerancia absoluta de 0,00002.

`ImpactLaunch` evalúa esa pose, captura los 14 segmentos y ajusta los volúmenes del modelo. Usa la dirección e intensidad del golpe, la masa de la especie, escala uniforme, orientación y velocidad previa cero. La preparación reutiliza el espacio reservado en el constructor. Solo se puede leer el resultado si `ready()` es verdadero. Debe permanecer sin cambios mientras una recuperación lo use. El ensayo parte de la última muestra observada antes del contacto, hasta 51 ms antes. Los pasos de física son un cálculo aparte y no corresponden uno a uno a las publicaciones de la campaña.

### Ciclo físico con límite de trabajo

`ImpactCycle` posee la preparación del impacto y el reproductor de recuperación. Recibe tiempo de simulación en nanosegundos y un máximo de pasos por llamada. A 60 Hz conserva el tiempo pendiente y admite llamadas con tiempo cero para terminar el trabajo atrasado. El último paso de caída muestra la pose inicial de la recuperación. El último paso de recuperación conserva la pose final y descarta el exceso de tiempo. Un error invalida la salida hasta reiniciar el ciclo. Los 150 pasos de caída del ensayo son un parámetro de comparación.

La malla de colisión del búfalo andando al 23 % del clip produjo una arista dirigida duplicada. Si falla la construcción, el segundo intento omite vértices repetidos y reduce la tolerancia usada para detectar caras visibles. Ambos intentos exigen una envolvente cerrada, orientada y con planos de soporte válidos.

### Observación del reposo

Cada paso válido de caída mide la velocidad lineal más 0,12 veces la angular de cada uno de los 14 cuerpos y conserva el máximo. A 60 Hz se exige una edad superior a 36 pasos y más de 15 pasos seguidos por debajo de 0,28. La preparación del giro requiere otros 19 pasos continuos de reposo o superar los 300 pasos de caída. Los límites se evalúan con enteros para evitar la acumulación de errores al sumar segundos.

`rollOrientation` compara los ejes Y del segmento caído y la orientación de entrada al levantamiento. Si ambas proyecciones horizontales superan 0,25, devuelve la corrección de rumbo del objetivo. El resultado representa la orientación deseada. La rotación física requiere un controlador separado.

### Control de giro a 60 Hz

`RollDrive` conserva la relación inicial entre segmentos al orientar el conjunto hacia el objetivo. Aplica la aceleración angular limitada y convierte los pares de apoyo y corrección con el tensor inverso de inercia en coordenadas mundiales. Confirma los 14 cambios de velocidad juntos antes de integrar la física. Para el criterio de alineación mide el peor ángulo y la mayor rapidez angular de los dos primeros segmentos antes del impulso.

`RollClock` exige nueve pasos consecutivos por debajo de 0,45 radianes y 0,65 radianes por segundo. El plazo ordinario de 210 pasos se amplía hasta 150 por contactos confirmados con otros cuerpos en recuperación y hasta 90 por progreso reciente. La entrada de contacto la proporciona el simulador. Agotar el plazo se registra como un resultado distinto de la alineación.

### Giro sobre el terreno

`RollTarget` evalúa el clip de recuperación al terminar su entrada de 0,65 s. Reconstruye la orientación del segmento raíz a partir de las matrices del esqueleto y las relaciones capturadas en el impacto. La orientación final conserva la dirección de la caída en el plano horizontal cuando se puede determinar.

`RollSession` parte de los cuerpos en reposo y conserva un préstamo del lanzamiento. Cada paso confirma juntos el impulso, el avance de los cuerpos, los contactos con el terreno y el reloj. Un fallo de terreno permite reintentar el mismo paso. Los ensayos usaron un animal cada vez, sin contacto con otros cuerpos en recuperación.

### Continuidad al terminar el giro

`motion/roll-player.h` conserva la pose de pie y toma prestado el lanzamiento estable. Calcula la paleta con los cuerpos del giro y solo habilita la subida al alcanzar la alineación. `rollRoot` recupera el extremo de la pelvis desde el centro y la orientación del cuerpo, descuenta el desplazamiento horizontal de partida, consulta el terreno y aplica el giro al rumbo. Se vuelve a enlazar el esqueleto antes de muestrear la edad cero. La prueba suma el origen a la traslación de cada matriz y exige error inferior a 1e-5 en todos los componentes. Es una garantía en el instante de enlace, no una cota del desplazamiento entre pasos físicos. El vencimiento activa la recuperación alternativa descrita más abajo.

### Secuencia de impacto independiente del dibujo

`motion/impact-sequence.h` conserva el lanzamiento y encadena caída, giro y subida con el reloj de simulación. El reposo o el límite de caída activan el giro. Al alinear se publica la subida a edad cero en ese mismo paso. El presupuesto por llamada conserva la deuda hasta un estado terminal. Si vence el giro se pasa por `generic` antes de `complete`. Esta ruta funciona en paralelo en pruebas y aún no reemplaza las decisiones de campaña. Los lectores de `PaletteExchange` pueden omitir entregas sin intervenir en el avance.

### Proyección de la caída en SDL_GPU

`ImpactSequence::project` permite situar el origen bajo la pelvis sin cambiar el reloj físico. Resta el desplazamiento del origen a cada traslación de la paleta. La prueba de Sabana midió hasta 2,6791 m de desplazamiento horizontal y exigió error inferior a 1e-5 en cada componente en mundo. Una zona temporal de matrices por productor basta para publicar en serie. `wild-world-render-test --motion <packs>` acepta `WG_ROLL_CAPTURE_DIR` apuntando a una carpeta vacía distinta de `WG_MOTION_CAPTURE_DIR`. Publica cada paso por `PaletteExchange`, lee seis poses por modelo y comprueba la repetición del giro. El coste registrado de avance y publicación excluye las capturas. La proyección aún no sustituye la presentación física normal de la campaña.

### Postura alternativa y cadenas de dos segmentos

`BracePose` copia las dos poses locales con la misma raíz y el mismo modelo. Flexiona el cuerpo y pliega la tela trasera hasta el 42 % de la duración, luego interpola hacia la pose de pie. `LimbIK` opera sobre índices de hueso y recibe objetivos absolutos en mundo. Comprueba la ascendencia de la cadena y solo publica los tres huesos después de resolver posición, peso y orientación. Las pruebas ejercitan brazos y piernas, peso cero y uno, objetivos alcanzables y rechazo de cadenas invertidas o fuera de rango. El cálculo de metas y el enlace se detallan a continuación.

### Recuperación con apoyo de las cuatro extremidades

`GenericRise` copia las poses de inicio y destino y prepara los objetivos de apoyo con `BraceGoals`. Por paso interpola la postura, resuelve los cuatro miembros y aplica con `BraceGround` únicamente la elevación vertical necesaria en la cadera. Las referencias de skin corresponden a las muestras de recuperación de cada especie. Se requieren los cuatro miembros y ambos orígenes iguales. El contador de new ordinario permaneció estable durante el recorrido medido. Las pruebas aún no acreditan equivalencia visual con la recuperación web.

### Giro sin alineación

`RollPlayer` usa el resultado de `RollClock` para elegir la subida. Cuando se agota el tiempo, reconstruye la postura desde los cuerpos del último paso y llama a `GenericRise` con la raíz y el rumbo reconciliados. `ImpactSequence::generic()` conserva la elección al completar y se limpia al reiniciar. La prueba sobre plano con el león verifica cada paleta contra la ejecución por etapas y exige el mismo resultado final con presupuesto de dos pasos. El tiempo de esta prueba todavía no controla la duración de la caída en la campaña.

### Contactos al levantarse después del giro

`ImpactSequence::advance` acepta una vista de contactos válida durante la llamada. Si los vecinos se mueven entre pasos, el productor debe suministrar una vista actualizada por paso. `contacts()` conserva el último resultado de la subida con clip hasta reiniciar o fallar. La vía genérica solo aplica el apoyo vertical. `project()` traslada el origen y compensa las matrices para conservar la pose. La pared del ensayo se genera a partir de la envolvente del modelo. La conexión con muros y vecinos reales de campaña sigue pendiente.

### Reloj físico confirmado

Al abrir una sesión de diagnóstico con `nativeAnimals:1` y `traceImpact:1`, el host añade `impactOwners` con sesión, secuencia y datos lógicos de los animales en `magicDown`. `ImpactTracker` conserva una fila lógica previa y contrasta identidad, especie, tiempos de lanzamiento e impacto y presencia de paleta. Una primera observación física sin fuente queda sin asociar. Para 2599 la última muestra lógica precedió 40 ms a `since` y la primera publicación física llegó 10 ms después. La primera vista sin propietario se observó a los 8,61 s del golpe. Esa hora acota la liberación, no identifica el instante exacto. El host sigue usando la física y el transporte de matrices existentes. La opción de diagnóstico no cambia la navegación ni sustituye la orden de liberación.

### Impactos en tiempo confirmado

`ConfirmedImpact` calcula la edad en nanosegundos desde `since` y entrega el incremento a `ImpactSequence` a 60 Hz. Puede agotar el trabajo pendiente con el mismo tiempo confirmado. Conserva la última pose hasta la liberación explícita. Si el reloj retrocede o deja de ser representable, descarta esa pose. La prueba con cinco especies no registró llamadas a `new` durante las actualizaciones.

`wild-live-guardian-test` compara las mismas observaciones con dos presupuestos y frecuencias de lectura. Calcula la posición de la cadera al transformar el origen articular de la pose de enlace por la matriz de piel y sumar la traslación de cada actor. Comprueba la pose inicial antes del primer paso de física. Las diferencias de trayectoria y fase respecto a la campaña se registran para diagnóstico. La prueba cubre un solo impacto en Sabana y el primer instante observado sin propietario solo acota cuándo se liberó.

### Impulso sobre cuerpos en movimiento

El primer lanzamiento y los siguientes comparten `prepareImpulse`. `ImpactFall::reimpulse` usa la masa del perfil, reemplaza la velocidad lineal de los 14 cuerpos y suma el impulso angular a la pelvis con la inercia en su orientación actual. Conserva el esqueleto y reinicia el contador de reposo. Se comprueba la entrada completa antes de aplicar cambios. La prueba rechaza tanto intensidad no finita como orientación inválida del último cuerpo y no registra llamadas a `new` tras construir la instancia. Es una prueba de componente con un segundo golpe controlado.

### Golpes sucesivos en una secuencia física

`ImpactSequence` toma los cuerpos de la fase activa, conserva los pasos acumulados y rechaza los golpes repetidos, de otro actor o anteriores al último impulso. Antes de aplicar el golpe, el llamador debe consumir los pasos pendientes. `ConfirmedImpact` exige que la hora de confirmación coincida con la última actualización y permite hasta 10 ns de redondeo en la hora del golpe. Una orden inválida mantiene la pose. Un retroceso del reloj de simulación en `update` sigue invalidándola. Son pruebas de secuencia independientes de la campaña.

### Nuevo lanzamiento desde la postura de recuperación

`relaunch` toma la postura de la recuperación en el paso de simulación confirmado. Reutiliza el espacio del lanzamiento anterior para ajustar las formas de colisión y vincula los cuerpos a la pose actual. Reinicia la subida y mantiene los pasos acumulados y el resto fraccionario. La operación se verifica con golpes controlados y sin llamadas observadas a `new` durante el ciclo. Los cambios siguen dentro del componente en pruebas. La campaña sigue resolviendo su propia física.

### Planificación de tres impactos independientes

`ImpactGroup` toma prestadas hasta tres instancias ya preparadas. Un solo productor distribuye los pasos a 60 Hz por turnos y conserva la deuda. `publishImpacts` solo publica instancias válidas y sincronizadas con el mismo tiempo confirmado. Reutiliza una zona temporal para la proyección y copia cada fila al espacio libre de `PaletteExchange`. El consumidor conserva su préstamo sin que la física consulte el estado de la GPU. Las pruebas no detectaron llamadas a `new` tras la preparación. El presupuesto limita pasos, no fija el coste en milisegundos. Todavía no hay colisiones físicas entre las instancias.

### Prueba de grupo con imágenes D3D12

`wild-world-render-test --motion` con `WG_GROUP_CAPTURE_DIR` apuntando a un directorio vacío genera cinco imágenes de 640 × 360. Las tomas de control omiten un actor cada vez para verificar su contribución. La captura repetida en movimiento coincidió byte a byte. Se usan modelos ya residentes.

En una ejecución de Windows Release se procesaron 1 603 pasos en 1 137 llamadas de hasta dos pasos. El percentil 95 de `ImpactGroup::update` fue 0,801 ms y el máximo 1,253 ms. La medición excluye preparar recursos, publicar, dibujar y leer píxeles. Los objetos directos ocupaban 156 208 bytes como mínimo, sin contar almacenamiento dinámico ni GPU. Estas cifras no miden el tiempo de cuadro ni la memoria de una partida.

### Publicación conjunta de animación y física

`publishScenePoses` toma filas de campaña y un grupo de impactos sincronizado. Copia la postura de cada animal antes de reutilizar el muestreador de su especie. Después proyecta los cuerpos con la misma zona temporal. El lote se publica en una sola operación. Si falta espacio, hay identidades repetidas o quedan pasos pendientes, se conserva la publicación anterior y se puede reintentar sin consumir la secuencia. Las pruebas no detectaron llamadas a `new` durante la publicación tras preparar los recursos.

### Separación de la liberación lógica y visual

El primer registro ordinario apareció 0,15 s después de observar la liberación lógica. Todavía incluía el golpe anterior. El seguimiento reconoce ese golpe solo si coinciden el propietario ya liberado, la especie, las marcas de tiempo y los parámetros originales. Se rechazaron tanto una intensidad alterada como el mismo golpe sin historial. La prueba mantiene la última postura nativa hasta la reaparición de la fila ordinaria. Falta mezclar la salida de la recuperación.

La prueba reconstruye los lotes con las filas de actores del proceso de campaña sin leer sus matrices como entrada. No registró llamadas a `new` durante las actualizaciones del grupo ni al publicar. La captura de JSON, el resto del proceso y la comparación independiente quedan fuera de ese contador. La autoridad de juego sigue sin cambios.

### Sesiones de impacto y geometría al volver a caer

`ImpactSession` toma en préstamo los recursos previamente creados por especie, mantiene hasta tres identificadores activos y delega en `ImpactGroup` el presupuesto de pasos. Una identidad invalidada conserva su plaza hasta la liberación explícita. La prueba de incursión reutiliza la misma plaza con otra identidad. Al golpear al búfalo cinco pasos después de empezar a levantarse, la construcción incremental de la envolvente convexa duplicaba una arista orientada. Un tercer intento con banda de inserción relativa de 1e-15 mantiene los mismos criterios finales de soporte, degeneración y cierre. Esta ruta se prueba en el componente C++ paralelo. La autoridad de campaña sigue usando su física existente.

### Retorno a la locomoción

`ImpactSequence::completedPose()` presta la pose local una vez completada la incorporación. `ExitBlend` la copia antes de liberar la instancia física y toma como destino la pose ordinaria en cada muestra. La interpolación cúbica suaviza la raíz y los huesos. La posición y orientación de la cadera se interpolan en coordenadas mundiales y se convierten al marco del padre para conservar el giro aunque cambie el rumbo de navegación. Se usan reservas separadas para trabajo y publicación. Una muestra rechazada conserva el resultado anterior. El reloj sigue el tiempo confirmado, sin consultar al dibujado.

### Publicación de transiciones de marcha

`publishScenePoses` acepta hasta tres transiciones muestreadas por el productor. Cada transición sustituye la paleta de una fila ordinaria válida sin cambiar su posición en el lote. Se comprueban identidad, especie, tiempo y número de matrices antes de entregar el conjunto al lector. La prueba de incursión espera a que vuelva la fila ordinaria, copia la pose completada y libera la plaza física antes de mezclar con un destino móvil. En la traza observada transcurren 0,15 s desde la liberación lógica hasta esa primera fila. El inicio de la mezcla se rige por la disponibilidad de datos de movimiento, sin consultar el estado de la GPU. El control opera en paralelo a la física de campaña. Sigue pendiente resolver diferencias de trayectoria y evitar el doble muestreo de la fila de salida.

### Verificación visual del retorno a la marcha

Con `WG_ROLL_CAPTURE_DIR` y `WG_EXIT_CAPTURE_DIR` en directorios vacíos distintos, `wild-world-render-test --motion` continúa la recuperación real con un destino de prueba que gira y se desplaza 30 cm. Se comprueban cuatro imágenes por especie, visibilidad respecto al terreno, márgenes y repetibilidad. La prueba usa el mismo renderizador y la posición final del ciclo físico. Las capturas son puntos de control, no una medición de fluidez entre fotogramas.

### Muestreo y entrega de un cuadro completo

`sampleAndPublishScenePoses` obtiene la pose local del mismo muestreador que validó la fila ordinaria. Cada `ExitBlend` prepara el resultado en sus buffers de trabajo. El productor confirma los cambios al entregar el lote al intercambio de paletas y los cancela si se rechaza una fila. Una preparación ajena se conserva. El lector solo consume la copia del lote. La prueba compara el número de consultas de altura para dos transiciones y un animal ordinario con el de tres muestras individuales, incluida la recuperación tras un fallo de la última fila.

### Cálculo de la cadena hasta la cadera

`HipChain` guarda una vez los índices de los antecesores de la cadera. La transición recorre esa cadena para obtener el destino y el padre de la pose mezclada. Solo genera la paleta completa tras la corrección. La prueba `wild-impact-launch-test` con `WG_EXIT_BENCH=1` mide 15 lotes de 100 muestras intermedias por especie después de 20 de calentamiento. En una comparación local de Release contra b9564e933, la mediana en µs por muestra pasó de 8,51 a 6,23 en jabalí, de 30,48 a 19,54 en león, de 28,41 a 19,45 en rinoceronte, de 8,93 a 6,29 en hiena y de 24,33 a 16,04 en búfalo. El contador de `new` se mantuvo en cero. La prueba no mide la duración del cuadro del juego.

### Coste por observación en la prueba de incursión

`WG_RAID_COST=1` activa la medición de `wild-live-guardian-test`. El registro conserva hasta 256 observaciones y se imprime al final. `node animation/tests/raid-cost-summary.cjs ruta.log` agrupa los tiempos por fase al publicar, separando las transiciones. Suma el análisis de la fila, las actualizaciones necesarias para vaciar la deuda, la publicación y la adquisición del lote. Quedan fuera el inicio del impacto, la comunicación con el proceso de campaña, las verificaciones y el dibujo. En esta pasada local la mediana fue 1,25 ms y el percentil 95 fue 5,40 ms. El coste de actualización domina las observaciones más lentas, aunque falta aislar qué parte del cálculo físico lo explica.

### Soportes de terreno por paso físico

La envolvente de cada cuerpo contiene 96 puntos de soporte que pueden repetirse. En los lanzamientos de prueba, las cinco especies presentaron entre 458 y 534 puntos distintos por animal, sobre 1344 entradas repartidas en 14 cuerpos. `distinctHull` conserva la primera aparición de cada punto exacto. Los cuatro subpasos y la estabilización recorren esos índices en su orden original. Se compararon el punto, el plano y la separación contra el recorrido completo en los 70 cuerpos con tres orientaciones y dos terrenos. La mediana de actualización durante el giro bajó de 5,232 a 3,548 ms por observación en la traza medida. El percentil 95 de la suma de las etapas medidas sigue sin representar un tiempo de fotograma.

### Vida de los índices de apoyo

`ImpactLaunch` prepara los índices junto a la geometría y los conserva en un bloque fijo de aproximadamente 1,4 KiB. Al preparar otro lanzamiento se invalidan antes de recalcularlos. El terreno se sigue consultando en cada paso. `WG_TERRAIN_BENCH=1` en `wild-impact-launch-test` alterna el orden de las dos variantes y mide 19 lotes de diez pasos tras el calentamiento. Las medianas de la prueba local pasaron de 211,69–219,11 µs a 203,10–213,10 µs según la especie. No hubo llamadas a `new` durante los pasos medidos. El percentil 95 de la suma de etapas del control de incursión pasó de 3,707 a 3,652 ms en dos recorridos con idéntica secuencia de observaciones.

### Comparación de articulaciones en coordenadas mundiales

`animation/tests/impact-delta.h` obtiene el pivote de cada articulación resolviendo la transformación inversa de enlace y compara cada paleta con su propio origen. `maxRelative` descuenta el desplazamiento de la cadera. Los picos por fase se eligen por distancia mundial máxima a igualdad de instante, aunque las fases de los motores puedan diferir. El lector prepara los pivotes una vez. Los controles de las cinco especies comprueban desplazamientos conocidos, rechazo sin modificar la salida y ausencia de llamadas a `new` al comparar. La captura es de prueba y su cadencia no permite identificar por sí sola el primer paso físico divergente.

### Obstáculos durante la caída y el giro

`TerrainView.solids` presta al motor una lista de cajas alineadas con los ejes. Cada subpaso calcula los seis puntos extremos por cuerpo una vez y compara sus proyecciones con las cajas activas. La cara de mayor separación determina el contacto con un margen de 5 cm. El solucionador aplica hasta tres contactos de caja por cuerpo además del terreno. Si se supera el límite, se rechaza el paso entero. El almacenamiento tiene tamaño fijo y se inicializa solo al recibir cajas. La prueba por ejes puede anticipar contacto en esquinas. La corrección final de posición sigue dedicada al terreno y no se garantiza detección continua frente a paredes. Falta suministrar obstáculos de campaña y colisiones entre animales.

## Actuación y animación de presentación

El hilo de preparación comprueba el conjunto de cinco pares de bancos y las cinco mallas junto al ejecutable. WorldView recibe el resultado antes de iniciar la campaña. Si falta algún recurso conserva el protocolo anterior. WG_NATIVE_MOTION_DIR admite una ruta absoluta o el valor off para pruebas de contraste. La lectura y la validación del contenido permanecen en AnimalBank. La disponibilidad de la animación nunca condiciona el avance del reloj.

Las reacciones de vecinos usan avisos de actividad y el marcador compatible más cercano. Las bestias aplican una inclinación breve sobre una copia de la paleta muestreada evitando los impactos activos. El guardián emplea los gestos de voz y el banco de expresiones. El modelo original de la granjera conserva su textura. Al preparar el recurso se deriva una máscara del trazo y las deltas de párpado. El shader reutiliza un hueco libre de material para colocar la máscara a la altura de cada párpado. Modelos con otra topología conservan su propio material.

## Apertura de una partida con poblado

El reproductor de presentación consume el MP4 original desde opening. En Windows, Media Foundation se carga dinámicamente en un hilo de decodificación. La cola acotada reutiliza tres imágenes BGRA y el reloj de reproducción parte de la primera imagen. CMake genera la pista PCM estéreo para SDL con FFmpeg durante la compilación. Si falta el decodificador se conserva el jardín interactivo. El vídeo se puede omitir con Intro, Espacio, Escape o el control de pantalla.

El mundo se prepara en paralelo. La transición al cielo espera tanto el fin u omisión del vídeo como la disponibilidad del mundo. Solo al entrar en la partida se inicia el tutorial conforme al perfil. La simulación sigue siendo independiente de los recursos audiovisuales.

## Salida de Three.js en Windows y web

El objetivo es compartir el dibujo de Wild Runtime entre SDL_GPU sobre D3D12 en Windows y SDL_GPU sobre WebGPU en el navegador. Mantener el estilo visual de SDL3. La simulación publica estados confirmados y puede avanzar sin conocer el dispositivo, la residencia de texturas o la disponibilidad de un modelo.

1. Usar el inventario como referencia para la cobertura de la nueva implementación. La compilación Windows de este lote incluye en `engine/campaign.cjs` los módulos de Three core, module, SkeletonUtils y el decodificador de Meshopt. Construir en paralelo las funciones CPU de poses, esqueletos y física, incluidos impactos, recuperación, guardado y reanudación. Conservar las reglas JS y WASM que ya funcionan. Verificar los dos paquetes finales mediante los metadatos de esbuild y sus archivos distribuidos.
2. Probar en una compilación aislada el backend experimental WebGPU de SDL con Emscripten. La rama de desarrollo de [SDL](https://github.com/libsdl-org/SDL/blob/main/CMakeLists.txt) incluye SDL_WEBGPU y la [API de formatos](https://wiki.libsdl.org/SDL3/SDL_GPUShaderFormat) marca WGSL desde 3.6. Windows sigue con SDL 3.4.22 y DXBC. Antes de cambiar el SDK principal, demostrar un cuadro con geometría texturizada, profundidad y HUD, redimensionado y recuperación. Medir también memoria y cadencia.
3. Llevar a compilación previa las variantes DXBC y WGSL de los shaders. Verificar bindings, espacios de color y muestreo. Cotejar el mismo escenario con vegetación, agua y un actor animado. Adaptar bucle web, entrega de recursos, persistencia, audio y comunicación con el motor mediante Worker. El navegador no puede lanzar el proceso local node.exe. Conservar el protocolo de órdenes y estados.
4. Sustituir la ruta web solo al comprobar que funcionan menú, carga, tutorial, partida, guardado y recuperación. Comparar consumo y tiempos en los mismos equipos. Para retirar Three también de la cadena de construcción, migrar después conversores y referencias que aún lo importan. Medir esa retirada por separado del ahorro durante el juego.

La extensión [sdl3webgpu de Élie Michel](https://github.com/eliemichel/sdl3webgpu/blob/4fa9d70935e41c075f664b231ee10a64262a8ac7/sdl3webgpu.c#L137-L153) sirve de base para probar la superficie web por separado. Su ruta Emscripten usa el selector `canvas`. Se compiló la unidad C sin cambios con emcc 3.1.64, -O2 y cabeceras SDL 3.4.22. El objeto wasm de 613 bytes exporta SDL_GetWGPUSurface y requiere SDL_GetWindowProperties y wgpuInstanceCreateSurface en el enlace. Queda probar el enlace y la presentación en navegador. Si SDL_GPU gestiona el lienzo, usar solo su superficie. La alternativa directa se ensaya aparte para evitar dos propietarios del mismo lienzo.

El paquete de reglas de esta compilación Windows coincide byte a byte con una segunda construcción en memoria. Esbuild atribuye 745 232 de 9 306 016 bytes a los cuatro módulos de la distribución Three, incluidos 26 424 bytes de Meshopt. Hay 32 módulos con código emitido e importaciones directas de ese paquete. Estas cifras miden código incluido. El ahorro de memoria y tiempo necesita medición independiente.

## Preparación de instancias en SDL_GPU y WebGPU

La simulación publica el estado de la partida sin esperar a que lleguen las mallas. En presentación, `prepareItems` valida las transformaciones y calcula las luces de las entradas. `GroupedInstances` conserva el orden de los objetos de cada malla en filas de 32 bytes. La colocación se prepara aparte de la que se está mostrando. La comparación de geometría ignora la fase de los pulsos agrícolas. La de estructuras determina si cambia el mapa solar.

SDL_GPU intercambia los grupos preparados con los anteriores y conserva el prefijo fijo de cada malla que contiene vegetación. WebGPU mantiene una página por grupo de recursos del catálogo y conserva las etiquetas de las páginas que siguen iguales. Para subir los datos al búfer, `instancePage` reúne las filas ya ordenadas y calcula sus rangos, tanto para el bioma como para las construcciones y cultivos. El adaptador ya no interpreta una segunda representación de ocho números por objeto. La selección de la onda y su amplitud proceden de `CropPulses` en ambos casos.

La prueba web con instrumentación y la distribución jugable usan la misma lista de módulos y recursos en `webgpu/stage-play.cjs`. La prueba sustituye el documento de entrada y proporciona un guardado. Para comprobar una entrega también se ejecuta `play-test.cjs` con una distribución sin sondas. Los dos destinos leen los registros WVG2 y admiten WVG1 mediante el mismo lector C++.
