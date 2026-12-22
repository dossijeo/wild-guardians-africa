# Paridad al migrar Wild Guardians

La referencia artística para la luz, el color y el ambiente es la versión SDL3 de la fase 8. Usa la Beta 3 WebGPU para identificar efectos, animaciones y detalles del juego que falta recuperar. Conserva las mejoras estéticas nativas aunque su resultado difiera del original. Una diferencia deliberada y revisada puede darse por válida. Evalúa el resultado en movimiento y el coste de memoria y tiempo antes de adoptar un cambio.

Para cada componente, antes de cambiarlo, identifica la versión de referencia y guarda una secuencia reproducible con los mismos ajustes. Repite el recorrido en la versión nativa. Anota por separado lo comprobado, las diferencias intencionadas y lo pendiente. Si falta un comportamiento, mantenlo abierto aunque las pruebas de arranque pasen.

1. Inventaría los estados y transiciones, incluidos los efectos que se ven antes de abrir o después de cerrar un panel. Anota entradas, preferencias, recursos, tiempos y tratamiento de errores.
2. Compara los dos recorridos con el mismo tamaño, idioma, encuadre y ajustes. Conserva capturas en reposo y vídeos de entrada, salida, cancelación y movimiento continuo. Para la animación, contrasta varias marcas de tiempo con la cámara fija y con la cámara en movimiento.
3. Comprueba los controles afectados en horizontal y vertical. Incluye la entrada por teclado, puntero y toque, pérdida de foco, cambio de tamaño, retorno y movimiento reducido. Indica si las entradas son sintéticas y qué hardware se utilizó.
4. Añade una prueba que detecte la pérdida de cada comportamiento verificable y comprueba su sensibilidad con el fallo original o con una copia de control. Conserva separadas las comprobaciones automáticas y la evaluación visual.
5. Registra revisión, plataforma, recursos, resultados y límites. No declares paridad completa mientras queden diferencias sin resolver.

## Carga de personajes bajo demanda

La autoridad publica los actores de la partida. El cliente envía órdenes y recibe publicaciones antes de solicitar una imagen a la GPU. La vista conserva la última publicación y la usa también si ha saltado cuadros. La disponibilidad de las mallas, las esperas de GPU y los reintentos permanecen en la presentación. El anfitrión todavía marca el ritmo de envío de órdenes y conserva la suspensión al minimizar la ventana.

El renderer solicita modelos presentes en el estado recibido, de uno en uno. Un hilo prepara los datos y espera el envío de GPU. Los personajes que comparten modelo usan una sola carga. Al terminar se dibujan con la pose actual. Una señal ámbar indica la posición de una bestia durante la espera. Si falla el recurso, la interfaz avisa y el renderer reintenta tras cinco segundos mientras persista la demanda. Los modelos sin uso se retiran tras quince segundos de margen, como máximo uno por cuadro. Al salir, el renderer cancela la tarea y espera su cierre antes de liberar el dispositivo.

Comprueba la independencia en una copia de prueba que omita los modelos WGA de trabajadores. Contrata, comprueba los avisos y verifica que el reloj avanza, que el guardado contiene a los trabajadores y que la partida mantiene su punto de reanudación. El control de render comprueba además la desaparición antes de publicar, la demanda simultánea, el cierre y el movimiento de cámara mientras el modelo está pendiente.

## Memoria y fluidez del mundo

Ejecuta `wild-world-render-test.exe` en Release con `WG_WORLD_PROFILE=1`. Repite en procesos nuevos con el mismo equipo y recursos. Las líneas `PROFILE` separan el primer cuadro de Sabana desde la carga del renderer, la primera aparición de cada modelo y el giro de cámara con cuatro actores ya cargados. Los primeros tiempos incluyen el envío, la espera de la GPU y la lectura de la imagen. Se excluyen el menú y la generación del terreno. El guardián ya ha inicializado el programa de sombreado de personajes al medir los nueve modelos restantes.

Las líneas `STREAM` separan el número de cuadros renderizados durante la espera, el tiempo máximo de actualización de los actores, el cuadro más largo incluida su lectura y el tiempo total hasta ver el modelo. El primer uso también compila los sombreadores de actores. Una carga prolongada puede hacer que se pierda el inicio de un gesto breve. El tiempo total hasta ver un actor incluye los cuadros intermedios que siguieron dibujándose.

El giro descarta 30 cuadros de calentamiento y mide 360 con hasta dos envíos en curso. Informa los percentiles en milisegundos y los recuentos por encima de 16,67 y 33,33 ms. Mide el ritmo de envío incluida la espera por capacidad de la cola, sin leer píxeles. La salida de 640 × 360 usa el supermuestreo normal del mundo. En Windows, `private_MiB` indica memoria privada actual y `peak_commit_MiB` y `peak_rss_MiB` son máximos acumulados del proceso. Hay que medir la memoria de vídeo y la presentación en pantalla por separado. Completa estas mediciones con una campaña real para detectar tirones durante las incursiones, la carga de recursos y el guardado.

Para revisar una optimización sin cambios de aspecto, activa también `WG_ACTOR_CAPTURE` y `WG_WORLD_PARITY_DIR` con carpetas vacías. Contrasta los fotogramas de personajes y paisajes con una compilación anterior del mismo equipo.

## Comprobaciones del santuario

Referencias de cámara y controles en `src/ui/wild-ui/`, especialmente `journey.js`, `totem.js`, `sanctuary.js`, `menu.js` y `controls.js`. Para la presentación anterior a Wild UI se puede consultar `git show 35d886392:public/menu/native.js`. La bruma, las aves y el agua se recrean sobre la ilustración del valle. No se presupone que los tiempos de sus movimientos sean idénticos en todas las referencias.

| Área | Qué comprobar | Control disponible |
| --- | --- | --- |
| Inicio | Logo, cinco puertas alineadas al tótem, ayuda, recorrido del foco y confirmación de salida | `wild-menu-test` y `wild-native-smoke-input` |
| Cámara | Acercamiento y regreso de 1,7 s por cada terraza, inversión con Esc, salto con una pulsación, submenús sin otro viaje, F2, cambio de tamaño y movimiento reducido | `wild-journey-test` para el reloj. Revisar también el vídeo de las cinco rutas y los fundidos |
| Valle | Batido y planeo de ambas bandadas, deriva de bruma, caída del agua y espuma. Buscar siluetas residuales, cortes y deformación del terreno | `wild-atmosphere-test` compara regiones con la cámara fija a 0, 3 y 0 segundos. El movimiento de píxeles por sí solo no garantiza fidelidad visual |
| Escena | Relieve, materiales, luz diurna, brillo de puertas, luciérnagas, sombras, oclusión, figuras del primer plano y paralaje | `wild-native-smoke` verifica el envío de cuadros y el cambio de tamaño. Contrastar las imágenes en movimiento |
| Paneles | Seis biomas y cinco culturas, nombres, descripciones, precios donde correspondan, selección, imágenes sin recortes, foco y espacio entre elementos | Navegación con `wild-menu-test` y revisión del ejecutable en escritorio, vertical y horizontal bajo |

## Perfiles y Biblioteca

| Área | Qué comprobar | Control disponible |
| --- | --- | --- |
| Campañas | Crear, reabrir, importar, detectar archivos dañados, evitar sobrescrituras y confirmar borrado en un perfil temporal | `wild-profile-test` y `wild-menu-test` |
| Preferencias | Cambiar idioma y ajustes, reiniciar y verificar tanto los valores como el efecto en el santuario | `wild-profile-test` cubre persistencia. Revisar luces, audio y pantalla completa en la ventana |
| Laboratorios | Recorrer las especies, los materiales y las casas, manipular y recuperar escenas, comprobar encuadre y salida | `wild-library-test` recorre los visores con GPU. Comprobar además trazado, impactos y guardados en el ejecutable |
| Cinemáticas | Acceso según progreso, escenas, fundidos, sonido, subtítulos, movimiento reducido, avance y salida en ambos idiomas | `wild-media-input-test` y `wild-library-test`. Este último usa una salida de audio simulada y verifica cambios en los datos de interfaz |
| Créditos | Licencias completas, páginas, flechas, rueda, volver al control anterior | Revisión visual en los tres tamaños, con teclado y ratón |

## Del jardín al poblado

Al acabar la subida del jardín, el primer encuadre del mundo mira al cielo. Se mantiene la posición del ojo y el rumbo. La mirada desciende hacia el objetivo del jugador con la curva de `src/app/worker-loading-reveal.js` durante 1,4 s, o 120 ms con movimiento reducido. La interfaz y las órdenes del mundo esperan al final del movimiento. Escape, Intro o Espacio lo terminan sin ejecutar una acción de juego. El reloj de la partida no recibe órdenes de pausa por la animación.

- Comprobar el primer cuadro del mundo, la bajada y el regreso al encuadre de juego. En Sabana diurna a 1280×720 se revisó el paso desde el jardín hasta la vista de exploración, seguido de una partida con tutorial y guardado. La prueba se hizo con el ejecutable de validación.
- `wild-world-reveal-test` comprueba tiempos, salto, ojo y destino. `wild-world-render-test --reveal` compara en D3D12 a 640×360 el principio, la mitad y el final con el cielo y la cámara de destino. Con WG_REVEAL_CAPTURE_DIR en un directorio vacío escribe seis PNG sin sustituir las 36 referencias del mundo. En Sabana tanto de día como de noche el inicio coincidió con la vista sin geometría a la precisión del control y el final fue idéntico píxel por píxel. La variante nocturna usa el mismo poblado con iluminación nocturna. Desde Continuar se revisó también un guardado nocturno real del Desierto a 1280×720. En la variante normal se vio el ascenso, el cielo estrellado y el descenso al poblado. Con movimiento reducido se captó el cambio breve del cielo a la vista final. En ambas se comprobó el giro y el retorno al encuadre inicial. El jardín conserva su último cuadro y lo mezcla con el primer cielo del mundo durante 180 ms, o 60 ms con movimiento reducido y sin elevar la cámara del jardín. Se reutiliza su textura existente. La secuencia de referencia web espera al cielo y no obliga a pasar por negro. Los dos cielos de SDL conservan su iluminación propia.

## Jardín y transición de los laboratorios

- Contrasta el jardín con `worker-loading-diorama.js`, `loading-plants.js`, `loading-orbit.js` y la franja de carga de Wild UI. Verifica cuatro plantas iniciales, separación, siembra cerca de otra planta, gesto arrastrado, última siembra, frenado, ambiente de día y noche, cancelación y movimiento reducido.
- `wild-garden-test` comprueba la proyección, las etapas del maíz y el centrado de los rótulos con el atlas real en los dos idiomas y tres tamaños. `wild-native-smoke-garden` introduce eventos de ratón y dedo en SDL, llega a seis plantas y cancela sobre un perfil temporal. `wild-profile-test` cubre el descarte de preparados, la colisión de ranura y el reintento asíncrono. Revisa también que al reabrir un guardado se conserve su contenido.
- Comprueba en pantalla las proporciones de la montaña y del marco en escritorio, apaisado bajo y vertical. Compara una partida recién creada y un guardado de noche. Las cuatro franjas del haz deben coincidir en la niebla, las plantas y la tierra, y atenuarse al elevarse la cámara. Usa `webgpu-loading-mist.js`, `webgpu-loading-diffuse.js` y `skyNight` como referencias. El cielo y la iluminación son una recreación nativa. El porcentaje representa la animación del jardín y la transición abre el mundo.
- En Biblioteca, compara cada fondo con el paisaje difuminado del estudio. En Destrucción, fija la cámara y captura la fachada intacta, el inicio de Derrumbar, el impacto y la ruina. El primer cuadro debe mantener la iluminación en las paredes intactas. Revisa por separado cómo se mueven los fragmentos.

## Exploración nativa

- Ejecuta `wild-terrain-test` para contrastar muestras de alturas, agua y vegetación con WebAssembly, recorrer las 30 parejas de bioma y cultura y probar publicación y descarte. `wild-world-render-test` exige imágenes distintas en los seis biomas y tras girar la cámara en D3D12. `wild-world-controls-test` cubre ratón, teclado, eventos táctiles, rótulos y atlas.
- Comprueba en pantalla las dos rutas de Juego nuevo. En Ver poblado, revisa el encuadre de las dos orillas del cañón. En Terreno al azar, comprueba que la semilla se conserva al volver desde Continuar. Cancela durante la carga y confirma que no aparece una nueva ranura.
- Usa una copia de un guardado con defensas y cultivos. Contrasta día, saldo, hora, edificios y encuadre. Abre Información, ciérrala, gira y vuelve al menú. Compara los bytes guardados antes y después.

## Juego en vivo

- `wild-live-test` conecta el proceso de simulación, construye, comprueba el rechazo sin cargo de una siembra superpuesta, contrata, observa movimiento y vuelve a abrir la copia sin alterar la ranura de origen.
- `wild-world-render-test` compara los píxeles de los cuatro perfiles de trabajador y cinco especies con la cámara fija al cambiar solo el tiempo del clip. Mide visibilidad y movimiento. La orientación de manos, pies, herramientas, el color y las transiciones necesitan comparación visual.
- Para comparar la sabana usa Mapungubwe y la misma semilla de la plantilla. Contrasta los techos y los caminos, los contornos de las placas, la posición de las herramientas y el contacto con el suelo. Repite al cambiar de día y con una partida importada.

## Defensa del poblado

- `wild-live-test` comprueba dos cultivos con magias distintas, rechazo del solape, coste y rechazo del muro duplicado y recuperación de las defensas al reabrir el guardado.
- `wild-defense-test` usa el ejecutable de simulación empaquetado y el guardado de Sabana del día 5 en `tests/fixtures`. Comprueba la primera publicación del escudo, el ataque al rinoceronte, las matrices durante la caída, el rechazo al guardar durante la física y el regreso al centro tras la expiración.
- `wild-world-render-test` exige que el escudo cambie píxeles y que desaparezca sin dejar restos al expirar. Contrasta también las cuatro poses animadas del guardián. El contraste visual con WebGPU requiere la misma cámara, la misma luz y el mismo instante.
- Para revisar el HUD, prueba en 1280 × 720, 740 × 360 y 390 × 844. Comprueba el precio de los cinco materiales, las magias bloqueadas, la recarga, el botón de incursión y el indicador de Despertar. Confirma que el segundo punto de una muralla exige una nueva pulsación y que cancelar una bendición conserva la carga.

## Ventanas durante la partida

Los avisos se muestran en blanco, con texto oscuro. El de incursión permite enfocar la amenaza. La barra inferior agrupa reproducción, pausa y velocidad y se mantiene centrada aunque cambien las acciones disponibles. Verificar los dos botones en cada orientación, con el reloj en marcha y detenido, y comprobar que el botón de pausa cambia al símbolo de reproducción.

El pergamino y las ocho piezas del marco proceden de `src/ui/native-hud.js`. Las proporciones siguen `drawLoadingFrame` y la cabecera usa la fuente Ga Maamli. Se ha cambiado deliberadamente el interior de las tarjetas. La ilustración queda sobre un fondo de rayos y la base de madera separa el nombre del precio o del estado. El verde indica foco o selección. En contratación, el contador también indica cuántas personas se han elegido. Las ventanas muy pequeñas usan filas compactas.

Al revisar Cultivar, comprobar que el orden por precio conserva la identidad de cada semilla y que al reabrir el panel Tab empieza en Mijo. En contratación, verificar el coste, la visibilidad de los controles y la conservación del equipo tras un rechazo. En Magias, comparar el bloqueo inicial con los segundos de recarga del escudo tras usarlo. El control de geometría cubre 1280 × 720, 740 × 360, 390 × 844, 360 × 640 y 320 × 320. Revisar también las imágenes en el ejecutable.

## Cielo, agua y lava del mundo

Las referencias de Beta 3 son `webgpu-native-sky.js`, `webgpu-water-material.js`, `webgpu-water-bed.js` y `webgpu-lava-material.js` en `src/rendering`. El conversor comprueba los dos HDR del catálogo. Prepara una textura por panorama y los mapas de entorno y pendiente con los generadores web. El shader calcula el campo de estrellas y mezcla los panoramas con la transición del reloj de la partida. El lecho se muestrea cada medio metro sobre una cuadrícula común a los sectores residentes.

Para repetir la comparación, define `WG_WORLD_PARITY_DIR` con la ruta de un directorio vacío y ejecuta `wild-world-render-test`. Conserva las imágenes a 640 × 360. Compara los seis poblados de día, de noche y después del giro. En las vistas de agua y lava revisa el cambio entre 0 y 3 segundos con encuadre fijo. Comprueba en particular que el río del Gran Cañón no cambia bruscamente de profundidad al cruzar el límite de un sector. La muestra de Desierto puede carecer de agua.

El control de cielo sitúa la geometría fuera del plano lejano. Compara una cámara de 40° verticales y elevación de 0,12 radianes en tres vistas. Usa un giro de 0,5 radianes de día y de noche, y de 0,85 de día. El control exige cambios al rotar y estabilidad al trasladar la cámara. En la web, usa `createWebGpuNativeSky` y la salida lineal del mundo. El filtrado de los panoramas ya procesados y el suavizado de píxeles de la versión nativa pueden afectar a las luces pequeñas.

## Diferencias que siguen abiertas

- El paisaje cubre 25 sectores fijos. Los objetos usan su albedo original sin el conjunto completo de materiales cercanos. Quedan los reflejos en espacio de pantalla, el sedimento regional y la revisión de las sombras en movimiento. Faltan la animación de puertas y daños, las transiciones de cultivo del mundo y los restos de centros derribados. Se conservan las huellas parcialmente superpuestas de dos pares de edificios del poblado etíope en cinco biomas.
- Las murallas usan segmentos rectos definidos por dos puntos. La previsión del trazo no calcula obstáculos ni precio final. El apuntado por proyección no distingue todas las oclusiones. Tras lanzar el escudo, el ataque requiere que avance el reloj para confirmar la nueva ruta.
- El guardián usa los gestos esqueléticos del GLB, con vórtice en el retrato, la guía y los hechizos. Faltan la mezcla facial y el ritual de bendición. Sin origen confirmado, el lanzamiento se presenta junto al objetivo. Los pulsos, partículas, sonidos y sombras siguen siendo aproximaciones. El cliente carga las voces de efecto bajo demanda y mezcla hasta cuatro a la vez.
- Quedan partes del tutorial, el flujo completo de eventos y el control de una campaña larga. No se reanuda una caída con física activa.
- El render de personajes adapta las curvas de color y los contornos de WebGPU. Aproxima la reflexión del cielo y el relleno del pelaje oscuro. Los personajes tienen sombra de contacto, con proyección suave sobre el suelo y la vegetación para hasta 12 actores. Las sombras solares de las mallas estáticas se calculan por separado.
- Cultivos cambia de malla por etapas. Destrucción aproxima el derrumbe por grupos y Bastión cubre una parte de las herramientas del editor. Queda comparar las transiciones, la fragmentación y los portones con los laboratorios web. Los guardados nativos de laboratorio usan su propio formato.
- Queda contrastar la accesibilidad con lector de pantalla, el escalado de pantalla, el tacto físico y la fidelidad de sonido en el dispositivo final.
