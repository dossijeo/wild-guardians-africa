# Wild Guardians Africa · Beta 0.2.0

![Wild Guardians Africa](google-play/destacado.png)

Elige la plataforma y abre su guía. Gabriel controla la publicación en las tiendas y la apertura de la prueba cerrada.

| Destino | Material |
|---|---|
| Windows x64 | [Instalador, alternativa portátil y verificación](windows/README.md) |
| itch.io | [Subida y configuración](itch-io/README.md) · [Textos ES/EN](itch-io/textos.md) · [Portada](itch-io/portada.png) · [3 capturas ES](itch-io/capturas/es/README.md) · [9 capturas EN](itch-io/capturas/README.md) |
| Google Play | [Preparación de la prueba cerrada](google-play/README.md) · [Ficha ES/EN y notas](google-play/textos.md) · [Icono](google-play/icono-512.png) · [Destacado](google-play/destacado.png) · [6 capturas del Pixel](google-play/capturas/README.md) |
| Participantes | [Invitación, acceso, recorridos y plantilla para incidencias](testers/README.md) |
| Desarrollo | [Compilación y firma](compilacion.md) · [Pruebas, rendimiento y limitaciones](validacion.md) |

## Descargas de la beta

Consulta el [índice actualizado en GitHub](https://github.com/dossijeo/wild-guardians-africa/blob/main/beta/README.md) para ver los enlaces de la candidata validada. Si estás leyendo una copia local de esta guía, los archivos de la ficha están en las carpetas `itch-io` y `google-play`. Para la invitación y el formulario de incidencias, abre `testers/README.md`.

Los paquetes se generan desde la misma revisión de `main` en la ejecución manual de [Beta packages](https://github.com/dossijeo/wild-guardians-africa/actions/workflows/beta.yml). Inicia sesión en GitHub para descargar los artefactos de Actions. Se conservan 30 días. Las guías y las imágenes de esta carpeta siguen disponibles después de ese plazo. Las instrucciones para volver a generar los paquetes están en [Compilación y firma](compilacion.md).

| Archivo | Uso |
|---|---|
| `Wild-Guardians-Africa-0.2.0-Windows-x64-Setup.exe` | Instalar en Windows |
| `Wild-Guardians-Africa-Windows-x64.zip` | Ejecutar la versión portátil una vez extraída |
| `Wild-Guardians-Africa-WebGPU.zip` | Subir intacto a itch.io como juego HTML |
| `Wild-Guardians-Africa-0.2.0-3.aab` | Subir el paquete firmado al canal de prueba cerrada |
| `Wild-Guardians-Africa-Fichas.zip` | Preparar las fichas y la invitación. Incluye las 18 capturas, el icono, la portada, el gráfico destacado y los textos |

## Límites que conviene conocer

- **Windows.** El instalador es por usuario. El editor todavía no dispone de firma Authenticode en esta compilación. Puede aparecer una advertencia de reputación al descargar.
- **Web.** Hace falta WebGPU. La reanudación depende del almacenamiento del navegador. La prueba local del ZIP no sustituye a la comprobación en la página de itch.io.
- **Android.** La primera apertura de contenido puede requerir red. El porcentaje de rendimiento que figura en la opción de resolución procede del Zenfone 9. En Pixel 10a medimos mejoras inferiores. El rendimiento varía según escena, carga y temperatura.
