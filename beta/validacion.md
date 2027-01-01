# Beta 0.2.0 · Registro de validación

[Índice de entrega](README.md) · [Cómo repetir las compilaciones](compilacion.md)

Las mediciones de desarrollo sirven para localizar incidencias y comparar cambios. Se indican por separado las revisiones de Git y los números de las pruebas de laboratorio. Una instalación de laboratorio con recursos locales no reproduce la descarga real de Google Play.

## Candidata v0.2.0-beta.8

[Paquetes de Actions](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53206674722) desde [`a7fcb8081`](https://github.com/dossijeo/wild-guardians-africa/commit/a7fcb80810838bf91bea0840707a87bb35300f0e).

- Se descargó el ZIP WebGPU de Actions y se comprobaron los 760 archivos y su CRC. En Edge con pantalla táctil emulada de 844 × 390 y densidad 2 se vieron las indicaciones hacia [Construir](recorrido/guia-construir.png) y [Cultivar](recorrido/guia-cultivar.png). En el día 1 el saldo pasó de 1500 a 700 y luego a 695 sin avance del reloj antes de contratar.
- En el mismo ZIP, [la prueba de muros](seguimiento-juego.md) repitió los 960 intentos en seis biomas y las 32 variantes de fachada. Los 493 avisos anticipados coincidieron con rechazos sin cobro. Se construyeron 495 trazados. En otros cuatro casos se rechazó el recinto al soltar por falta de una ruta confirmada.
- El ZIP portátil de Windows pasó en Direct3D 12 las pruebas de inicio, entrada, jardín, salto de la introducción y reanudación antes y después de cosechar. Actions comprobó el icono del instalador, la actualización y la desinstalación. El instalador sigue sin firma Authenticode.
- Se validó el AAB de Android con bundletool. El manifiesto declara `com.wildguardians.africa`, versión 0.2.0 y código 10. Se comprobaron la firma de las 238 entradas, la huella de la clave de subida, los 37 grupos de recursos y las dos arquitecturas.
- Las huellas SHA-256 de los cuatro archivos descargados coinciden con las de Actions.
- El ajuste de la precarga web durante el vídeo y el aumento de capacidad del jardín forman parte de esta versión. La precarga de la muralla al elegir material sigue pendiente.

Queda por comprobar la descarga desde las tiendas y el comportamiento en móvil físico tras actualizar itch.io.

## Candidata v0.2.0-beta.7

[Windows, WebGPU y Android](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53181893202) desde [`f33aab46f`](https://github.com/dossijeo/wild-guardians-africa/commit/f33aab46f8901ee67eac3fe367a2f9bd10175cf5). Android usa el código de versión 9.

- **WebGPU.** Se verificó el ZIP descargado y se probó en Edge la entrada a campaña, el tutorial, el guardado y la reanudación. Los ocho recorridos de carga cubren el primer acceso y la repetición con caché, con precarga y con ahorro de datos. [Resultados y método](carga.md).
- **Android.** Se verificaron la firma de subida, el identificador de aplicación, el código de versión, las dos arquitecturas y los 37 paquetes con el AAB descargado. Las pruebas locales con un gestor simulado cubrieron red medida, desconexión, cancelación, paquetes instalados, errores y el paso del menú a la solicitud normal. Quedan pendientes la entrega desde Play y la medición física en el teléfono.
- **Windows.** Se probó el ZIP portátil con Direct3D 12 en un perfil temporal, incluidos controles, jardín, salto del vídeo y reanudación antes y después de recoger una cosecha. El instalador sigue sin firma de editor.
- **Integridad.** Los SHA-256 de las cuatro descargas coinciden con los publicados por Actions. La publicación en tiendas queda pendiente.

## Historial de v0.2.0-beta.6

[Windows, WebGPU y Android](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53170651131) desde [`1cd5d7679`](https://github.com/dossijeo/wild-guardians-africa/commit/1cd5d767905fd7648cb49e2b8b5dc7a9e25ccc6b). Android usa el código de versión 8.

- **Murallas.** Se reprodujo el rechazo de un recinto apoyado en un centro musgum. Al mover las uniones entre tramos rectos se obtuvo una puerta, sin cambiar las esquinas ni las 16 piezas. La prueba nativa verifica el coste de 160 monedas y vuelve a abrir la ranura para comprobar las estructuras. En el contraste web con diez cultivos y dos granjeros pasaron dos trazados antes rechazados. El caso se reconstruyó a partir de la imagen. Se desconocen los puntos originales.
- **Controles y persistencia.** Pasaron siete pruebas de Windows que cubren menú, perfil, jardín, controles, sesión, resultados y reloj. También pasaron 129 pruebas de JavaScript. En Edge se verificaron los ajustes desde la partida, el guardado tras continuar con el mismo identificador y la protección frente a una versión anterior abierta en otra pestaña.
- **Primera colocación.** En Edge con pantalla táctil emulada de 844 × 390 y escala 2, el navegador recibió el modelo musgum mientras cargaba. Al pulsar **Lugar recomendado** el centro apareció en el lugar indicado sin descargar otra página de construcción. El saldo pasó de 1.500 a 700. Las capturas de la guía corresponden a esta prueba.
- **Distribución.** Se comprobaron los SHA-256 de los cuatro paquetes de Actions. En Windows se probó el ZIP portátil con un perfil temporal. El instalador carece de firma de editor. Se validó el AAB con bundletool y se verificó la firma de subida. La prueba en el navegador usa el ZIP descargado. Quedan pendientes el teléfono físico, la distribución desde Play y el alojamiento en itch.io para esta revisión.

[Mediciones de carga y límites de la prueba](carga.md)

## Candidata v0.2.0-beta.5

[Windows y Android](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53157371544) desde [`dfbd6216d`](https://github.com/dossijeo/wild-guardians-africa/commit/dfbd6216da57dfea902107c492cd37379ea5fbd2). Android usa el código de versión 7. [WebGPU](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53158825079) se regeneró desde [`cfdc3b877`](https://github.com/dossijeo/wild-guardians-africa/commit/cfdc3b877a5ea25e36f501d30b30a036439ab87b) para incluir el arranque ilustrado.

### Pruebas locales

- En Edge con pantalla táctil emulada de 844 × 390 y densidad 2, el selector de partida nueva mostró la espera durante una descarga ralentizada tras salir de Continuar. Con el arranque del motor retrasado cinco segundos se vio la portada en horizontal y vertical. En el ZIP descargado se verificó que la primera petición de voz del tutorial ocurre después de retirar el vídeo y solicitar la primera lección. Se comprobó la colocación de maíz en ambos lados del jardín, la transición de la bruma y la cancelación. Para la captura nocturna se fijó la hora del jardín en una prueba local.
- Antes de entrar al campo se completaron las descargas del guardián, su cara, las pistas de voz, los cuatro perfiles de granjero y las dos páginas de cultivos. Se comprobó el desplazamiento de la cámara durante la primera lectura y el retorno al centro de trabajo por botón y teclado.
- El trazo rojo pudo corregirse al retroceder. Una compra irregular válida dejó 17 tramos, incluida una puerta, y el saldo pasó de 624 a 454. La prueba C++ de campaña compró un tramo empotrado en un centro y comprobó que la punta deja de ser válida si pasa a ser un vértice interior.
- Pasaron 129 pruebas de JavaScript y seis pruebas nativas de jardín, controles, escena y sesión. La emulación táctil de escritorio no mide la velocidad de carga en un teléfono físico.

### Paquetes de GitHub

Se cotejaron las huellas SHA-256 de los cuatro paquetes con GitHub Actions. Se verificaron la apertura y la reanudación del ZIP web en Edge, el portátil de Windows con D3D12 y la firma de subida y estructura del AAB de Android. El instalador de Windows carece de firma Authenticode. Queda pendiente el contraste de esta revisión en un móvil físico.

## Historial de v0.2.0-beta.4

[GitHub Actions](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53145376218) generó los cuatro paquetes de juego desde [`065dec593`](https://github.com/dossijeo/wild-guardians-africa/commit/065dec593a4a2a6294fd56471896f56ca4cd8532). Se verificaron los cuatro archivos descargados contra las huellas SHA-256 de Actions.

**Construcción de murallas.** En Edge con pantalla táctil emulada de 844 × 390 y densidad 2 se trazó una línea sobre un obstáculo. Al retroceder sin soltar se recuperó la línea verde. En el montaje local se compraron solo los diez tramos de zarzas conservados y el saldo pasó de 624 a 524. Las tres capturas muestran el mismo gesto.

| Bloqueo | Retroceso | Compra |
|---|---|---|
| ![Trazo rojo junto a la roca](murallas/bloqueo.png) | ![Línea verde corregida](murallas/retroceso.png) | ![Muro construido con diez tramos](murallas/compra.png) |

**Respuesta durante el gesto.** El motor reutiliza las comprobaciones del recorrido que se conserva. La consulta se ejecuta fuera del hilo de dibujo. En esta sesión local, 168 consultas tuvieron una mediana de 0,4 ms, un percentil 95 de 0,6 ms y un máximo de 36,2 ms. En la maniobra continua de referencia, los 139 intervalos entre envíos a la GPU tuvieron un percentil 95 de 17,7 ms y un máximo de 18 ms. El tiempo de presentación en un teléfono físico puede variar.

**Compra completa.** En el ZIP de WebGPU se comprobó el rechazo de un recinto sin paso, de un trazo con un obstáculo y de un muro de piedra de coste 1360 con 594 disponibles. El saldo se mantuvo en 624 con 30 reservados. Un recinto irregular válido generó 17 tramos con una puerta y el saldo pasó a 454. En Edge también se probaron la apertura y la reanudación.

| Sin paso | Obstáculo | Falta de oro |
|---|---|---|
| ![No cabe una puerta](murallas/paso.png) | ![Obstáculo del terreno](murallas/terreno.png) | ![Coste y oro disponible](murallas/saldo.png) |

**Pruebas automáticas.** Pasaron 128 pruebas locales de web y cuatro ejecutables de prueba de C++ que cubren la campaña, los gestos y la entrega del motivo del rechazo.

**Distribución.** Se comprobó el portátil de Windows con D3D12. El instalador carece de firma Authenticode. El AAB de Android tiene código de versión 6 y se verificó con bundletool y el certificado de subida. Esta revisión no se probó en un teléfono físico.

## Historial de v0.2.0-beta.3

[GitHub Actions](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53136649215) generó los cuatro paquetes de juego desde [`671e8d545`](https://github.com/dossijeo/wild-guardians-africa/commit/671e8d5456719087fb4fa63c6cd213a1b688173b). Se descargaron y se verificó la huella SHA-256 de cada archivo.

**Regla de contratación.** El reloj espera la contratación del día, se haya omitido el tutorial o no. La pausa manual no permite avanzar sin pagar la jornada. Los avisos del guardián no detienen el reloj. El control de sesión comprueba que la misma plantilla vacía espera de día y permite el ataque por la noche. La prueba de la siembra inicial cubre dos reaperturas, un guardado antiguo y el primer avance tras contratar.

**WebGPU.** Se comprobaron 759 archivos y 498.946.738 bytes descomprimidos. En Edge se abrieron y cerraron dos sesiones del ZIP, incluida una reapertura. El control comprueba que el tiempo ya avanza con cuatro granjeros mientras continúa el mensaje sobre el trabajo. Las 127 pruebas locales incluyen la entrega de gestos, el reloj y la presentación del tutorial.

**Entrada táctil.** En Edge con emulación de 844 × 390 y densidad 2, el lienzo nativo medía 1688 × 780. Cinco pulsaciones en el centro del jardín llevaron el total de maíces de cuatro a nueve. La ventana se abrió al terminar la explicación de contratación. Tras contratar a una persona se observó su llegada durante el mensaje siguiente. El diálogo y el guardián ahora usan el tamaño visible de la página. Los subtítulos de cinemáticas ya se calculaban con ese tamaño.

**Siembra.** La página de mallas de cultivo se prepara durante la carga. En el montaje local, las dos órdenes desde la pantalla táctil emulada recibieron confirmación a los 37,4 y 16,1 ms desde que se levantó el dedo. Esos dos tiempos miden la respuesta de la simulación. El dibujo del primer fotograma y el rendimiento en teléfonos físicos requieren una medición aparte.

**Muros de trazo libre.** El juego simplifica las curvas en segmentos y admite hasta 64 puntos intermedios. Con cuatro o más puntos en total, al soltar a menos de 75 cm del inicio se cierra el trazo. La previsualización verde sigue al dedo. La simulación evalúa la orden al soltar. Puede omitir tramos que pisan cultivos o suelo no edificable, así que hay que comprobar que el recinto quede cerrado. Si hace falta una puerta y ninguna permite el paso, rechaza la orden sin cobrar. En la web el aviso «rejected» puede ser fugaz y no indica la causa.

En una prueba local de Edge con entrada táctil simulada, el arrastre dio una mediana de 16,7 ms entre envíos a la GPU, un percentil 95 de 17,6 ms y un máximo de 20,2 ms en 139 intervalos. Estas cifras miden la cadencia de envío en el PC. Falta medir la presentación en un móvil físico. Un gesto cerrado construyó nueve tramos, incluida una puerta, por 90 monedas. Al repetir en el motor un trazo cercano rechazado, las ocho posiciones de puerta fallaron la comprobación de acceso.

**Recinto irregular en el ZIP de GitHub.** En Edge, un solo gesto con siete puntos intermedios mantuvo el entrante del contorno y construyó los 17 tramos previstos, uno con puerta automática. La confirmación llegó 18,9 ms después del envío. En un segundo ejemplo se cobraron 21 tramos y quedó un hueco sin advertencia previa. La línea tampoco anticipa el precio.

| Trazo antes de soltar | Resultado tras la validación |
|---|---|
| ![Trazo con un ángulo entrante](recorrido/trazo.png) | ![Recinto con puerta, saldo de 624 a 454](recorrido/recinto.png) |
| ![Contorno irregular junto a una roca](recorrido/trazo-parcial.png) | ![Tramo ausente en la parte superior, saldo de 624 a 414](recorrido/recinto-parcial.png) |

**Windows.** Las pruebas de controles cubren el trazo con un dedo y la estabilidad de la cámara. El ZIP descargado pasó los seis recorridos en Direct3D 12 con perfil temporal. El instalador sigue sin firma Authenticode.

**Android.** Se verificó la firma de subida y se validó el AAB de código 5 con bundletool. Falta probar esta entrega en un teléfono físico y desde el canal de Google Play. También queda pendiente probar el juego en el marco de itch.io.

## Historial de v0.2.0-beta.2

[GitHub Actions](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53126851443) generó Windows, WebGPU y Android desde [`f2d25223e`](https://github.com/dossijeo/wild-guardians-africa/commit/f2d25223e8736af52b0915c8e526bfa92aea7d36). Se descargaron las cuatro entregas y se compararon sus huellas SHA-256 con los valores que publicó Actions.

**Componentes comunes.** El menú toma de `WildMenu` los destinos, el estado, los textos y los botones. El controlador del jardín comparte la interacción, el crecimiento y la transición a la partida. Se conservan los tiempos de carga de escritorio y el fondo de Android. Los laboratorios comparten el catálogo, las reglas de crecimiento y los umbrales de derrumbe. Las órdenes gráficas, los gestos específicos de cada visor, los archivos y la presentación de vídeo siguen dependiendo de la plataforma.

**Windows.** En una prueba local de Direct3D 12 con perfil temporal, la primera ejecución abrió a pantalla completa en un escritorio de 3840 × 2160. La ventana de 960 × 540 se conservó tras alternar y reiniciar el proceso. Se dibujó la misma escena a los cuatro niveles de resolución 3D. Al volver a Nativa se recuperó exactamente la imagen de referencia. Pasaron las pruebas del menú, el jardín, los controles y los tres laboratorios en español e inglés. El ZIP descargado superó seis recorridos en Direct3D 12 con un perfil temporal, incluido el salto de la introducción y dos reaperturas de cosecha. El instalador conserva el icono de la aplicación. Sigue sin firma Authenticode.

**WebGPU.** El ZIP contiene 759 archivos y 498.936.901 bytes descomprimidos. En Edge se abrieron y cerraron dos sesiones del paquete extraído con vídeo, audio y reanudación. En Edge con emulación táctil de 844 × 390 y densidad 2 el mundo y el jardín usaron 1688 × 780 en Nativa. El mundo en WSR usó 1350 × 624 y los filtros bilineales usaron 1266 × 585 y 844 × 390. La interfaz conservó los 1688 × 780. Los cuatro modos conservaron su selección al recargar la página. Se pudo sembrar un quinto maíz y cancelar. Se verificaron los tres laboratorios, las galerías, la selección de girasol y dos siembras que dejaron 664 monedas tras comprar el centro con 1.500 iniciales. La contratación no repite el texto de la tarjeta del guía. Quedan pendientes el navegador móvil físico y el marco de itch.io.

**Android.** Se comprobó la firma de subida del AAB de código 4 y se validó su estructura con bundletool. Las cifras del Pixel que siguen corresponden a versiones anteriores. Falta probar esta entrega en un teléfono y desde el canal de Google Play.

## Historial de v0.2.0-beta.1

La [ejecución manual de GitHub Actions](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53084380014) usó la revisión [`870252ea7`](https://github.com/dossijeo/wild-guardians-africa/commit/870252ea7c35c28d10a0e43bafbcb1ad15bc2096) en los tres destinos. La entrega de fichas ampliada procede de una ejecución independiente de documentación.

### Windows x64

Pasaron las 13 pruebas de CTest de la compilación limpia. La comprobación de instalación utilizó un perfil aislado con la carga completa. Se probaron instalación, reparación, actualización, accesos directos y retirada, conservando una partida de prueba y un archivo ajeno.

Tras descargar los archivos se comprobaron las dos huellas, los 74 archivos del ZIP, el modo gráfico del ejecutable y los diez tamaños del icono en el instalador y en el juego. El ZIP extraído superó los seis controles locales en Direct3D 12. Se probó el arranque, la entrada de controles, el jardín, el salto de la introducción y la reapertura antes y después de cosechar. Windows identifica el instalador como `NotSigned`.

### WebGPU

El ZIP tiene 557 archivos, 485.934.140 bytes comprimidos y 492.120.188 bytes extraídos. El fichero mayor ocupa 35.566.585 bytes y la ruta más larga tiene 47 caracteres. Se verificaron la huella, la integridad de todas las entradas y la presencia de las escenas, los modelos y los dos módulos WebAssembly.

Se abrió el ZIP descargado en Edge 159.0.4402.78 mediante un servidor local. Pasaron dos sesiones, incluidas partida, siembra, riego, sonido y reanudación. También se probaron los ajustes y F2 dentro de un marco de otro origen. Se comprobaron 219 entradas Opus, 550 ventanas de música, 50 escenas, 105 capas y 50 máscaras. El icono integrado de 48 × 48 evitó peticiones de favicon a la raíz del servidor. Queda probar el juego en la ficha real de itch.io.

### Android

GitHub Actions firmó el AAB desde `main` en el entorno `android-upload`. El paquete descargado pasó la verificación independiente de las 238 entradas firmadas con el certificado de subida y la validación de bundletool. El manifiesto declara `com.wildguardians.africa`, versión `0.2.0`, código `3`. Se verificaron los 37 paquetes de recursos y las bibliotecas de ARM64 y x86-64. Los segmentos de carga de las cuatro bibliotecas ELF tienen alineación de 16 KiB.

La comparación con los recursos de la prueba 124 del Pixel dio 60 archivos idénticos de 63, incluido el guardián. En los tres bancos que variaron, ambiente, defensa y carga, se comprobaron los nombres, canales y recuentos de muestras de las 41 entradas Opus. No se comparó la calidad perceptiva de esas codificaciones.

La prueba en el Pixel usó una instalación de laboratorio. La instalación desde el canal de Google Play, las descargas reales de los paquetes y la actualización desde ese mismo canal se comprobarán al abrir la prueba cerrada.

## Base común

La [integración inicial](https://github.com/dossijeo/wild-guardians-africa/commit/6dd5cc001a43a38ed04c01a0584a53dbdfa7974c) reúne la rama nativa y la del guardián. Los tres destinos comparten las reglas de campaña en C++. Windows y Android usan SDL. La edición de navegador usa WebAssembly y WebGPU. Los flujos de la beta generan los recursos desde las fuentes, sin importar la distribución de pruebas del móvil.

Conservamos en [una rama de referencia](https://github.com/dossijeo/wild-guardians-africa/commit/fb4c053d479ba3b81baf3aab3fbfbd2e8cb20836) las pruebas del motor web anterior, las comprobaciones de paridad y las herramientas de diagnóstico de precarga. Esas variantes no entran en la beta.

## Windows y navegador

- **793710666.** Descarga de [Windows y WebGPU desde Actions](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53074057645). Seis recorridos D3D12 con perfil aislado. En Edge 159 se probaron el inicio, el tutorial, el centro, la siembra, el riego, la contratación de cuatro granjeros y la reanudación. El ZIP contenía 557 archivos, con 492.104.855 bytes extraídos.
- **Navegador integrado.** En servidores locales con orígenes diferentes se pudo abrir y guardar la configuración. Se comprobaron las 105 capas y 50 máscaras de los 50 cuadros de cinemática. Se eliminó el enfoque automático del selector de frecuencia que provocaba un aviso al cargar dentro de un marco. El servidor de itch.io sigue pendiente de prueba por el editor.
- **1044aca4c.** [El instalador de GitHub](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53077945882) se comprobó con la carga completa del ZIP en una carpeta y una clave de registro temporales. La prueba cubre los iconos, accesos directos, reinstalación, reparación y desinstalación. Comprueba que se conserven archivos ajenos y una partida simulada. El ejecutable de escritorio se abre sin ventana de consola. No se ha firmado con Authenticode.
- **Incorporación de las bestias.** Comparación de tres variantes en cinco especies y dos vistas de D3D12. La variante elegida enlaza la caída con la postura recogida. Sigue habiendo algo de arrastre al volver a la posición reservada. Una corrección posterior desplaza también la sombra de contacto con la cadera y toma la altura del terreno bajo ella.

La descarga de Windows de `1044aca4c` superó los seis recorridos de arranque, controles y reanudación en Direct3D 12. Para WebGPU se verificaron los 557 archivos del ZIP descargado, de 492.108.049 bytes al extraerlo. La repetición de la misma incursión en Edge conservó los 525 estados y tiempos observados de la hiena. A los 2,50 segundos del impacto su sombra de contacto estaba a 2,056 m de la posición reservada y regresó al origen al reanudar el ataque.

## Pixel 10a

### Resolución y rendimiento

Prueba 119, con los recursos de la serie de medición de Wild Super Resolution. Interfaz de 2424 × 1080 y escena de 1939 × 864 al activar la reconstrucción. Cada fila compara una pareja de recorridos con el mismo escenario. El percentil 95 mide el intervalo de presentación en pantalla.

| Recorrido | FPS nativo | FPS con WSR | Cambio | p95 nativo / WSR | Nivel térmico |
|---|---:|---:|---:|---:|---:|
| Sabana con 192 cultivos y 16 trabajadores a ×5 | 50,95 | 55,20 | +8,34 % | 25,03 / 25,01 ms | 0 |
| Incursión con magia a ×1 | 64,48 | 72,88 | +13,02 % | 24,97 / 16,75 ms | 1 |

La cifra del 20 % que acompaña a la opción procede del Zenfone 9. El resultado depende del dispositivo, la temperatura y la escena. El aumento de FPS medios en la granja apenas cambia el p95. El giro combinado con inclinación aún puede producir un intervalo visible cercano a 50 ms.

### Incursiones, guardado y reloj

| Reproducción en Pixel | Tiempo hasta la primera respuesta | Qué se comprobó |
|---|---:|---|
| Noche 97, prueba 120 | 383,05 ms | Punto de partida anterior a las correcciones |
| Noche 97, prueba 122 | 166,41 y 123,15 ms | Preparación anticipada y reutilización de comprobaciones del terreno |
| Noche 97, prueba 123 | 164,92 ms | La espera nueva suma 163,44 ms al reloj y conserva los 7,20 ms previos |
| Noche 52, prueba 123 | 70,48 ms | Una respuesta sin avance conserva los 32,82 ms solicitados |

Las temperaturas iniciales y la cadencia variaron entre pasadas. Adelantar parte de la preparación puede prolongar la apertura de una partida guardada a menos de 150 ms de la alarma. La respuesta del motor y el intervalo entre imágenes son medidas distintas.

En la prueba 123 se verificaron los 63 recursos distribuidos, con un total de 682.768.112 bytes. Pasaron el tutorial de cultivo, recogida, guardado, reanudación y escudo en la noche 97. La prueba 122 había confirmado un único abono de la recompensa de Grano y la persistencia del ajuste de resolución al reiniciar.

### Rostro y voz del guardián

En la prueba 124 del Pixel 10a se verificó la carga de las 63 entradas de contenido. Se usó la revisión `1044aca4c` con la corrección del rostro incluida en `af500c110`. Android genera las pistas faciales con la referencia al modelo de texturas ASTC que se entrega al teléfono. Se activó también la lectura de esas pistas en el motor Android.

Durante la explicación para construir el centro vimos abrirse y cerrarse la boca en español y en inglés. La comprobación visual acredita que se reproduce la animación facial durante la voz. No se midió la sincronía de cada fonema.

En una lectura restaurada directamente en el paso de siembra, las cuatro imágenes tomadas no mostraron el mismo cambio de boca. El control de ambos idiomas se hizo al pasar de la introducción a la tarjeta del centro. Se preservaron las 120 partidas anteriores. Al abrir la introducción tras actualizar, transcurrieron 5,56 segundos desde la reanudación hasta la primera imagen de la campaña y 2,45 segundos desde el jardín visible.

### Segunda comprobación de resolución

En la prueba 124 se repitieron ocho barridos por variante en la granja a ×5. Con nivel térmico 0, WSR dio 61,16 FPS y un p95 de 16,77 ms frente a 56,58 FPS y 25,00 ms a resolución nativa. Con la cámara quieta fueron 57,04 y 52,40 FPS respectivamente. El segundo recorrido empezó con la batería a 34,9 °C frente a 29,6 °C en el primero. La mejora observada del 8,08 % al girar y del 8,86 % en vista fija corresponde a esa pareja de pruebas. Los gestos combinados de la prueba anterior recorrieron una trayectoria distinta.

### Comprobación del paquete de GitHub

Se descargó el [AAB de control de la revisión af500c110](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53079183569) y se comprobó su contenido frente a los recursos de la prueba 124 del Pixel. Coincidieron byte a byte 54 de 63 archivos, incluido el banco del guardián, con SHA-256 `98f739a034ad7e40afffba974cd4817fae046be6a2ad2891104f73bfa9437cef`. Los ocho bancos de audio que variaron conservaron los canales y el recuento de muestras de sus 637 entradas Opus. En el índice de música se comprobaron las 550 ventanas de reproducción contra las huellas y los tamaños de sus respectivos bancos. La prueba cubre la duración y la estructura del audio. La comparación perceptiva queda fuera de esta medición.

## Reanudación y carga en WebGPU

Se abrió la partida en Edge 159 con perfiles nuevos y WebGPU en una GPU NVIDIA Turing a 1280 × 720. La referencia fue el [ZIP de la revisión 1044aca4c](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53077945882). En los contrastes se sustituyeron únicamente los archivos de los cambios en prueba. Las mediciones corresponden al equipo de prueba en un servidor local.

Al pasar de ×5 automático a ×1 durante una incursión, cada milisegundo de espera de la respuesta se seguía contabilizando cinco veces. El reloj conserva el saldo anterior y suma a ×1 solo la parte automática de la espera si la respuesta confirma la incursión. En una prueba con 205 ms de saldo y 130 ms de espera sin consumir tiempo, el resultado pasó de 855 a 335 ms. Se ensayaron 32 combinaciones de consumo, velocidad, cambio de ritmo, visibilidad e incursión.

En la noche 97 el exceso de avance sobre el tiempo de pared bajó de 1.810 a 370 ms con el cambio de reloj. En la 52 pasó de 1.453 a 255 ms. Aún quedaba parte del tiempo de carga inicial en la cuenta. Esta medida compara el tiempo del juego con el transcurrido entre solicitudes. No mide la duración de un fotograma.

### Primera imagen y modelos

En la revisión `b045746f1`, al reanudar se preparan los personajes visibles, los granjeros que van a llegar y las especies de una incursión prevista en el siguiente avance de hasta 150 ms. El juego espera a que la GPU termine la primera imagen antes de contar el tiempo de campaña. La voz se prepara después de cargar el modelo del guardián. Los modelos anticipados no crean actores ni modifican la partida.

En la noche 97, el mayor intervalo entre avisos de animación del navegador al empezar bajó de 567 a 100 ms. En la 52 quedó en 100 ms. El exceso de avance al final del recorrido se redujo a 61 y 91 ms respectivamente. El primer ataque de prueba recibió respuesta en 7,5 ms y no necesitó nuevas descargas de personajes. También se reanudó el tutorial hasta la construcción del centro. Al completar Grano, diez gestos produjeron un solo abono de una moneda. Tras reabrir, el saldo seguía en 696 y el registro conservaba una sola recompensa.

La apertura en frío de la noche 97 pasó de unos 2,7 a 4,0 segundos en el servidor local. Quedan pausas visibles, especialmente al entrar en combate o girar la cámara a ×5. Los avisos de animación, los envíos a la cola gráfica y las imágenes efectivamente presentadas son medidas diferentes. Las pruebas web no predicen el tiempo de carga por internet.

Las 124 pruebas del navegador ejecutadas en Node incluyen la pausa, el cierre y un fallo de la GPU durante la reanudación, además del orden de carga con y sin sonido y la retirada de las solicitudes de modelos tras la primera imagen.

En una medición separada, el intervalo entre el primer envío de imagen y el segundo al reanudar las noches 97 y 52 fue de 499 y 343 ms respectivamente. Incluye la primera espera de la GPU y del motor. El máximo de 100 ms indicado antes mide los avisos del navegador y no garantiza que la escena cambie cada 100 ms. Al lanzar Ataque, el mayor intervalo entre envíos pasó de 112,54 a 49,68 ms al preparar al guardián.

El giro controlado de la cámara a ×5 consumió 352 de 360 movimientos de ratón en los dos recorridos. La tasa pasó de 59,16 a 59,33 envíos por segundo y el p95 de 22,11 a 22,75 ms. El resultado respalda la mejora en la primera aparición de modelos. La tasa sostenida apenas varió.

### Gran Cañón y la primera siembra

Los diez archivos de los cambios probados en WebGPU coinciden con la candidata `870252ea7`. En el día 1 con cultura suajili, al escuchar completas las instrucciones de construcción y de siembra, las dos señales guiaron la cámara, la casa quedó a la vista y apareció la contratación. El saldo pasó de 1.500 a 700 y luego a 695. El reloj permaneció en cero.

**Incidencia conocida.** Si se saltan las dos explicaciones y se usa «Lugar recomendado», el centro puede construirse fuera del encuadre del río. La tecla R vuelve a ese encuadre. La compra se registra una sola vez. Para evitarlo, deja terminar las dos locuciones. Se reprodujo también en la versión anterior. La comprobación del navegador cubre los recorridos indicados, sin repetir las cien noches de la campaña.
