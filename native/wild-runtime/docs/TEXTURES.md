# Texturas del renderizador

## Personajes

La tabla textures de WGA1 acepta dos representaciones. Sin format o con rgba8 contiene el nivel base RGBA8. Con bc7 conserva una cadena completa de bloques de 16 bytes, de mayor a menor resolución, sin relleno entre niveles. La vista del material decide entre sRGB para color y lineal para datos. Tanto el lector JS como C++ comprueban dimensiones, tamaño de la cadena y límites del archivo.

El conversor identifica el mapa por el SHA-256 de la imagen fuente y su función en el material. Para los KTX2 nativos verifica la suma del manifiesto, el formato, las dimensiones y la tabla de niveles. Extrae directamente los bloques. Cuando falta un mapa alineado, el codificador de tools/encode-native-texture.mjs lo produce durante la construcción. El banco facial WGF se debe regenerar con el nuevo WGA. Ambos destinos utilizan el mismo banco de personajes.

SDL comprueba el soporte de muestreo de cada formato en el dispositivo. Para los bloques usa una textura de solo muestreo y sube los niveles en el mismo envío que la geometría. Las huellas de D3D12 se alinean a bloques enteros incluso para los últimos niveles. Véase [SDL 15348](https://github.com/libsdl-org/SDL/issues/15348). WebGPU solicita texture-compression-bc cuando el adaptador lo ofrece. La página de diagnóstico con #rgba permite ensayar la alternativa y verify.cjs la activa con WILD_TEST_RGBA=1.

En dispositivos sin soporte se reconstruye el nivel base con [bcdec](https://github.com/iOrange/bcdec/tree/80859ed3b7afb1c527a2a99d70c61457bea72d0c), bajo MIT. La copia local solo normaliza espacios al final de línea. La licencia se distribuye en licenses/bcdec.txt. Los ajustes de los rostros que necesitan muestras en CPU leen únicamente el bloque de cada coordenada.

## Menú e interfaz

WGUI y WGN2 de versión 2 guardan las mismas tablas y codifican cada superficie RGBA como registros de cuatro bytes con el códec de vértices de meshoptimizer. Esto conserva cada canal y las métricas de los glifos. El conversor comprueba la recuperación byte por byte. Los lectores también aceptan la versión 1 sin compresión. El juego decodifica el atlas en paralelo con la preparación del menú y entrega los mismos píxeles RGBA a la GPU. El ahorro de este bloque es de almacenamiento y transferencia de archivos.

El empaquetador de HUD necesita el módulo meshoptimizer del proyecto web accesible desde la ruta del atlas. La compilación WebGPU comparte la dependencia nativa fijada en meshoptimizer.cmake y acepta FETCHCONTENT_SOURCE_DIR_MESHOPTIMIZER para compilar sin red. La distribución web incluye meshoptimizer.txt.

## Escenarios

Los 6 biomas y las 5 aldeas conservan el directorio de geometría WGL1 y los nombres de las mallas. Los atlas de objetos se convierten durante la compilación con [bc7enc de Richard Geldreich](https://github.com/richgel999/bc7enc/tree/f66c2e489b07138f2673a2fb3d27c1aa1d565c48), bajo MIT. Es una herramienta del anfitrión. FETCHCONTENT_SOURCE_DIR_BC7ENC permite usar la copia local. Para compilar de forma cruzada se necesita ejecutar el conversor en el anfitrión.

Una entrada de ancho por alto por cuatro bytes sigue siendo RGBA8. Las entradas BC7M contienen la etiqueta de cuatro bytes, 32 bytes de SHA-256 de los píxeles de autoría para el control de procedencia y la cadena BC7 completa en UNORM. SDL sube por filas de bloques dentro del presupuesto de transferencia. WebGPU usa la misma cadena cuando el adaptador acepta BC. Ambos pueden recuperar el primer nivel RGBA8 en CPU. El terreno de cada bioma conserva su disposición RGBA8 para los lectores que acceden por posición fija.
