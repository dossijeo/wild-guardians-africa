# Estado de Wild Runtime · 21 de diciembre de 2026

**Fase 11 en curso, componentes de 12 en pruebas.** Recursos y reglas del checkout web local en a02cca3c3 con cambios locales preexistentes. No publicar la compilación como candidata limpia.

- Windows Release D3D12, 33/33 CTest. El reloj independiente y el planificador de transferencias siguen aislados.
- Sesión de día 1 con dos trabajadores y guardado confirmado. La lectura y decodificación de paquetes ya ocurren en segundo plano. La ventana dedicó 135,66 ms a cargar el mundo frente a 241,37 ms en la pasada anterior. Misma primera imagen de prueba en seis biomas. [Mediciones y recorrido](PERFORMANCE.md).
- La build convierte 40 voces únicas ES/EN, incluidas las dos variantes posteriores a la incursión, con comprobación del hash de origen. El índice y los 40 WAV ocupan 32 601 265 bytes. Reproducción bajo demanda mediante SDL. La presentación recibe la identidad de la voz y una estimación del tiempo activo, limitada a la duración del PCM. La prueba SDL con salida simulada cubre carga, pausa, reanudación, cambio de idioma e interrupción. Falta comprobar la salida física.
- Tutorial opcional con WG_NATIVE_TUTORIAL=1. Sesión D3D12 en español con audio simulado, introducción, centro, siembra, una solicitud de voz de contratación interrumpida al confirmar, y explicación del trabajo. El motor reabrió la copia en basic.work con dos trabajadores y el mismo reloj (22,922 s). La prueba de reanudación no pasó por el menú. Pruebas de protocolo de contratación en ambos idiomas. [Contrato de sesión, tutorial y audio](CONTRACTS.md).
- Guardián 3D animado a la izquierda del texto, avance desde el mensaje y reproductor en la esquina inferior derecha. Revisión a 1280×720, 740×360 y 390×844. El guardián vuela y señala el primer centro y la siembra con su propio brazo. Vórtice luminoso también en el retrato y hechizos. Prueba de GPU de los dos lados, del vórtice y del retiro del modelo. Ocho poses contrastadas con el mezclador web y pointGuardian, diferencia máxima por elemento inferior a 0,000001 en los cuadros muestreados.
- Sesión corta de 868 cuadros de mundo a 1280×720 con guía, p95 de 33,96 ms y máximo de 43,70 ms. Durante la carga hubo seis cuadros por encima de 50 ms, máximo de 150,73 ms. No acredita una mejora general de rendimiento.
- Prueba aislada D3D12 de transferencias por lotes, lectura exacta de búfer y textura, cancelación y retirada de 19 lotes. Sigue activa la subida habitual al cargar el mundo.

**Siguiente lote.** Confirmar desde el motor el intervalo consumido en cada avance, conectar los gestos al audio y llevar la carga por lotes al mundo. Falta validar la visibilidad de la guía entre obstáculos y en otros poblados. Quedan la instrumentación GPU y el desacoplamiento efectivo del reloj.

[Arquitectura](ARCHITECTURE.md) · [Plan completo](MIGRATION.md) · [Relevo automático](RELEVO.md) · [Diferencias visuales](../PARIDAD.md)
