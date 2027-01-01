# itch.io · Preparar la página

[Descargas](../README.md) · [Textos para copiar en español e inglés](textos.md) · [Galería en español](capturas/es/README.md) · [Galería en inglés](capturas/README.md)

![Portada para itch.io](portada.png)

[Descargar portada de 630 × 500](portada.png)

## Configuración

1. En el panel de itch.io, crea la ficha de **Wild Guardians Africa** o abre su borrador. Mantén el acceso restringido durante las pruebas. Elige el tipo **HTML**.
2. Abre [Descargas de la beta](../README.md#descargas-de-la-beta) y usa **Juego web para itch.io** para descargar `Wild-Guardians-Africa-WebGPU.zip`. Sube ese fichero intacto. Marca que se juega en el navegador. El archivo `index.html` debe estar en la raíz.
3. Selecciona inicio por clic y habilita pantalla completa. Usa **1280 × 720** como tamaño inicial. Recomiendo reservar **800 × 450 píxeles CSS** o más en horizontal. Si el marco se queda por debajo de ese tamaño, ofrece pantalla completa. En Edge a escala 1, con 640 × 360 la primera intervención del guía se reparte en dos páginas y con 800 × 450 cabe en una. Deja desactivada la opción de compatibilidad móvil hasta probar esa ruta.
4. Pega la descripción, añade la portada de 630 × 500 y selecciona de tres a cinco capturas de la versión web. Para ofrecer también Windows, sube el instalador como descarga para Windows y mantén ese archivo fuera del contenido HTML.
5. Guarda como borrador y prueba desde la vista previa de la propia ficha antes de abrir la página al público.

El flujo comprueba que el contenido extraído quede por debajo de 500 MB, con un máximo de 1.000 archivos, 200 MB por archivo y rutas de hasta 240 caracteres. Evita añadir al ZIP web los materiales de la ficha. [Requisitos HTML5 de itch.io](https://itch.io/docs/creators/html5) y [formatos de portada](https://itch.io/docs/creators/getting-started).

## Prueba de la página alojada

- En una pantalla de alta densidad, comprueba **Opciones → Resolución 3D → Nativa**. En campaña se usa la densidad de píxeles comunicada por el navegador hasta 8.294.400 píxeles y 8.192 por lado. WSR es el valor inicial y reconstruye la imagen desde el 80 % de cada dimensión. Bilineal permite elegir el 75 % o el 50 %. La interfaz mantiene la resolución de salida en los cuatro modos.
- Desde **Biblioteca**, abre los tres laboratorios y vuelve al tótem. En **Cultivos**, usa **Añadir muestra** y cambia la velocidad para ver el crecimiento.
- En el jardín de carga, planta un maíz y pulsa **Cancelar**. Comprueba que vuelves al menú y puedes empezar otra vez.
- Usa un navegador de escritorio con WebGPU y aceleración gráfica. Comprueba que se puede pulsar para empezar, que se oye la apertura y que se puede saltar.
- Crea una aldea, mueve la cámara, siembra y termina la contratación. Entra y sal de pantalla completa. Comprueba que los botones siguen respondiendo bajo el puntero.
- Recarga la página y usa **Continuar** con el mismo navegador y perfil. Las restricciones del almacenamiento embebido o la eliminación de los datos del sitio pueden impedir recuperar partidas.
- Si falta vídeo o música, comprueba los tipos MIME y las peticiones parciales de los bancos de audio. Si no arranca, anota navegador, GPU y primer error de la consola. No compartas cookies, identificadores privados ni registros completos con datos personales.

La prueba local del ZIP no certifica el alojamiento ni el almacenamiento dentro del marco de itch.io. La validación en la página, el cambio de visibilidad y la publicación quedan en manos de Gabriel.

[Requisitos técnicos y prueba local](../../tools/beta/web.md)
