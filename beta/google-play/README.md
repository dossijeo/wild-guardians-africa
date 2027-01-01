# Google Play · Primera prueba cerrada

[Descargas](../README.md) · [Ficha y notas listas para copiar](textos.md) · [Galería del teléfono en ES y EN](capturas/README.md) · [Invitación y guía de prueba](../testers/README.md)

![Gráfico destacado](destacado.png)

[Descargar gráfico de 1024 × 500](destacado.png) · [Descargar icono de 512 × 512](icono-512.png)

## Preparar el juego en Play Console

1. En la cuenta de desarrollador, crea el juego **Wild Guardians Africa** y selecciona el idioma principal. Revisa antes de confirmar la categoría, el precio y los territorios. El identificador de esta primera entrega es `com.wildguardians.africa`.
2. En la ficha principal, pega la descripción breve y la completa del mismo idioma. Añade el [icono de tienda](icono-512.png), el gráfico destacado y las capturas reales de Android. No uses las imágenes web como capturas del teléfono. [Requisitos de recursos de Play](https://support.google.com/googleplay/android-developer/answer/9866151?hl=es).
3. Completa las declaraciones que muestre la consola, incluidas las de privacidad, seguridad de los datos, clasificación, público, publicidad y acceso a la aplicación. Revisa también el comportamiento de las bibliotecas y los servicios que utilice la versión enviada. La política y el contacto deben corresponder al editor real.
4. Selecciona **Pruebas → Prueba cerrada**. Crea o elige el canal y configura países, lista de testers o grupo y correo o URL para comentarios. Mantén las cuentas y direcciones de los testers fuera de GitHub.

## Crear la versión

Usa únicamente el artefacto **Wild-Guardians-Africa-0.2.0-10.aab** del trabajo de firma, con código de versión **10**. El paquete intermedio `unsigned-android` es para la compilación. No se sube a la tienda. Antes de enviar una actualización, aumenta el código de versión.

- Configura Play App Signing en la primera subida. La clave local es la de **subida**. Google Play firma las instalaciones que reciben los usuarios. No adjuntes el archivo de claves ni la contraseña a la ficha.
- Comprueba que la huella SHA-256 del certificado de **subida** coincide con `556F7AEE128A15E461E7BE212F0C87E01B61D3829190402C5A4C0C71C9625067`. La del certificado de distribución de Play puede ser distinta. [Firma de aplicaciones Android](https://developer.android.com/studio/publish/app-signing).
- Carga el AAB en el canal cerrado y añade las notas. Revisa los avisos de compatibilidad y entrega de recursos, incluidas las descargas bajo demanda. El paquete requiere Android 10 o superior, Vulkan y una de las arquitecturas ARM64 o x86-64.
- Guarda el borrador. Verifica qué cambios enviará la consola y que el destino sea la **prueba cerrada**. Gabriel decide cuándo enviar a revisión y abrir la prueba. [Cómo preparar una versión](https://support.google.com/googleplay/android-developer/answer/9859348?hl=es).

## Después de la aprobación

Con el canal disponible, copia el enlace de participación de Play Console. Prueba primero con una cuenta incluida en la lista. Instala desde Google Play, abre un paisaje por primera vez con conexión, deja completar la descarga y vuelve a entrar tras cerrar el proceso. Prueba también una cinemática y una reanudación. El AAB por sí solo no se instala como un APK.

Envía el [mensaje de acceso](../testers/README.md) a las personas admitidas. La prueba cerrada tiene su propio enlace y configuración de acceso. [Configuración oficial](https://support.google.com/googleplay/android-developer/answer/9845334?hl=es). Si se trata de una cuenta personal creada después del 13 de noviembre de 2023, revisa el requisito de al menos 12 participantes inscritos de forma continua durante 14 días antes de solicitar producción. [Requisitos de pruebas de Google Play](https://support.google.com/googleplay/android-developer/answer/14151465?hl=es).
