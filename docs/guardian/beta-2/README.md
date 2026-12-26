# Wild Guardians Africa · Beta 2 · Fluidez y memoria

Propuesta para escritorio a partir de la [Beta 1](../BETA-1-20261219.md), revisión `e0ae0462a`. A6 permanece cerrado. El trabajo empieza en el perfil `npm run build:webgpu`. Esta entrega es de planificación e inventario. Los objetivos numéricos son propuestas para contrastar con la primera medición.

## Decisión de partida

Atacar en paralelo las interrupciones al jugar y la memoria retenida. Elegir los modelos y texturas que se optimizarán según el coste acumulado de dibujarlos y el detalle que se aprecia en la cámara del jugador. Mantener el primer plano, las animaciones, el tono de las casas, la lectura de ataques y la continuidad de las partidas. No trasladar el trabajo a una pantalla de carga más larga.

## Prioridad de juego · respuesta de la cámara

Medir primero el arrastre continuo con inversión de sentido, el desplazamiento y el zoom al entrar y con la partida estable. Usar una partida normal, sin piloto ni grabación de pantalla. Registrar por separado la entrada, la pose publicada y la que usa Draw. Contar cuánto tarda en reaccionar, cuánto se congela la pose mientras continúa el gesto y qué ocurre al soltar. Distinguir la amortiguación normal, las pausas y los límites del terreno.

Comparar los mismos gestos antes y después, con la misma calidad y frecuencia de pantalla. Comprobar que el movimiento sigue al jugador sin saltos, huecos en la escena ni desajustes al seleccionar. Mantener el avance de la simulación independiente. La media de FPS por sí sola no acredita una cámara fluida.

### Primera corrección · 19 de diciembre

OrbitControls aplicaba solo el 5 % del desplazamiento pendiente en cada actualización. Además, Draw podía quedarse en una pose anterior al salir del volumen preparado mientras llegaba la siguiente lista de objetos. La nueva configuración aplica el 40 % y prepara con 30° de margen en vez de 12°. El campo de visión del jugador y la validación del volumen permanecen iguales. Ampliar el margen solo al detectar rotación dejó 11 rechazos al empezar desde reposo, porque la lista anterior ya estaba en uso.

Dos pasadas instrumentadas de la misma base Beta 1, con los valores sustituidos en memoria. Edge 159, NVIDIA Turing, 1280 × 800, escritorio a 30 Hz, calidad media, Sabana, semilla 1797673238643. Tutorial omitido desde el perfil de prueba, sin pausas, piloto ni grabación. Una pasada por configuración. Las cifras miden el envío de Draw, sin incluir la presentación física del monitor.

| Medida | Entrada anterior | Entrada nueva | Tras 30 s anterior | Tras 30 s nueva |
|---|---:|---:|---:|---:|
| Invertir el giro hasta observar retroceso | 313 ms | 20 ms | 384 ms | 46 ms |
| Ángulo pendiente 100 ms después de soltar | 11,97° | 0,22° | 11,97° | 0,22° |
| Muestras de cámara rechazadas en 10 s | 0 | 0 | 32 | 0 |
| Tiempo entre envíos, p95 | 34,63 ms | 34,38 ms | 35,70 ms | 36,03 ms |
| Escrituras de búfer por envío, mediana | 81 | 83 | 180 | 221 |

Para repetir, arrastrar con el botón derecho desde (560, 420) hasta (710, 420) y volver, con 30 movimientos de 5 px por sentido y 40 ms de espera entre eventos. Soltar, esperar 800 ms, desplazar con el izquierdo 100 px en 25 pasos y probar cinco impulsos de rueda. Repetir a los 30 s. La inversión se mide desde el primer evento en sentido contrario hasta el primer envío con retroceso de más de 0,09° respecto al giro máximo, calculado con el ojo y el centro de órbita. Durante el giro anterior estable, 12 envíos usaron la cámara grabada sin publicar su matriz en la sonda. Se excluyeron del cálculo angular, conservando los rechazos.

El margen mayor puede subir el coste de renderizado. En el tramo estable el p95 de trabajo de Draw pasó de 6,86 a 6,85 ms. Los resultados no garantizan la misma respuesta en equipos más lentos o giros más rápidos. Pruebas de regresión de [arrastre](../../../tests/terrain-camera-response.test.js) y [cobertura](../../../tests/remote-camera-envelope.test.js).

## Evidencia y límites

| Señal medida | Lectura útil para Beta 2 |
|---|---|
| [A6, pasadas 55 y 56](../performance/a6-campaign-20261219/README.md). De 14 intervalos de Draw superiores a 100 ms, 13 cayeron en los primeros 3 s tras entrar a jugar. Solo 3 coincidieron con preparación. | Separar arranque y juego estable. En la 56 hubo 94,36 FPS de Draw de media y un máximo de 180,92 ms entre envíos. La 55 tuvo carga de CPU externa. |
| Beta 1, dos perfiles con huecos cercanos a 320 ms y poca actividad de Draw. | Confirmar primero si la imagen se congeló. Un intervalo entre envíos puede incluir esperas del navegador. La optimización propuesta de resolución de recursos quedó descartada por falta de mejora. |
| [Muestra 44 del mundo](../performance/a6-campaign-20261219/worker-world.json). Días 1 y 28, de 218 a 3.181 geometrías registradas, de 16,1 a 154,8 MiB en arrays y de 57 a 566 MiB de heap del Worker. | Primera pista para la RAM. Distinguir crecimiento del mundo, cachés y objetos que sobreviven a su uso. El heap de un Worker solo cubre parte del proceso. |
| [Campaña larga y reinicios](../performance/a6-campaign-20261219/README.md). Memoria dedicada del proceso GPU de Edge de 2.872 a 4.203 MiB entre los días 45 y 73. Después osciló entre 4.107 y 4.239 MiB. Dos salidas cortas a menú bajaron a 206 y 212 MiB. | Medir RAM y VRAM por separado. Estas cifras incluyen reservas del navegador. Por sí solas no demuestran una fuga. |

## 1. Medir una base comparable

Usar Edge con perfil aislado, GTX 1660 de referencia, 1280×800 y calidad fija. Registrar versión, controlador, refresco, límite de FPS, revisión y estado de caché. Tomar tres repeticiones por variante en orden alterno. Reservar la GPU en exclusiva y evitar compilaciones concurrentes. Si el resultado queda dentro de la variabilidad, repetir solo ese contraste o descartar el cambio.

| Recorrido | Qué se registra |
|---|---|
| Sabana, semilla de referencia `1797673238643`. Nueva partida en frío y entrada posterior con caché caliente. | Tiempo hasta control útil, primeros 3 s, de 3 a 30 s y juego estable por separado. Construir, plantar, contratar y girar la cámara. |
| Gran Río y Manglares. Ida y vuelta entre poblado, ribera y vegetación, con zoom y cambio de región. | Primer uso de un recurso, niveles de detalle, sombras, agua, memoria al visitar y al volver por tercera vez al mismo lugar. |
| Partida avanzada con varios trabajadores, defensas e incursión. Ataque del guardián y despertar. | Acción simultánea, picos tardíos y memoria máxima. Reanudar desde el mismo guardado y volver a menú tres veces. |

Medir fluidez a reloj normal. Usar aceleración solo para envejecimiento y buscar estados caros. Comparar después esos estados a velocidad normal. Guardar recuentos y una ventana breve alrededor de los peores eventos. Descartar capturas con pérdida de eventos. Aprovechar el [arnés de campaña](../../../tools/guardian/audit-webgpu-campaign.mjs), el [análisis de fotogramas](../../../tools/guardian/webgpu-campaign-frames.mjs) y el [censo de recursos de Draw](../../../tools/guardian/webgpu-campaign-memory.mjs).

## 2. Resolver las interrupciones

1. Registrar el tiempo entre imágenes presentadas cuando haya datos del compositor y, aparte, entre envíos de Draw. Correlacionar cada pico con la entrada, avance lógico, recepción del estado, preparación, compilación, subida, recolección de basura y cola GPU. Si falta señal de presentación, etiquetar la medida como aproximada. No atribuir el tiempo de una devolución de cola al coste de un shader.
2. Contar intervalos superiores a 33,3, 50 y 100 ms por minuto, máximo y percentiles 50, 95 y 99. Investigar primero el evento visible que acumule más tiempo perdido. Repetirlo cambiando una sola causa. Comprobar también la latencia al mover la cámara.
3. Si domina la preparación, anticipar solo recursos próximos al uso. Priorizar lo visible, agrupar solicitudes repetidas y repartir las subidas según el margen disponible. Conservar la representación anterior válida o una versión ligera hasta que esté lista la nueva. Cancelar el trabajo obsoleto. Si domina una espera sin trabajo GPU, localizar qué impide el siguiente envío antes de tocar los modelos.
4. Draw toma el estado y reloj vigentes. La simulación sigue avanzando sin esperar al renderizador. No repetir efectos al recuperar el dibujo ni introducir confirmaciones por cada acción.

## 3. Reducir RAM y VRAM

Medir al entrar en menú, al tener control, al cabo de 30 s, en máxima ocupación, al volver a una zona visitada y 10 y 60 s después de salir. Tomar como referencia el navegador aislado antes de cargar el juego.

| Presupuesto | Cómo contabilizarlo | Primer experimento |
|---|---|---|
| RAM del sistema | Conjunto de trabajo privado por proceso de Edge y memoria privada comprometida por separado. Heap por Worker, capacidad de WASM y buffers compartidos identificados una sola vez para explicar el total. | Localizar el mayor propietario de memoria retenida. Buscar copias de mallas por región, datos comprimidos más decodificados, arrays temporales, historial de rutas y recursos de biomas abandonados. |
| VRAM | Memoria dedicada y compartida del proceso GPU, junto con un inventario por textura, geometría, banco de poses, sombras y superficies intermedias. Separar capacidad reservada de uso efectivo. | Comparar recursos creados, vivos y retirados tras cada giro y regreso. Revisar buffers de actores y rutas, bancos de animaciones y duplicación durante sustituciones. |

No sumar inventario lógico, heap, RAM de proceso y VRAM. Probar primero compartir datos inmutables, liberar referencias que ya no tienen dueño y reutilizar buffers temporales con límites. Si se reduce una caché, repetir la vuelta de cámara para detectar recargas y tirones. Conservar datos necesarios para selección, restauración y pérdida de dispositivo.

## 4. Ajustar los modelos a su tamaño en pantalla

El [inventario de 196 modelos y piezas](modelos-beta1.csv) permite elegir por dónde empezar. Las columnas indican triángulos por ejemplar disponibles en los catálogos. La prueba decisiva es qué se dibuja durante el recorrido.

| Candidato | Base | Otras versiones disponibles | Qué probar primero |
|---|---:|---:|---|
| Sabana · Matorral denso | 12.165 | 7.856 / 2.619 | Cuántos se ven simultáneamente y cuánto cuestan sus sombras. |
| Sabana · Arbusto espinoso | 11.072 | 7.097 / 2.097 | Pasar antes al nivel intermedio si la silueta se mantiene. |
| Sabana · Macollas de hierba | 6.411 | 2.262 / 491 | Medir también las capas de hojas que se pintan sobre los mismos píxeles. |
| Gran Río · Helechos y hojas anchas | 6.587 | 3.424 / 1.319 | Verificar la transición al acercar y alejar la cámara en la ribera. |
| Poblado suajili · Lonja abierta | 33.663 | Sin variante en ese catálogo | Comparar su coste acumulado con el de la vegetación repetida. |
| Zarzas intactas | 7.879 | Daño y ruina son otros estados | Probar una línea de muralla larga. Preservar el hueco del portón y las transiciones. |
| Trabajadores, cuatro perfiles | 48.965–57.931 | 1.835–1.986 | Confirmar qué malla se usa en color y sombra. Revisar marcha, herramientas y caras antes de crear otro nivel. |

Para cada modelo registrar apariciones, instancias enviadas por nivel y pase, altura proyectada en píxeles, triángulos, memoria única y tiempo de GPU de la familia. Una malla compartida se cuenta una vez en memoria y tantas veces como se dibuje en el coste geométrico. Separar color y sombras. Por ejemplo, 20 matorrales en nivel medio sumarían 157.120 triángulos por pase y en el ligero 52.380. Es una hipótesis de coste, no un recuento de la escena.

Revisar la [selección de niveles por distancia](../../../src/rendering/lod-source.js) y su [aplicación por grupos](../../../src/rendering/webgpu-biome-props.js). Primero comparar las variantes existentes a igual tamaño aparente. Si la distancia resulta insuficiente, adaptar la regla común con tamaño proyectado, campo de visión y resolución. Evitar saltos repetidos al cruzar el umbral. Crear mallas nuevas solo para los modelos cuyo coste siga siendo alto. Validar en movimiento los contornos, las UV, los pesos, las sombras, la selección y la transición a impostores.

## 5. Dimensionar las texturas por su uso

El [inventario de 158 texturas BC7 del mundo](texturas-beta1.csv) suma 391.192.528 bytes de archivos KTX2. De ellas, 39 son de 2048 × 2048 y ocupan 208 MiB de datos de imagen con sus niveles. El paquete contiene recursos de varias regiones. Solo las texturas cargadas contribuyen a la residencia de una partida.

- **Primer ensayo.** De esas 39, hay seis normales y cinco mapas de metalicidad y rugosidad de atlas de bioma. Comparar primero una copia a 1024² del mapa de material menos perceptible de una región activa. Si se ve bien, probar después la normal por separado con luz rasante. Reducir de 2048² a 1024² ahorra 4 MiB por textura BC7 con todos sus niveles. Seis normales y cinco mapas de material darían un máximo teórico de 44 MiB en el conjunto del paquete. El ahorro simultáneo en partida se mide aparte.
- **Segundo ensayo.** Revisar 13 mapas de primer plano, seis atlas base de bioma, cinco colores de poblados, un atlas de murallas y tres mapas de cultivos y guardián. Conservar la corteza HD cercana y el detalle de rostros. Medir el nivel realmente muestreado y la porción de UV ocupada por cada modelo. Un atlas compartido de 2048² puede dedicar solo una pequeña región a un objeto.
- **Efectos.** El atlas de VFX es de 4096 × 2048. Comparar el tamaño de cada fotograma con su proyección máxima antes de tocarlo. Revisar partículas, filamentos, hechizos y despertares de día y de noche.
- **Formato.** Mantener BC7 y la descompresión de la misma fuente en equipos sin soporte. Verificar el formato final en GPU, los niveles cargados y el canal de color correcto. Evitar duplicar archivos WebP o cargar de antemano todos los biomas.

### Cómo se obtuvo el inventario

Lectura de la carpeta `content` del paquete local de Beta 1. Para las 120 entradas de `biome-*.json` se dividió por tres el número de índices de cada nivel. Las 46 unidades de `villages.json` usan `count / 3` y las 20 piezas de `walls.json` usan `i.bankLength / 6` por sus índices de 16 bits. Los diez registros de `character-lod/*.json` declaran los recuentos original y reducido. Una celda vacía indica que el catálogo consultado no aporta ese dato.

En `ktx2-native/world/index.json` se cruzaron los mapas y las texturas de cultivos y guardián con sus KTX2 por SHA-256. Se leyeron dimensiones, formato y directorio de niveles. La columna de referencia identifica el origen lógico, incluso si termina en WebP. Quedan fuera de estos dos censos los modelos sin esas fichas, el terreno generado, otros bancos, las texturas de previsualización y las superficies creadas en ejecución. Se medirán si aparecen en los recorridos.

## Equipo y orden de trabajo

| Responsable | Primera entrega | Segunda entrega |
|---|---|---|
| Terra 1 · RAM y simulación | Medir procesos, Workers, WASM y retención tras volver a zonas visitadas. | Corregir el mayor coste reproducido y repetir guardado, reanudación y salida. |
| Terra 2 · Geometría | Clasificar la geometría por coste acumulado, tamaño en pantalla y pase. | Probar niveles existentes y entregar comparación en movimiento del grupo con mayor impacto. |
| Terra 3 · Fluidez | Aislar el peor pico visible de arranque y el peor tardío. Dar al equipo una medición común de tiempos. | Corregir la causa dominante y verificar que no aumenta el tiempo hasta jugar. |
| Terra 4 · Texturas y VRAM | Clasificar recursos residentes por dueño y uso de niveles. Identificar duplicados y reservas excesivas. | Probar un ajuste de memoria y un mapa de material con comparación visual. |
| Astra · Integración | Fijar base, recorridos y orden de GPU. Revisar solo bloqueos y resultados completos. | Integrar por separado, repetir los recorridos con el conjunto y emitir el informe final. |

Trabajo en copias privadas y objetivos acotados. Una sola medición física a la vez. Sin otras compilaciones durante las medidas. Reutilizar los cuatro hilos y las reservas existentes al iniciar la fase. Conservar resúmenes pequeños y limpiar los temporales propios. Si dos cambios afectan al mismo recurso, probarlos por separado antes de combinarlos.

## Criterios de decisión propuestos

| Área | Meta inicial para la comparación con Beta 1 |
|---|---|
| Fluidez | Eliminar los parones visibles reproducibles de más de 100 ms en juego estable. Reducir al menos a la mitad los de entrada si se reproducen. Buscar p99 por debajo de 33,3 ms en juego normal a 60 Hz. |
| RAM | Reducir un 15 % el pico de RAM privada residente atribuible a la partida avanzada. Comprobar que al repetir el mismo recorrido y volver al menú no crece de forma sostenida por recursos ya retirados. |
| VRAM | Buscar un 15 % menos en el pico medido del proceso GPU con carga comparable. Explicar por separado los bytes que dejan de estar vivos en WebGPU. |
| Modelos y texturas | En cada familia elegida, buscar un 25 % menos de triángulos enviados o bytes residentes y demostrar una ganancia de tiempo o memoria sin pérdida visible en uso normal. |

Son metas para orientar el trabajo, revisables con la base medida. No forzar degradaciones para cumplir un porcentaje. Aceptar cambios que superen la variación normal de la prueba, mantengan el tiempo hasta jugar y no empeoren otros recorridos. Registrar antes y después, coste de carga, capturas y límites. Cerrar al resolver los problemas de mayor impacto comprobados. El límite de distribución de itch.io sigue separado de esta fase.
