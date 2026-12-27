# Wild Resource v1

El contenedor WRS agrupa archivos de una unidad de contenido. Los bytes de cada miembro conservan su propio formato. El lector lee únicamente la tabla inicial y los intervalos solicitados. El motor conserva las rutas lógicas relativas al recurso y abre un cursor independiente por tarea. Así una página WVG sigue siendo una lectura parcial aunque comparta archivo con un atlas.

## Construcción

Para crear un paquete aislado desde wild-runtime se puede ejecutar `node resources/pack.cjs lion.wrs lion.wga lion.wgm2`. Se requiere un archivo de destino nuevo. Los recursos se copian en bloques de 256 KiB a un temporal en el mismo directorio y se publican mediante un enlace físico exclusivo.

En Windows se puede definir `WILD_STAGE_WRS=1` al invocar `campaign-physics/stage-app.cjs` en modo `--embedded` con recursos de entrada sueltos. La selección de archivos se hace antes de copiarlos. El empaquetador verifica cada miembro contra su fuente y el control del motor vuelve a comprobar los datos de movimiento. La distribución resultante necesita el binario que incluye el lector. El modo de desarrollo con recursos sueltos y el destino WebGPU siguen disponibles.

| Archivo | Contenido |
|---|---|
| world/actors/identificador.wrs | WGA, rostro WGF o datos de movimiento y contacto específicos |
| world/biomeN.wrs | WGL y WVG del bioma |
| world/villageN.wrs | WGL y WVG de la cultura |
| media/actNN.wrs | Capas PNG, guías y locuciones de las cinco escenas del acto |
| tutorial/audio.wrs | Voces de tutorial de los dos idiomas |
| media/audio.wrs | Música y clic del menú |
| ambient/audio.wrs, defense/audio.wrs, loading/audio.wrs | Ambientes, efectos y jardín de carga, por separado |
| gameplay-music/audio/A.wrs y B.wrs | 22 intervenciones por banco |
| gameplay-music/a.wrs y b.wrs | Ventanas independientes de diez pistas musicales por banco |

El primer acto contiene los identificadores de escena 01 a 05 y el décimo, 46 a 50. El guion general, los datos de recuperación compartidos y los recursos de laboratorio quedan independientes. Los archivos con consumidores que necesitan una ruta física, como el vídeo de apertura, siguen sueltos. Si existe el paquete, un fallo al abrirlo o al localizar un miembro se comunica al lector. Los recursos sueltos se usan si el paquete está ausente.

## Formato binario

Todos los enteros van en little endian. La cabecera de 24 bytes contiene en orden la firma ASCII WRS1, número de entradas u32, posición final exclusiva del directorio u32, reservado u32 igual a cero y longitud total u64. El máximo de la versión es 2^53 − 1 bytes para interoperar con el empaquetador JavaScript.

El directorio lleva entre 1 y 65.535 registros ordenados por nombre ASCII. Cada registro incluye posición absoluta u64, longitud positiva u64, longitud del nombre u8 y de 1 a 127 bytes ASCII. El nombre es la última parte de la ruta, comienza por letra, dígito o guion bajo y también admite punto y guion a partir del segundo carácter. Se rechazan duplicados incluso con cambios de mayúsculas.

Los datos aparecen en orden de directorio. Se redondea hacia arriba a múltiplo de 64 el final de la tabla y de cada miembro para localizar el siguiente. El escritor rellena los huecos con ceros. El archivo termina en el último byte del último recurso. Los lectores validan rangos y longitud antes de aceptar el índice. La tabla carece de firma criptográfica. La integridad de los datos corresponde a la verificación de la distribución y a los lectores internos.

## Pruebas

Compilar el destino `wild-resource-test` y ejecutar `ctest -R wild-resource-test --output-on-failure`. Se validan la reproducción determinista, la separación de cursores, los datos del simulador, los límites del miembro y el rechazo de tablas malformadas. Para comparar un árbol real con otro empaquetado, ejecutar el binario de prueba con las dos carpetas y un archivo de rutas lógicas, una por línea.
