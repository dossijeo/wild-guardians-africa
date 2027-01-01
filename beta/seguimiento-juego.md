# Seguimiento de las pruebas de juego

## Muralla alrededor del centro

Referencia de Gabriel, captura 22369. Día 1 a las 08:13, saldo 552 y dos personas en la parcela. La foto permite aproximar los quiebros. Para reproducir las colisiones exactas hacen falta la partida y los puntos del gesto.

El extremo de un trazo puede quedar oculto en la fachada. Si la unión existente encaja, se conserva su división y su precio. Si penetra demasiado, la previsualización y la compra buscan la fachada a lo largo del primer o último lado y recortan la parte enterrada antes de calcular las piezas. La búsqueda se limita a la longitud de una pieza. No se suprimen quiebros ni se permiten pasos a través de edificios.

Al ajustar las juntas para colocar una puerta se revisan también las piezas vecinas antes de aceptar la candidata. Si fallan, se siguen buscando otras posiciones. La comprobación de accesos completa sigue haciéndose al soltar. Una compra rechazada conserva el saldo y el recinto anterior.

En Sabana con centro suajili, dos trayectorias muy parecidas dejaban 48,9 y 52,6 cm hasta el punto de entrega. El semiancho del muro y el radio del granjero suman 50 cm. Ahora se avisa de que hay que dejar paso a las entregas cuando el extremo invade ese espacio. Se comprueba cada tramo nuevo al dibujar, de manera que añadir una esquina no borra el aviso de un tramo previo. La comprobación local no garantiza que exista una ruta completa.

El ensayo de la fachada se puede repetir por separado con `node tools/beta/wall-stress.mjs <directorio web descomprimido> --facade-only`. Usa un centro suajili, dos personas y diez cultivos con 590 monedas disponibles. Reproduce una aproximación de la foto con cuatro direcciones de entrada, cuatro separaciones y dos profundidades de unión. En 19 recorridos se construyó la muralla con una puerta, en los otros 13 apareció el aviso de entregas antes de confirmar. Ocho de esos avisos se perdían al prolongar el muro en la versión anterior.

## Prueba de trazados difíciles

Ejecutar `node tools/beta/wall-stress.mjs <directorio web descomprimido>` con el directorio que contiene `index.html`. La prueba llama al mismo motor WebAssembly que usa el navegador. No modifica partidas de usuario. Para la prueba nativa de reparaciones y turnos de paso se usa `wild-native-session-test <replay> --removal`.

Cada fila de `tools/beta/wall-sites.json` identifica el obstáculo, si se cierra el recorrido, las coordenadas del punto medio del lado de referencia, el giro en octavos de vuelta y la distancia para desplazarlo hacia el obstáculo. Los casos se tomaron de las seis partidas `site-1-*-0`, con un centro, un cultivo y dos contrataciones. Las variantes conservan esquinas oblicuas y lados desiguales. Se prueba el arrastre en ambos sentidos, con la línea a un lado del límite y con la línea atravesándolo.

| Entorno | Formas de partida | Intentos |
| --- | ---: | ---: |
| Edificios | 64 | 256 |
| Árboles | 60 | 240 |
| Pendientes | 56 | 224 |
| Agua | 42 | 168 |
| Lava | 12 | 48 |
| Rocas grandes | 6 | 24 |

Se compara la previsualización incremental con una consulta desde cero y con la orden final. Un rechazo debe dejar intactos el saldo y las estructuras. Para cada compra se comprueban el coste por pieza, el número de puertas y el resultado tras cerrar y volver a abrir la partida. Los ensayos de trazados usan zarzas. La serie nativa de paso, avería, reparación y riego cubre los cinco materiales.

La validación local durante el arrastre no busca caminos. En dos trazados de la parte alta del Gran Cañón, a unos 74 m al oeste del origen, el motor no confirmó la ruta desde el poblado a ninguno de los 99 puntos muestreados por trazado antes de construir. Se registran por separado, con ambos sentidos del trazo. Un resultado desconocido de navegación no prueba que el paso sea imposible.

### Resultado de la candidata WebGPU del 1 de enero

Con el motor WebAssembly del ZIP de SHA-256 `f4fcd1a8ebed0dc933375eb6c53b8e7ed225c83a714f7fbc1af32d5fdcb0aa73` se construyeron 258 muros abiertos y 218 recintos con una puerta cada uno. Los 480 intentos que penetraban en un obstáculo dieron aviso durante el trazo y se rechazaron íntegros. En los cuatro intentos restantes la superficie era apta y el acceso quedó sin confirmar en la comprobación al soltar. Los 484 rechazos conservaron el saldo y las estructuras.

La comprobación de paso tiene en cuenta la abertura real entre los postes incluso si cae entre puntos de la cuadrícula. Se vuelve a registrar al cargar o reconstruir. Las rocas de gran radio se comprueban también cuando el origen está lejos del muro. En las charcas se mantiene la comprobación del contorno para respetar la tierra seca.

| Consulta al motor en Node | Muestras | Mediana | Percentil 95 | Máximo |
| --- | ---: | ---: | ---: | ---: |
| Primer tramo | 960 | 18,33 ms | 155,75 ms | 205,08 ms |
| Cambios durante el trazo | 6576 | 0,09 ms | 0,17 ms | 54,50 ms |
| Orden final de recinto con superficie apta | 222 | 15,89 ms | 32,52 ms | 43,78 ms |

La serie incluye reaperturas del guardado y consultas en zonas alejadas. Mide la duración de la consulta en el equipo de desarrollo. La latencia táctil y la cadencia de dibujo en móvil quedan por medir.

## Guardián en los tutoriales

La aparición y la disolución usan la luz y el desvanecimiento de las magias. Cambiar de página dentro del mismo mensaje mantiene la presencia del guardián. El modo de movimiento reducido muestra la postura final directamente.

Durante las instrucciones de centro y siembra, el guardián gira, se aleja y vuelve hacia el control lateral. La trayectoria usa profundidad y la mano se orienta hacia el botón. El menú sigue recibiendo los toques. La posición del botón se calcula a partir de la interfaz en cada resolución.

Después de escuchar la locución, la salida al terreno parte del botón e incluye un giro de espaldas. Adelantar la explicación permite una aparición directa en el destino con el efecto de magia. Omitir el tutorial completo conserva su comportamiento anterior.

## Corregido en la candidata · Tierra libre al superar 18 plantas

En el jardín, las cuatro plantas iniciales contaban para un límite de 18. El límite se aplicaba incluso con tierra libre y el 81 % de avance. Se conserva la separación entre plantas, la superficie de tierra y el rechazo de toques fuera de la parcela. Las reservas de dibujo y de sombras cubren ahora toda la capacidad física de la parcela. Prueba en Edge con 42 plantas y comprobación de ocupación en C++.
