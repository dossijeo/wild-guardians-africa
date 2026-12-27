# Audio de campaña

Los convertidores conservan los Ogg Opus originales de las 100 locuciones de cinemática y las 40 del tutorial. Se comprueba la cabecera de identificación, la serie de páginas y la duración descontando el pre-skip. El tutorial también verifica el SHA-256 de origen. Se conserva la extensión uniforme .opus incluso si el original se llamaba .ogg.

El lector nativo usa [libopus y libopusfile](https://opus-codec.org/downloads/) con [libogg](https://www.xiph.org/downloads/). Las tres dependencias están fijadas por SHA-256 en audio/codec.cmake. Para compilar sin red se pueden definir FETCHCONTENT_SOURCE_DIR_OPUS, FETCHCONTENT_SOURCE_DIR_OPUSFILE y FETCHCONTENT_SOURCE_DIR_OGG. El compilador de C debe corresponder al de C++. Las licencias de las tres bibliotecas se copian al directorio licenses de la distribución. El lector local prescinde de opusurl.

La salida PCM de 16 bits a 48 kHz conserva la duración del flujo. El narrador del tutorial mezcla a mono en el hilo que prepara la voz. En las cinemáticas un lector independiente prepara la locución siguiente, con una sola petición pendiente. Una sustitución invalida el resultado anterior. Si la voz aún no está lista, el reloj del relato se mantiene al final del fundido. La interfaz sigue aceptando saltos de escena. Se conserva el texto si el audio falla.

La web usa decodeAudioData con los mismos archivos de tutorial. Servir .opus como audio/ogg. El paquete de validación --embedded descarta los WAV de voces obsoletos que puedan quedar en una compilación incremental.

Para verificar el conjunto de voces, compilar wild-voice-codec-test y ejecutar el binario con la carpeta de recursos. La prueba usa el lector de distribución y acepta tanto el árbol suelto como las cinemáticas WRS. Compara los límites del flujo y comprueba la sustitución de una petición de voz durante un salto.

## Efectos y apertura

La distribución usa Ogg Opus VBR a 48 kHz. Los efectos estéreo y los ambientes usan 160 kb/s, la música de menú 128 kb/s y la apertura 96 kb/s. El clic conserva la mezcla mono a 22,05 kHz antes de la codificación para mantener su nivel. El vídeo de la apertura nativa se copia sin recodificar y sin la pista de audio que ya reproduce SDL. El navegador mantiene el vídeo original con audio integrado. Para evitar esperas en la presentación, el menú, el jardín de carga y la apertura preparan el audio en segundo plano. Los datos enviados a SDL sin copia siguen vivos hasta destruir su flujo.

El empaquetado descarta cualquier WAV de una compilación anterior que ya tenga un archivo Opus homónimo. Los convertidores de efectos y ambiente comprueban los canales y la duración del contenedor antes de publicar el archivo.
