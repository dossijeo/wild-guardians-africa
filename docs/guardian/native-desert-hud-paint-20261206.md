# Rasterización del HUD al continuar Desierto 259

Al continuar Desierto 259 se muestran los contadores y el guardián. Las trazas del recorrido completo localizaron un hueco de medio segundo en Draw durante un flush de rasterización de Edge. Este control sigue esa operación hasta el tile que la originó. Usa el mismo guardado, cámara y navegador headless, con WebGPU en la GTX 1660 y refresco de 30 Hz. [Recorrido completo](performance/native-desert-direct-center-cadence-20261206.json).

## Identidad de la superficie

Se cruzó el `raster_id` de `DoRasterCHROMIUM` con `raster_chromium_id` del cliente y el `RasterTask` que lo contiene. El árbol de capas CDP vincula su `layerId` con el nodo DOM. El ID de rasterización 17 tiene una coincidencia en la ventana examinada de cada referencia. La sombra del avatar se desactivó solo en la segunda apertura.

| Apertura | Paquete entre ambos dibujos | Mayor hueco de envío | Flush de rasterización | Tile cliente | Capa |
|---|---:|---:|---:|---|---|
| Juego ordinario | 77 | 577,359 ms | 456,287 ms | 56, fuente 966 | `#hud` |
| Sin sombra CSS del avatar | 81 | 592,151 ms | 521,702 ms | 55, fuente 969 | `#hud` |

En las dos aperturas, el cliente encoló el tile unos 395 ms antes del primero de esos dos dibujos. Medir solo el `Paint` contemporáneo habría señalado también el bocadillo del guardián. El flujo `GpuChannel::Flush` lleva el lote de peticiones del canal, que incluía trabajo de Draw. La identidad del tile sale del cruce de rasterización y capa.

Ocultar el HUD dejó un máximo de 212,141 ms y ocultar solo el guardián lo dejó en 252,573 ms. Esos dos cortes ocultaban presentación en el arnés. El piloto con los elementos visibles y sin reemplazar textos iguales dio 309,872 ms, con un flush de 269,522 ms.

## Cambio de producción

WebGL y WebGPU comparten la actualización de los contadores. El proyector guarda el último valor de origen por nodo para conservar las traducciones del observador de idioma. La barra de Despertar actualiza la geometría del progreso cuando cambia su fracción y solo escribe texto y valor accesible cuando cambia la cifra. El texto fijo conserva el nodo creado con el HUD. El historial y los cambios de selección siguen actualizando sus atributos.

La apertura con el código final confirmó el cuadro conjunto 61, los tres contadores visibles, el guardián inicializado en su Worker WebGPU y la carga de Despertar en 3 de 100, tanto en el texto como en el medidor accesible. Las 76 pruebas incluyen actualizaciones de valor, textos traducidos, sustitución de HUD y revelado del mundo.

El corte común abarca desde la primera presentación conjunta de Home18, Approach26 y el motor de portón hasta 15 números de paquete después. Cuenta todos los envíos del intervalo, incluidas las repeticiones. En el código final, el mayor hueco de ese corte fue de 327,187 ms. En la traza completa quedó otro de 497,754 ms entre dos envíos del paquete 76, con un flush de 480,702 ms. El ID de rasterización 17 vuelve a enlazar el flush con `#hud`, capa 55 y cuadro fuente 937. El cambio evita escrituras redundantes y todavía se observa la espera del navegador al pintar un tile que sí tiene trabajo. C4 sigue abierto.

Las seis trazas CDP informaron cero pérdidas. Los encabezados de la captura y los scripts de cruce se conservan en `.cache/desert-engaged-gate/moving-peer/scheduled-opening`. Los SHA-256 de las trazas de referencia y de la apertura del código final son, respectivamente, `b3a9761fb4c0a2ef2b16755ceda47ccb0b5d5f90d116e8425bf268cfcc92fd38`, `1792c0464764e02597b6a0ca7ddd1253c748a662c6e5bdaff79036ebf1713380` y `493ccb88fd48dde997b26fbd1d85c3af9e2a5695f38ba7ce4ae38fe3fc5aaa66`.

## Contraste de capas de composición

En un par adicional con el mismo guardado y el código de producción, una regla de diagnóstico `will-change: transform` promovió los tres indicadores, Menú, Acciones y Despertar a capas separadas. CDP comprobó que la capa `#hud` de 1024 × 768 pasó a no dibujar contenido. Ninguna de sus seis capas nuevas superó 203 píxeles de ancho ni 253 de alto.

| Apertura | Mayor hueco en la traza | Mayor hueco hasta 15 paquetes | Flush que coincide con el máximo completo | Tile de origen |
|---|---:|---:|---:|---|
| Producción | 622,909 ms | 622,909 ms | 467,725 ms | ID de rasterización 17, capa 55, `#hud` |
| Controles promovidos | 530,715 ms | 348,318 ms | 469,806 ms | ID de rasterización 20, capa 64, `#awakeningHud` de 203 × 78 |

El pico de la variante termina en el paquete 79, inmediatamente después del límite de 15 paquetes de su ventana. El tamaño de la capa disminuyó pero la espera del flush siguió cerca de 470 ms. La regla permanece en el arnés de diagnóstico. Ambas trazas son de Edge headless, con la GTX 1660, el HUD visible y cero pérdidas declaradas por CDP. Los SHA-256 son `8535cda61b344b378291e4e36fddf9c2aa2db34852ba61fe18116f3954173800` y `b05eaa345572924719862015515f4e9ec3ef5d0a9a909faae16d8654b73bf7af`.
