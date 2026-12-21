# Paridad al migrar Wild Guardians

Para cada componente, antes de cambiarlo, identifica la versión de referencia y guarda una secuencia reproducible con los mismos ajustes. Repite el recorrido en la versión nativa. Anota por separado lo comprobado, las diferencias intencionadas y lo pendiente. Si falta un comportamiento, mantenlo abierto aunque las pruebas de arranque pasen.

1. Inventaría los estados y transiciones, incluidos los efectos que se ven antes de abrir o después de cerrar un panel. Anota entradas, preferencias, recursos, tiempos y tratamiento de errores.
2. Compara los dos recorridos con el mismo tamaño, idioma, encuadre y ajustes. Conserva capturas en reposo y vídeos de entrada, salida, cancelación y movimiento continuo. Para la animación, contrasta varias marcas de tiempo con la cámara fija y con la cámara en movimiento.
3. Comprueba los controles afectados en horizontal y vertical. Incluye la entrada por teclado, puntero y toque, pérdida de foco, cambio de tamaño, retorno y movimiento reducido. Indica si las entradas son sintéticas y qué hardware se utilizó.
4. Añade una prueba que detecte la pérdida de cada comportamiento verificable y comprueba su sensibilidad con el fallo original o con una copia de control. Conserva separadas las comprobaciones automáticas y la evaluación visual.
5. Registra revisión, plataforma, recursos, resultados y límites. No declares paridad completa mientras queden diferencias sin resolver.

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

## Diferencias que siguen abiertas

- El paisaje cubre 25 sectores fijos. Los objetos usan su albedo original sin el conjunto completo de materiales cercanos. El agua, el cielo y las sombras requieren comparación visual. Faltan la animación de puertas y daños, las transiciones de cultivo del mundo y los restos de centros derribados. Se conservan las huellas parcialmente superpuestas de dos pares de edificios del poblado etíope en cinco biomas.
- La simulación se activa bajo demanda y admite copias con checkpoint de la autoridad nativa. Faltan la interfaz de magia, las defensas, el tutorial, el flujo completo de eventos y el control de una campaña larga. No se reanuda una caída con física activa.
- El render de personajes adapta las curvas de color y los contornos de WebGPU. Aproxima la reflexión del cielo y el relleno del pelaje oscuro. Los personajes tienen sombra de contacto, con proyección suave sobre el suelo y la vegetación para hasta 12 actores. Las sombras solares de las mallas estáticas se calculan por separado.
- Cultivos cambia de malla por etapas. Destrucción aproxima el derrumbe por grupos y Bastión cubre una parte de las herramientas del editor. Queda comparar las transiciones, la fragmentación y los portones con los laboratorios web. Los guardados nativos de laboratorio usan su propio formato.
- Queda contrastar la accesibilidad con lector de pantalla, el escalado de pantalla, el tacto físico y la fidelidad de sonido en el dispositivo final.
