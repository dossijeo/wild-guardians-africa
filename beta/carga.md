# Cuánto tarda en abrir Wild Guardians Africa

[Descargas](README.md) · [Mediciones individuales](carga-web.csv) · [Registro de validación](validacion.md)

En la primera visita, la espera más larga se produce después de saltar la introducción. Con la conexión simulada, el navegador necesitó **31,04 s** para dejar la partida lista. En el mismo perfil con caché reutilizable tardó **5,29 s**.

## WebGPU

Se comparó el ZIP de la beta 6 con un ensayo local que anticipa descargas. El ZIP de GitHub conserva el orden original. La tabla muestra medias de dos recorridos por condición, en segundos.

| Variante | Hasta el menú | Desde saltar la intro hasta poder plantar en el jardín | Desde ahí hasta jugar | Total tras saltar la intro |
|---|---:|---:|---:|---:|
| Beta 6, primera visita | 6,26 | 2,81 | 28,22 | 31,04 |
| Ensayo, primera visita | 5,07 | 2,83 | 24,90 | 27,73 |
| Beta 6, con caché | 1,18 | 1,20 | 4,09 | 5,29 |
| Ensayo, con caché | 1,08 | 1,14 | 3,92 | 5,07 |

El ensayo recortó **1,19 s** hasta el menú y **3,31 s** hasta jugar tras omitir la introducción en la primera visita. El momento en que se pudo plantar en el jardín se mantuvo prácticamente igual. En la segunda visita la diferencia fue pequeña.

## Qué se descargó

El paquete está dividido por recursos. Una campaña concreta necesita solo parte del ZIP, pero varias de las piezas que se piden al principio son grandes.

- **Menú.** Desde la navegación hasta pulsar Nueva partida se sirvieron unos 23,8 MB, incluida la música. El modelo del tótem ocupa 12,86 MB, de los que 7,13 MB corresponden al mapa de normales que da relieve a la superficie.
- **Nueva partida.** Desde la confirmación de la cultura hasta la entrada en juego se sirvieron unos 125 MB, incluida parte de la introducción. Los cinco modelos del guardián y los granjeros suman 53,46 MB. Las páginas de cultivos y edificios ocupan 30,42 MB. El terreno y los elementos del paisaje suman 16,86 MB.
- **Jardín.** El archivo del jardín, la tierra y el fondo pesan juntos unos 7,52 MB, incluidos en la cifra anterior. Mientras se puede plantar, el navegador sigue preparando el campo y los personajes.

## Qué merece la pena probar en el juego

1. Pedir el tótem en cuanto arranque el navegador compatible, en paralelo con la preparación del motor. El ensayo adelantó la descarga del mismo modelo.
2. En la carga de campaña, pedir el siguiente archivo comprimido mientras se descomprime e instala el actual. El ensayo conocía la secuencia de esta partida. Para usarlo en el producto habría que derivar la lista del bioma, la cultura y la partida, liberar la descarga pendiente al cancelar y comprobar el máximo de memoria en móvil.
3. Verificar la caché real del alojamiento y las visitas posteriores. Mantener el centro y los personajes visibles desde su primera aparición. Recortar texturas o retrasar los modelos requeriría pruebas visuales independientes.

## Cómo se midió

Edge 159 en Windows, WebGPU y entrada táctil emulada, 844 × 390 píxeles de interfaz a escala 2. Servidor HTTP local con límite agregado de 40 Mb/s, una demora de 50 ms por petición y caché HTTP de una hora. Tamaños en MB decimales de contenido servido. Se abrió Sabana con cultura musgum y se saltó la introducción en cuanto empezó a reproducirse, tras unos 0,42 s de vídeo. El tiempo de selección y el vídeo anterior al salto quedan fuera del total de espera.

Se usó el orden beta, ensayo, ensayo, beta. Cada recorrido arrancó con un perfil nuevo y se repitió en otra página del mismo perfil. Los hitos fueron la publicación del menú, el primer lienzo del jardín con estado de plantas y la entrada del juego en estado activo. Las cifras se redondean por separado. La caché del navegador no controla la caché de controladores o del sistema. Con dos muestras por condición no se puede predecir la espera de un teléfono, otra conexión o el alojamiento de itch.io.

## Windows portátil

En una GTX 1660, a 1280 × 720 con Direct3D 12, se usaron perfiles temporales y audio simulado. El reloj de SDL registró el primer envío del menú a 1,379, 1,183 y 1,195 s. En otras tres ejecuciones, la escena estaba preparada al saltar la introducción a los 0,5 s de vídeo. Entre el primer envío del estado de carga y el primero del mundo transcurrieron 677, 676 y 651 ms, incluido ese fragmento del vídeo. Se midieron envíos del motor, no la aparición física del fotograma en pantalla.
