# Cuánto tarda en abrir Wild Guardians Africa

[Descargas](README.md) · [Datos de la beta 7](carga-web-7.csv) · [Datos de la beta 6](carga-web.csv) · [Registro de validación](validacion.md)

## WebGPU en la beta 7

Tras diez segundos en el menú, el tiempo medio desde saltar la introducción hasta poder jugar pasó de **31,06 s a 19,98 s** con la caché vacía. La precarga aprovecha el tiempo que ya pasas en el menú. Puedes entrar en cuanto aparezca el tótem.

| Visita | Modo | Hasta el menú | De Nueva partida al selector | Del salto al jardín | Del salto al juego | De Nueva partida al juego |
|---|---|---:|---:|---:|---:|---:|
| Primera visita | Ahorro de datos | 6,28 | 0,40 | 2,84 | 31,06 | 33,83 |
| Primera visita | Precarga | 6,32 | 0,09 | 0,33 | 19,98 | 22,52 |
| Con caché | Ahorro de datos | 1,20 | 0,08 | 1,20 | 5,28 | 8,06 |
| Con caché | Precarga | 1,26 | 0,07 | 0,78 | 4,98 | 7,76 |

Tiempos medios en segundos. La última columna incluye elegir el poblado y el principio del vídeo. Los dos intervalos que empiezan en el salto se solapan.

El [ZIP de Actions](https://github.com/dossijeo/wild-guardians-africa/actions/runs/53181893202) se probó en Edge 159 en Windows, con entrada táctil emulada de 844 × 390 a escala 2. El servidor local compartía 40 Mb/s entre las solicitudes y añadía 50 ms a cada una. Se eligió Sabana con cultura musgum y se saltó el vídeo tras unos 0,42 s de reproducción. La marca del jardín corresponde al primer lienzo con plantas y la del juego a la entrada en campaña.

Se alternaron cuatro perfiles nuevos en el orden ahorro, precarga, precarga, ahorro. Cada perfil repitió el recorrido con caché HTTP de una hora. En el control se simuló la señal de ahorro de datos del navegador. La velocidad se mantuvo igual. En las primeras visitas los catorce recursos comunes se solicitaron una sola vez cada uno. El CSV cuenta las peticiones de estos archivos que llegaron al servidor antes de pulsar Nueva partida y el total de MB servidos durante todo el recorrido.

Cada fila tiene dos muestras. La espera depende del tiempo en el menú, el dispositivo, la red y la caché del alojamiento. La precarga puede transferir datos aunque salgas sin jugar. Queda por medir en un móvil real y en itch.io.

## Android en la beta 7

El menú comprueba si faltan recursos de campaña, laboratorios, guardián y granjeros. En una red wifi validada y sin tarifa medida puede pedirlos a Google Play en segundo plano. Al abrir la partida, el juego revisa lo disponible y solicita el resto según la selección. Los tiempos de la tabla son del navegador. Falta medir la entrega real desde Play en una instalación nueva.

## Referencia anterior de WebGPU

Se comparó el ZIP de la beta 6 con un ensayo local que anticipa descargas. La beta 6 conserva el orden original. La tabla muestra medias de dos recorridos por condición, en segundos.

| Variante | Hasta el menú | Desde saltar la intro hasta poder plantar en el jardín | Desde ahí hasta jugar | Total tras saltar la intro |
|---|---:|---:|---:|---:|
| Beta 6, primera visita | 6,26 | 2,81 | 28,22 | 31,04 |
| Ensayo, primera visita | 5,07 | 2,83 | 24,90 | 27,73 |
| Beta 6, con caché | 1,18 | 1,20 | 4,09 | 5,29 |
| Ensayo, con caché | 1,08 | 1,14 | 3,92 | 5,07 |

El ensayo recortó **1,19 s** hasta el menú y **3,31 s** hasta jugar tras omitir la introducción en la primera visita. El momento en que se pudo plantar en el jardín se mantuvo prácticamente igual. En la segunda visita la diferencia fue pequeña.

## Descargas de la beta 6

El paquete está dividido por recursos. Una campaña concreta necesita solo parte del ZIP, pero varias de las piezas que se piden al principio son grandes.

- **Menú.** Desde la navegación hasta pulsar Nueva partida se sirvieron unos 23,8 MB, incluida la música. El modelo del tótem ocupa 12,86 MB, de los que 7,13 MB corresponden al mapa de normales que da relieve a la superficie.
- **Nueva partida.** Desde la confirmación de la cultura hasta la entrada en juego se sirvieron unos 125 MB, incluida parte de la introducción. Los cinco modelos del guardián y los granjeros suman 53,46 MB. Las páginas de cultivos y edificios ocupan 30,42 MB. El terreno y los elementos del paisaje suman 16,86 MB.
- **Jardín.** El archivo del jardín, la tierra y el fondo pesan juntos unos 7,52 MB, incluidos en la cifra anterior. Mientras se puede plantar, el navegador sigue preparando el campo y los personajes.

## Otras optimizaciones estudiadas en la beta 6

1. Pedir el tótem en cuanto arranque el navegador compatible, en paralelo con la preparación del motor. El ensayo adelantó la descarga del mismo modelo.
2. En la carga de campaña, pedir el siguiente archivo comprimido mientras se descomprime e instala el actual. El ensayo conocía la secuencia de esta partida. Para usarlo en el producto habría que derivar la lista del bioma, la cultura y la partida, liberar la descarga pendiente al cancelar y comprobar el máximo de memoria en móvil.
3. Verificar la caché real del alojamiento y las visitas posteriores. Mantener el centro y los personajes visibles desde su primera aparición. Recortar texturas o retrasar los modelos requeriría pruebas visuales independientes.

## Método de la beta 6

Edge 159 en Windows, WebGPU y entrada táctil emulada, 844 × 390 píxeles de interfaz a escala 2. Servidor HTTP local con límite agregado de 40 Mb/s, una demora de 50 ms por petición y caché HTTP de una hora. Tamaños en MB decimales de contenido servido. Se abrió Sabana con cultura musgum y se saltó la introducción en cuanto empezó a reproducirse, tras unos 0,42 s de vídeo. El tiempo de selección y el vídeo anterior al salto quedan fuera del total de espera.

Se usó el orden beta, ensayo, ensayo, beta. Cada recorrido arrancó con un perfil nuevo y se repitió en otra página del mismo perfil. Los hitos fueron la publicación del menú, el primer lienzo del jardín con estado de plantas y la entrada del juego en estado activo. Las cifras se redondean por separado. La caché del navegador no controla la caché de controladores o del sistema. Con dos muestras por condición no se puede predecir la espera de un teléfono, otra conexión o el alojamiento de itch.io.

## Windows portátil en la beta 6

En una GTX 1660, a 1280 × 720 con Direct3D 12, se usaron perfiles temporales y audio simulado. El reloj de SDL registró el primer envío del menú a 1,379, 1,183 y 1,195 s. En otras tres ejecuciones, la escena estaba preparada al saltar la introducción a los 0,5 s de vídeo. Entre el primer envío del estado de carga y el primero del mundo transcurrieron 677, 676 y 651 ms, incluido ese fragmento del vídeo. Se midieron envíos del motor, no la aparición física del fotograma en pantalla.
