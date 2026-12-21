# Estado de Wild Runtime · 21 de diciembre de 2026

**Fase 11 en curso, componentes de 12 en pruebas.** Recursos y reglas del checkout web local en a02cca3c3 con cambios locales preexistentes. No publicar la compilación como candidata limpia.

- Windows Release D3D12, 26/26 CTest. El reloj independiente y el planificador de transferencias siguen aislados.
- Sesión de día 1 con dos trabajadores y guardado confirmado. La lectura y decodificación de paquetes ya ocurren en segundo plano. La ventana dedicó 135,66 ms a cargar el mundo frente a 241,37 ms en la pasada anterior. Misma primera imagen de prueba en seis biomas. [Mediciones y recorrido](PERFORMANCE.md).
- La build convierte 40 voces únicas ES/EN, incluidas las dos variantes posteriores a la incursión, con comprobación del hash de origen. El índice y los 40 WAV ocupan 32 601 265 bytes. Reproducción bajo demanda mediante SDL. Falta comprobarla con altavoces.
- Tutorial opcional con WG_NATIVE_TUTORIAL=1. Sesión D3D12 en español con audio simulado, introducción, centro, siembra, una solicitud de voz de contratación interrumpida al confirmar, y explicación del trabajo. El motor reabrió la copia en basic.work con dos trabajadores y el mismo reloj (20,933 s). La prueba de reanudación no pasó por el menú. Pruebas de protocolo de contratación en ambos idiomas. [Contrato de sesión, tutorial y audio](CONTRACTS.md).

**Siguiente lote.** Completar omisión autorizada y guía visual del guardián. Conectar transferencias por lotes y verificar su retirada segura. Quedan la instrumentación GPU y el desacoplamiento efectivo del reloj.

[Arquitectura](ARCHITECTURE.md) · [Plan completo](MIGRATION.md) · [Relevo automático](RELEVO.md) · [Diferencias visuales](../PARIDAD.md)
