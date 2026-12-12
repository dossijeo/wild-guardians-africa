# Reflejo del cielo en el terreno

La entrada en pausa permite comprobar si el suelo ya recibe la iluminación de la hora guardada. Los cinco biomas de esta serie y el [poblado de Manglares](../mangrove/lighting/comparison.jpg) usan la misma dirección de reflexión, panoramas de día y noche, nivel de mip según rugosidad y confirmación de las texturas. Antes, los materiales multiplicaban esa contribución por un fundido que valía cero en el primer instante del agua. Ahora el terreno usa la radiancia aproximada del cielo mientras espera y muestrea ambos panoramas desde su confirmación. La rugosidad, la respuesta especular y la curva de color siguen siendo propias de cada superficie. El agua conserva su transición temporal.

Cada pareja diurna parte de **Continuar** a calidad media, con la misma cámara, hora y guardado que la referencia WebGL. Ambas capturas WebGPU esperan a que el horizonte y las 170 regiones de árboles solicitadas estén admitidos y estables en dos envíos de Draw. Se verificaron 12 regiones cercanas en Desierto y 25 en cada uno de los otros cuatro biomas. La primera pasada de Desierto esperaba 25 y expiró. En Gran Cañón se repitió la referencia después de ocultar un diálogo de tutorial montado sobre el canvas. Las capturas se hicieron en Edge sobre GTX 1660 a 832 × 512. Las columnas muestran el WebGL aprobado, el WebGPU previo y la corrección integrada. [Comparación diurna](day.jpg) · [Píxeles originales en WebP sin pérdida, máscaras y mediciones](day.json)

| Bioma | Error medio RGB8 de la imagen, antes → después | Zona medida, antes → después |
|---|---:|---|
| Sabana | 14,34 → 12,09 | Suelo lejano 29,54 → 23,96 |
| Gran Río | 31,32 → 30,23 | Suelo lejano 34,51 → 23,07 |
| Gran Cañón | 15,11 → 13,91 | Arena del recorte de depósito 6,32 → 0,08. Pared 4,56 → 2,79 |
| Volcanes | 26,04 → 20,42 | Suelo lejano 35,45 → 21,09 |
| Desierto | 10,08 → 6,15 | Arena del primer plano 5,34 → 0,04. Duna 9,41 → 5,68 |

El material sigue haciendo dos lecturas del entorno por evaluación de la reflexión y reutiliza las texturas admitidas. La prueba de Desierto compila el shader real y comprueba qué uniforme gobierna el reflejo. Este recorrido mide apariencia con reloj fijo. Quedan la lectura en movimiento y el coste por fotograma. En Manglares ya se midieron también el atardecer y la noche.

En Gran Río, la mejora del suelo lejano deja visible otra diferencia. Los caminos marrones entre los edificios y las islas de hierba de WebGL siguen siendo una explanada verde en WebGPU. Con las 25 regiones y el asentamiento del guardado, las funciones aprobadas `riverYardIslands` y `riverBankMask` cambian el canal de desgaste en 3.368 muestras de 30.625. Los otros tres canales coinciden. [Desglose del control por región](river-mask.json). El perfil WebGL usa además `patchRiverSoil`, que añade color, normales, oclusión y rugosidad de tierra sobre ese desgaste. El proveedor WebGPU todavía usa el césped y el color de vértice en esa zona. En Gran Cañón sigue la diferencia extensa de arena junto al cauce. En Desierto aún se distingue la silueta casi negra de los portones.
