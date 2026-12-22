# Entregas de Wild Runtime

La migración incluye el juego completo. El tutorial y el sonido forman parte de la entrega jugable. La instrumentación y la cobertura de catálogo por sí solas no bastan.

| Orden | Responsable inicial | Resultado verificable |
| --- | --- | --- |
| 11 · Medición | Astra, Terra 3 y 4 | Tiempos de sesión real. Ampliar a primera incursión, espera de GPU, memoria y reloj. |
| 12 · Sesión | Terra 1 y Astra | Avance independiente, órdenes y guardados equivalentes con render normal, lento o ausente. |
| 12C · Movimiento nativo | Equipo | Wild Physics a paso fijo, Wild Animation C++17 y memoria compartida por vistas. Comparar poses con los modelos reales. Medir asignaciones, latencia y cadencia sin transportar huesos por JS. |
| 12D · Pipelines | Terra 3 y Astra | Compilar shaders fuera de la partida. Medir el primer uso y la retirada de recursos con la GPU en vuelo. |
| 12A · Tutorial | Terra 1 y 4 | Introducción, guía de herramientas, contratación, recordatorios, pausa reversible, omisión permitida y continuación ES/EN. |
| 12B · Audio | Terra 2 | Voces y subtítulos sincronizados, interrupciones, efectos de juego, entorno, música, mezcla y volumen. Verificar sin dispositivo y con salida física. |
| 13 · Texturas | Terra 2 | Compresión adecuada por material y mipmaps preparados. Comparar memoria, tiempos y arte original. |
| 14 · Residencia | Terra 3 | Presupuesto de transferencias y retirada segura. El jardín sigue interactivo al entrar al mundo. |
| 15 · Visibilidad | Terra 3 | Sectores, niveles de detalle, descarte, resolución independiente y HUD legible. |
| 16 · Efectos | Terra 2 y 3 | Portones, daños, ruinas, cultivos, gestos y recuperación, efectos del guardián, materiales y laboratorios. Conservar lo que funciona visualmente. |
| 17 · Campaña | Terra 1 y 4 | Eventos, final de partida, guardado y recuperación, accesibilidad y recorrido integral con tutorial y sonido. |
| 18 · Dependencias | Astra | Conectar el núcleo C++ en paralelo y contrastar el conjunto con la referencia Wild Actors antes de retirar dependencias. Evaluar requisitos de Android por separado. |
| 19 · Validación | Equipo | Comparación de memoria y cadencia, ciclos de entrada y salida y campaña continua de 100 noches con una candidata estable. |

## Trabajo con cuota limitada

Leer primero STATUS y solo el contrato necesario. Un responsable por archivo, una entrega revisable con prueba corta y una comunicación al cerrar. Astra integra y valida Windows en serie. Reutilizar la misma traza para los análisis. Abrir logs largos solo para localizar una discrepancia. Mantener la campaña larga y la publicación separadas de los ensayos de desarrollo.
