# Estado de Wild Runtime · 21 de diciembre de 2026

**Fase 11 en curso, componentes de 12 en pruebas.** Recursos y reglas del checkout web local en a02cca3c3 con cambios locales preexistentes. No publicar la compilación como candidata limpia.

- Windows Release D3D12, 20/20 CTest. Incluye el reloj y el estado de voz probados por separado. Ambos siguen sin conectar al cliente.
- Sesión de día 1 con dos trabajadores y guardado confirmado. El mayor intervalo de la prueba fue de 251,35 ms durante la carga. [Mediciones y recorrido](PERFORMANCE.md).
- La build convierte 40 voces únicas ES/EN, incluidas las dos variantes posteriores a la incursión, con comprobación del hash de origen. El índice y los 40 WAV ocupan 32 601 265 bytes. Falta conectar la reproducción y comprobarla con altavoces.
- El tutorial sigue fuera del adaptador de campaña. Hoy una pausa distinta de contratación puede dejar la partida detenida. [Contrato de sesión, tutorial y audio](CONTRACTS.md).

**Siguiente lote.** Sacar del hilo de ventana la preparación de datos del mundo. En paralelo, contrastar el protocolo de tutorial real, panel y reproducción bajo demanda. Quedan la instrumentación GPU y el desacoplamiento efectivo del reloj.

[Arquitectura](ARCHITECTURE.md) · [Plan completo](MIGRATION.md) · [Relevo automático](RELEVO.md) · [Diferencias visuales](../PARIDAD.md)
