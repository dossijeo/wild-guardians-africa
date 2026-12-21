# Estado de Wild Runtime · 21 de diciembre de 2026

**Fase 11 iniciada.** Base nativa e275b726d. Recursos y reglas del checkout web local en a02cca3c3 con cambios locales preexistentes. No publicar la compilación como candidata limpia.

- Windows Release D3D12, 18/18 CTest. Incluye anillo y CSV, resumen de tiempos, inventario del tutorial, entorno, jardín, controles, campaña y defensa.
- Sesión de día 1 con dos trabajadores y guardado confirmado. El mayor intervalo de la prueba fue de 251,35 ms durante la carga. [Mediciones y recorrido](PERFORMANCE.md).
- Las 20 lecturas del catálogo, incluida la variante posterior a incursión, tienen 40 voces únicas ES/EN. La auditoría comprueba texto, idioma, correspondencia y archivo. En una pasada adicional FFmpeg decodificó los 40 audios. No se han conectado aún al juego ni comprobado con altavoces.
- El tutorial sigue fuera del adaptador de campaña. Hoy una pausa distinta de contratación puede dejar la partida detenida. [Contrato de sesión, tutorial y audio](CONTRACTS.md).

**Siguiente lote.** Separar los tiempos de carga de paquetes, creación de recursos y transferencias. Medir presentación y latencia de sesión, después independizar el reloj. En paralelo, exponer los mensajes y pausas del tutorial confirmado antes de activar la voz. Asegurar que un fallo de audio no afecte a la campaña.

[Arquitectura](ARCHITECTURE.md) · [Plan completo](MIGRATION.md) · [Relevo automático](RELEVO.md) · [Diferencias visuales](../PARIDAD.md)
