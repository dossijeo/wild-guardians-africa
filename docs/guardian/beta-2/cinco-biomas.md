# Cinco biomas en WebGPU

La referencia de partida es `f2f2e5e1d`, donde Sabana ya forma parte del juego normal. Los cinco ambientes usan el mismo sistema que Sabana en la partida ordinaria. La dirección artística se concentra en el poblado inicial. Las mallas de vegetación optimizadas y la gradación de luz se aplican en todo el bioma.

| Bioma | Trabajo realizado | Elementos aligerados |
|---|---|---|
| Gran Río | Pradera, claros de tierra, textura de ribera y flores entre piedras. | Eneas y carrizos, hierba húmeda y tapizantes. Se mantienen los nenúfares. |
| Desierto | Arena cálida, huellas de paso con menos relieve, grupos espaciados de suculentas y fragmentos de roca. | Hierba seca y suculentas bajas. |
| Gran Cañón | Sendas por las dos orillas, agua turquesa según profundidad, reflejos sobre el oleaje, roca estratificada hasta el pie del acantilado. | Hierba dorada. |
| Manglares | Senderos sobre musgo, hojas anchas y flores entre el barro y el agua. | Plantas tropicales de hoja larga y tapizantes. Se conservan las raíces. |
| Volcanes | Suelo de ceniza, camino de tierra rojiza, piedra oscura, hierba seca y flores cobrizas. | Hierba volcánica alta y macollas suculentas. |

## Coste y alcance

- El paquete de geometría de los cinco biomas pasa de 26.426.998 a 21.938.874 bytes. Se han rehecho 9 especies en 3 distancias cada una. Se cotejaron posiciones, normales, UV e índices de las otras 273 mallas byte a byte contra la base. Se conservaron los límites espaciales, los atlas y los identificadores de los objetos. El empaquetado WebGPU informa de 161 archivos BC7.
- Solo el poblado inicial genera la máscara local de 80 m y 256 × 256 RGBA8, 256 KiB. Comparte las sombras de sol y usa hasta dos lotes instanciados por región afectada. Las matas y piedras decorativas se adaptan al relieve confirmado. No proyectan sombras, no participan en el picking y no añaden colisiones. Al cambiar una huella de cultivo o construcción se ajustan las escalas sin regenerar las mallas. Los cambios de salud y crecimiento no provocan una nueva subida de instancias.
- En Gran Cañón la lámina del río se prolonga bajo la arena. Se toma su cota y la del triángulo local de suelo para distinguir el terreno seco del sumergido. La máscara de senderos se centra entre los edificios de las dos orillas. La geometría del cauce y las reglas de paso permanecen en la simulación.
- Los planos lejanos y la interfaz usan los recursos del juego. Las capturas son de partidas, sin composición artística posterior. El objetivo es trasladar el estilo de las referencias con el coste de una partida real.

## Medición

[Sesiones y muestras por encuadre](cinco-biomas.json). Edge, adaptador NVIDIA Turing sin emulación, 1280 × 800, calidad media, cultura mapungubwe, semilla de diagnóstico 1797673238643. Se verifica el bioma y la ausencia de pausas en el estado confirmado tras omitir el tutorial. Se mide la plaza durante tres segundos, se arrastra con el botón derecho de (700,500) a (850,420) en 95 pasos, se mide la vista baja y se acerca con la rueda. Cada toma fija dura tres segundos. El reloj corre en cada sesión. La hora y la residencia exacta pueden variar.

La tabla resume la media de los cuatro encuadres por ejecución. Los triángulos proceden de las llamadas enviadas a cada pase. Las columnas GPU son medias de las medianas por encuadre, obtenidas con consultas de tiempo de GPU. La cadencia del giro es el percentil 95 de los intervalos entre envíos mayores de 4 ms. No mide la presentación física ni la latencia de entrada. La memoria al abrir la plaza se toma fuera de la ventana de tiempos mediante los bytes privados de los procesos Edge y la memoria dedicada del proceso GPU. El JSON también recoge el primer plano y la memoria compartida.

| Bioma | Triángulos de color | Triángulos de sombra | GPU color (ms) | GPU sombra (ms) | Giro p95 (ms) |
|---|---:|---:|---:|---:|---:|
| Gran Río | 663.921 → 556.535 | 763.483 → 549.133 | 4,17 → 4,65 | 1,03 → 0,79 | 33,78 → 32,97 |
| Desierto | 242.700 → 242.233 | 153.644 → 148.271 | 3,83 → 4,00 | 0,24 → 0,27 | 32,87 → 32,30 |
| Gran Cañón | 497.880 → 468.466 | 761.153 → 673.259 | 4,02 → 3,77 | 1,01 → 0,88 | 33,14 → 33,30 |
| Manglares | 1.283.299 → 1.036.061 | 1.505.837 → 1.164.230 | 5,33 → 5,13 | 1,64 → 1,11 | 32,79 → 33,30 |
| Volcanes | 679.111 → 481.925 | 742.750 → 488.925 | 3,73 → 4,35 | 0,92 → 0,79 | 33,24 → 33,17 |

| Bioma | Inicio hasta canvas (s) | RAM privada (MiB) | GPU dedicada (MiB) |
|---|---:|---:|---:|
| Gran Río | 5,475 → 5,444 | 2403 → 2427 | 868 → 863 |
| Desierto | 5,929 → 6,045 | 2077 → 2045 | 692 → 655 |
| Gran Cañón | 8,512 → 7,507 | 1857 → 1867 | 493 → 497 |
| Manglares | 7,505 → 6,463 | 3162 → 3116 | 1366 → 1370 |
| Volcanes | 5,446 → 5,466 | 2384 → 2388 | 846 → 834 |

Los veinte encuadres pasan de 673.382 a 557.044 triángulos de color de media (−17,3 %) y de 785.373 a 604.764 de sombra (−23,0 %). La GPU pasa de 4,22 a 4,38 ms en color y de 0,97 a 0,77 ms en sombra. El tiempo conjunto apenas cambia. Los envíos siguen cerca del límite de 30 Hz durante el giro. La mejora más clara es el menor volumen de geometría. La memoria y la carga varían por partida, así que estos datos no acreditan un ahorro uniforme de RAM o VRAM.

En Volcanes repetimos ambos recorridos porque el tiempo de color de la primera pareja subía pese al descenso de triángulos. La segunda pareja figura en `repeat` del JSON. El color pasó de 3,89 a 3,36 ms y la sombra de 1,21 a 0,66 ms. El giro pasó de 32,86 a 33,37 ms en p95. Se mantienen los resultados originales en la tabla. El cambio de signo aconseja evitar conclusiones de velocidad con una sola ejecución.

## Revisión del color de Desierto

Las tablas anteriores conservan la medición de la primera entrega. La revisión `desierto-gold` recupera tonos de arena dorada en el suelo, las sendas y las rocas pequeñas. Conserva la vegetación y el relieve. El comparador usa las cuatro capturas nuevas de WebGPU. En la vista baja, la misma zona de duna (x 780, y 581, 420 × 187 píxeles) dio un RGB medio de (211, 165, 61) en el original, (210, 143, 87) en la versión rojiza y (206, 161, 79) tras la corrección. La última toma registró 32,69 ms de intervalo p95 durante el giro y 4,73 ms de media de las medianas del pase de color. Una sola repetición no permite atribuir la variación de tiempos al cambio de paleta.

## Comprobaciones y reproducción

- Las sesiones `base` usan Sabana aprobada como punto de partida. Las capturas nuevas son de la segunda revisión en cuatro biomas y de la tercera en Gran Cañón. La tercera corrigió la distribución en las orillas de Gran Cañón y sirvió para la segunda medición de Volcanes. Se revisó Sabana como control. En la compilación final se construyó un centro de trabajo y se seleccionó antes y después de girar la cámara, con 600/600 PV en ambos casos.
- Compilación con Node 20 mediante `node tools/build-webgpu.mjs .cache/biomes3`. Pasaron 251 pruebas dirigidas en 15 archivos de terreno, agua, vegetación, visibilidad ambiental, residencia, materiales y ocupación. El comparador local cargó 40 capturas en 20 parejas y respondió al teclado.
- Para reproducir las mallas, usar Blender en modo sin interfaz sobre el directorio public original de `f2f2e5e1d`. Ejecutar `blender -b -t 2 -P tools/savanna-blades.py -- <public-original> <public-destino> <bioma>` con grand_river, desert, canyons, mangrove y volcanoes por separado. El binario antiguo de Gran Cañón queda en el archivo de control y se excluye del paquete distribuido.
- Se regeneró la visibilidad por vértice para los seis entornos con `tools/lighting/bake_native_prop_ao.py`, también en Sabana para que las huellas coincidan con su malla aprobada. Los pares visibility.bin y visibility.json se instalan en `public/content/lighting/global-ao` con el nombre de cada bioma y el campo binary apuntando al binario correspondiente.

Los resultados corresponden a una semilla y un equipo. El comparador permite juzgar el cambio visual en esos encuadres. El resto de combinaciones de culturas, semillas y equipos no se ha medido en esta prueba.
