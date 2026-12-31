# Wild Super Resolution en Android

31 de diciembre de 2026 · ASUS Zenfone 9 · comprobación de la candidata

## Resultado

En 2400 × 1080, reducir el mundo a 1920 × 864 y reconstruirlo antes de la interfaz superó al renderizado nativo en los seis recorridos emparejados sin tope. La escena E3, con 192 cultivos y 16 trabajadores, pasó de 25,99 a 31,85 FPS de mediana. En E1, la incursión con escudo y ataque, pasó de 35,62 a 44,30. La solución conserva más definición que el bilineal a 1600 × 720 y cede parte de su ventaja de velocidad.

La cifra de **+20 %** se obtuvo en este Zenfone. Para cada pareja de la misma escena y repetición se calculó 100 × (FPS reconstruidos / FPS nativos − 1). Se tomó el menor resultado y se redondeó hacia abajo al entero. No representa una garantía en otras GPU ni bajo un límite de presentación.

| Caso | Nativo | Reconstruido | Aumento |
|---|---:|---:|---:|
| E3, primera | 27,131 | 32,732 | 20,644 % |
| E3, segunda | 23,024 | 31,848 | 38,325 % |
| E3, tercera | 25,991 | 31,482 | 21,127 % |
| E1, primera | 35,618 | 44,315 | 24,417 % |
| E1, segunda | 31,630 | 44,284 | 40,006 % |
| E1, tercera | 35,631 | 44,297 | 24,322 % |

## Qué se probó

Build 116 ARM64 de laboratorio, SHA-256 `814f96c98f24a7213a3a997cf3f213d6f967e1aae53814473f9d0d516dc43161` del conjunto de APK. Referencia 591fe5c46 con instrumentación privada, sin escala dinámica. Mismo método, modelo, cámara inicial, archivos de partida y tiempos de calentamiento que en el ensayo de damero. Datos por pasada en zenfone-116.csv. La batería estuvo entre 31 y 34 °C con nivel térmico Android 0. No se midieron vatios ni temperatura de silicio.

En E3 se usó el recorrido de 17 segundos a ×5. Los inicios de las parejas sin tope quedaron separados por menos de un segundo de juego. En E1 se usaron 20 segundos a ×1 con la primera posición en torno a 404,05 s. Las órdenes de ambas magias se registraron en todas las repeticiones de E1. El orden de los recorridos libres alternó N/C/B, B/C/N y C/B/N en E3. En E1 fue C/B/N, N/B/C y B/C/N. N es nativo, B es bilineal 1,5× y C es la candidata 1,25×. Los controles a 30 FPS fueron una pasada adicional por caso.

Tiempos en ms. La tabla resume las medianas de cada recorrido y los percentiles 95 de los intervalos de presentación, de GPU completa y de CPU activa del hilo de renderizado. Las grabaciones son independientes de estas cifras.

| Escena | Tope | Modo | FPS | p95 presentación | GPU mediana / p95 | CPU mediana / p95 |
|---|---|---|---:|---:|---:|---:|
| E3 | Libre | N | 25,99 | 50,18 | 37,90 / 44,08 | 7,67 / 10,62 |
| E3 | Libre | C | 31,85 | 33,46 | 30,97 / 36,27 | 7,12 / 10,50 |
| E3 | Libre | B | 38,71 | 33,45 | 25,35 / 29,85 | 6,12 / 10,43 |
| E1 | Libre | N | 35,62 | 33,45 | 27,87 / 32,97 | 6,10 / 15,86 |
| E1 | Libre | C | 44,30 | 33,45 | 22,37 / 26,48 | 6,36 / 16,40 |
| E1 | Libre | B | 53,49 | 33,45 | 17,71 / 21,73 | 5,93 / 14,95 |
| E3 | 30 | N | 25,63 | 50,18 | 38,23 / 44,22 | 8,10 / 10,93 |
| E3 | 30 | C | 29,25 | 50,17 | 31,78 / 37,42 | 7,09 / 10,63 |
| E3 | 30 | B | 30,00 | 50,15 | 28,00 / 30,31 | 7,27 / 10,56 |
| E1 | 30 | N | 30,00 | 50,17 | 29,42 / 32,92 | 7,97 / 20,14 |
| E1 | 30 | C | 30,02 | 50,17 | 26,21 / 27,87 | 8,19 / 20,35 |
| E1 | 30 | B | 30,02 | 50,17 | 24,75 / 28,28 | 8,47 / 20,40 |

En E3 libre se recuperaron 6,93 ms de GPU, un 55 % del ahorro del bilineal. En E1 fueron 5,50 ms, un 54 %. Con límite de 30, el p95 se mantuvo cerca de 50 ms en los tres modos. En E3 hubo 145 intervalos de más de 50 ms en 435 nativos, 51 de 497 con C y 27 de 509 con B. En E1 fueron 36 de 599 nativos, 54 de 598 con C y 62 de 599 con B. No se alcanzan 30 constantes en todas las escenas y tampoco hay una mejora uniforme de regularidad con limitador.

## Reconstrucción e imagen

La composición emplea una aproximación bicúbica de Catmull-Rom. Cada eje agrupa las dos muestras interiores mediante el filtrado lineal de la GPU. Se omiten los productos de las cuatro esquinas, se normaliza el peso para conservar los colores constantes y se limita cada canal al rango de las cinco lecturas. El mundo ocupa el 64 % de los píxeles de salida. Se conservan las dimensiones de salida para la proyección y la focal que controla los niveles de detalle. La lectura del color usa el tamaño real de la textura de mundo. No hay historial de fotogramas, enfoque añadido, movimiento, desenfoque ni recursos temporales adicionales para reconstruir.

La interfaz se compone al final a resolución de salida. Los retornos al nativo dieron la imagen inicial exacta en las dos vistas fijas. El área muestreada del HUD no cambió en más de dos niveles. Se comparó también la misma textura de 1920 × 864 con el filtrado lineal convencional.

| Vista fija | Bilineal 720p | Bilineal 864p | Candidata 864p |
|---|---:|---:|---:|
| E3, error medio absoluto de luminancia | 4,777 | 3,942 | 3,776 |
| E3, PSNR de luminancia en dB | 29,301 | 30,164 | 30,115 |
| E1, error medio absoluto de luminancia | 4,232 | 3,633 | 3,537 |
| E1, PSNR de luminancia en dB | 30,702 | 31,466 | 31,373 |

La mayor parte de la diferencia respecto al bilineal 720p procede de la resolución. A igual resolución, el error medio absoluto baja ligeramente con la reconstrucción y el PSNR empeora ligeramente. El objetivo es mantener los bordes legibles a distancia de juego. Los detalles de hierba y contornos finos siguen siendo más precisos en nativo.

## Qué evitó trabajo de GPU

En el control separado de la 116 se repitieron tres órdenes sobre una sola vista de E3, reloj fijo en 14,532017 s, 30 °C y nivel 0. Se comparó el stencil que permite media pantalla con el recorte rectangular de SDL GPU sobre el mismo mundo. Mismos destinos, máscara inicial, shader de composición y HUD. La comparación de las dos salidas izquierdas dio cero píxeles distintos en 2400 × 1080. También coincidieron el rechazo total y el recorte a una posición de paridad no leída. Las fotos y los temporizadores se tomaron por separado.

| Caso | GPU mediana | p95 GPU |
|---|---:|---:|
| Permitir todo por stencil | 26,915 | 27,408 |
| Damero 1 × 1 | 27,287 | 27,877 |
| Bloques 2 × 2 | 26,655 | 27,713 |
| Mitad izquierda por stencil | 26,239 | 27,172 |
| Misma mitad por recorte | 23,443 | 24,412 |
| Mitad derecha por recorte | 23,009 | 23,445 |
| Rechazar todo por stencil | 26,046 | 26,849 |
| Recortar a un píxel | 19,258 | 19,998 |

El recorte rectangular recuperó 2,80 ms adicionales en la mitad izquierda y 6,79 ms en el control vacío. Se comprobó el color resultante en 581.779 posiciones de alto contraste para cada patrón. Estos resultados acotan el ahorro de la máscara en esta GPU. No identifican la etapa exacta de rechazo en el controlador ni demuestran que un recorte rectangular pueda sustituir al muestreo alterno.

## Decisión y control integrado en Zenfone

Se seleccionó **Wild Super Resolution (+20% performance boost)** para Android. Queda activa de inicio y puede desactivarse desde Opciones. La cifra identifica la prueba comparativa sin límite en este terminal. No se ofrece la ruta de damero. El bilineal 720p fue el control de velocidad y no se añadió como segundo interruptor.

En las tomas dirigidas de la 116 se distinguían el borde del escudo, el vórtice y el ataque al cruzar el animal. El giro conservó las bandas del tejado y los sombreros mejor que el bilineal 720p. Subsiste pérdida de detalle en pasto y bordes de alto contraste frente al nativo. La valoración visual es cualitativa y está limitada por la compresión y el desfase entre grabaciones. Las capturas fijas y las grabaciones se realizaron aparte de las mediciones de rendimiento.

La 117 de QA reunió sobre 591fe5c46 los deltas de renderizado y de ajustes que se proponen para integración. Conjunto de APK SHA-256 `30c685b0de30e80613951323cd806b36ddeb471083263726bda6b20e2e3cf64d`. Se comprobó la firma, la igualdad de los cuatro DEX y de los 64 archivos de recursos y bibliotecas comunes respecto a 116. Cambió libmain.so. El paquete contiene además las sondas privadas de Android, que se omiten en la entrega. Los FPS se midieron en la 116. La 117 comprueba la conexión del ajuste con la ruta real de juego.

| Acción verificada | Ajuste | Mundo | Salida |
|---|---|---|---|
| Abrir las opciones con el perfil anterior y continuar el día 102 | Sí | 1920 × 864 | 2400 × 1080 |
| Desactivar, volver al menú y continuar | No | 2400 × 1080 | 2400 × 1080 |
| Reabrir tras el cierre de la aplicación | No | Comprobación en menú | 2400 × 1080 |
| Reactivar, volver al menú, cerrar, reabrir y continuar | Sí | 1920 × 864 | 2400 × 1080 |

El primer toque automatizado al entrar en Opciones no cambió la fila durante esa apertura. Con el menú estable el toque cambió el valor en ambos sentidos. La causa del primer toque sin efecto no se aisló. No se registraron errores de validación de Vulkan, pérdida de dispositivo ni caída en las tres aperturas de juego. Se verificaron los hashes de las 216 partidas preexistentes y se cerró la aplicación de prueba.

En la caché local, las vistas fijas están en `q116/{dense,raid}-quality.png`, el contraste de cobertura en `q116/masks.png` y los vídeos mudos en `q116/clips/{fast-compare,shield}.mp4`. De arriba abajo muestran nativo, bilineal y candidata. La primera aparición del escudo sirve de referencia de alineación y la cadencia del vídeo es aproximada. El ajuste y los diagnósticos de tamaño se conservan en `phys-zen9117{default,firstplay,nativeb,nativeplay,nativepersist,restore,persist,restoreplay}`. El APK es privado. El Pixel no intervino en esta decisión.
