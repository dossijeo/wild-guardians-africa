# Wild Virtual Geometry en SDL3

El recorrido de cámara más denso bajó de 3,491 a 1,722 ms por cuadro de renderizado. La carga inicial del mundo subió de 233 a 364 ms y el máximo observado de memoria local de vídeo creció 10,65 MiB. Estos resultados justifican mantener la selección en GPU y abordar el coste de preparar y mantener las páginas.

## Comparación a 1920 × 1080

| Bioma | Objetos | Media (ms) | p95 (ms) | p99 (ms) | Máximo (ms) | VRAM local (MiB) | Carga (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 5507 | 3,491 → 1,722 | 4,126 → 2,358 | 4,214 → 2,499 | 4,511 → 2,967 | 455,50 → 466,15 | 233 → 364 |
| 1 | 2780 | 3,187 → 1,732 | 3,776 → 2,452 | 3,890 → 2,914 | 3,949 → 3,774 | 455,81 → 465,43 | 230 → 335 |
| 4 | 2383 | 2,057 → 1,032 | 2,511 → 1,547 | 2,693 → 1,952 | 5,694 → 5,420 | 444,56 → 452,78 | 205 → 371 |

[Resultados por tanda](geometry-orbit.csv). Las filas `before` corresponden a 5eb15abc6 y las `vg4` al renderer de 6a985861e. Para el bioma 0 se informa de la mediana de tres tandas y del peor pico. Los otros dos tienen una tanda por versión. Tiempos en ms, memorias en MiB. En el bioma 0 la mediana del tiempo de envío pasó de 0,570 a 0,624 ms. El coste agregado de CPU fluctuó entre tandas y no se ha demostrado una mejora en CPU.

## Protocolo

- GTX 1660, controlador 32.0.15.8129, D3D12, SDL 3.4.22, LLVM-MinGW 23.1.8 Release -O3. Renderizador del juego sobre destino RGBA8 fuera de pantalla con dos cuadros en vuelo. Sin presentación, límite de FPS ni avance de la simulación.
- Pueblo de 25 sectores por semilla del CSV, con granjero joven, granjera mayor, búfalo y león caminando. Para cada paso `i` de 0 a 359, ángulo `a = 2πi/360`, orientación `0,5 + a`, inclinación `0,50 + 0,28 cos(a)` y distancia `12 + 42 (1 − cos(a))`. Tiempo de animación `i/60` segundos.
- Tras 60 cuadros de calentamiento se miden 360. La media incluye el vaciado final de la cola. Los percentiles incluyen espera de la valla, actualización, grabación y envío. La espera depende del trabajo en vuelo y no permite inferir el tiempo GPU puro. El muestreo DXGI cada 30 cuadros puede omitir picos breves.
- Capturas fuera de la ventana de tiempos en los pasos 0, 55, 90, 135, 180, 270 y 359. Las 21 comparaciones dieron SSIM de luminancia por bloques de 8 × 8 entre 0,998106 y 1. En el peor caso, bioma 1 y paso 180, 903 píxeles de 2 073 600 cambiaron al menos 32 niveles en algún canal RGB. Se ven pequeñas diferencias en siluetas y texturas lejanas.

## Alcance

La [biblioteca](../geometry/README.md) sustituye el envío directo del terreno y las mallas instanciadas del mundo. Las sombras reutilizan los índices finos. Los actores deformables, efectos y agua conservan sus propios pases. En este renderer SDL3 las entradas WGL aportaban la malla base. Los selectores históricos del cliente web pertenecen a otro ejecutable.

Los 12 paquetes WVG1 ocupan 21 084 168 bytes. Los necesarios para el mundo activo permanecen residentes. El empaquetador admite presupuestos parciales y conserva las raíces. Queda implementar el intercambio de páginas en marcha y medirlo durante partidas antes de atribuirle ahorros de memoria o mejoras de fluidez de extremo a extremo.

El selector se ejecutó en D3D12 y Vulkan. La comparación de 31 capturas adicionales del mundo a 640 × 360 cubrió los seis biomas, día, noche, rotación, cielo y fluidos, con SSIM mínimo de 0,999480. La generación de los formatos Metal y WebGPU se verificó en compilación. Queda probar esos dispositivos.
