# Estado de Wild Runtime · 21 de diciembre de 2026

**Fase 11 en curso, componentes de 12 en pruebas.** Recursos y reglas del checkout web local en a02cca3c3 con cambios locales preexistentes. No publicar la compilación como candidata limpia.

- Windows Release D3D12, 22/22 CTest. El reloj independiente, el panel y el reproductor de voz se prueban por separado. El cliente aún no los usa durante la partida.
- Sesión de día 1 con dos trabajadores y guardado confirmado. La lectura y decodificación de paquetes ya ocurren en segundo plano. La ventana dedicó 135,66 ms a cargar el mundo frente a 241,37 ms en la pasada anterior. Misma primera imagen de prueba en seis biomas. [Mediciones y recorrido](PERFORMANCE.md).
- La build convierte 40 voces únicas ES/EN, incluidas las dos variantes posteriores a la incursión, con comprobación del hash de origen. El índice y los 40 WAV ocupan 32 601 265 bytes. Falta conectar la reproducción y comprobarla con altavoces.
- El adaptador admite el tutorial por petición explícita. Pruebas ES/EN de inicio y descarte obsoleto o aceptado. Falta conectar el HUD y el perfil y manejar la pausa de guía sin detener la sesión. [Contrato de sesión, tutorial y audio](CONTRACTS.md).

**Siguiente lote.** Integrar tutorial, perfil y voz de forma opcional. Acotar las transferencias por fotograma. Quedan la instrumentación GPU y el desacoplamiento efectivo del reloj.

[Arquitectura](ARCHITECTURE.md) · [Plan completo](MIGRATION.md) · [Relevo automático](RELEVO.md) · [Diferencias visuales](../PARIDAD.md)
