# Control de cien noches

`wild-virtual-player` es un cliente C++ de prueba excluido del juego. En Android se ejecuta en el dispositivo emulado, sin un bucle gráfico. Usa la implementación de NativeSession y lee cada publicación WGP1. Una orden de avance solicita 250 000 microsegundos. La suma de los recibos debe coincidir con el reloj de cada amanecer.

La partida nueva utiliza el primer emplazamiento de sabana de `worldSites` con el tutorial desactivado. El jugador pide el centro recomendado, contrata, cultiva, multiplica, repara y responde a las alarmas con escudo y ataques. Las respuestas deciden si se acepta cada orden. Las cinemáticas se reconocen con las órdenes de inicio y fin sin decodificar vídeo. Una derrota hace fallar este recorrido. No se cambia el saldo, la salud, el reloj ni la oleada.

## Ejecución

Compilar el destino en el directorio de compilación nativo de pruebas. Para Android, usar un árbol de compilación del NDK con los datos preparados de la misma revisión. También se puede enlazar el archivo `virtual-player.cpp` con las bibliotecas estáticas de campaña y geometría espacial de la aplicación para la ABI en prueba.

```sh
cmake --build build --target wild-virtual-player
mkdir run
build/wild-virtual-player run/game 200 >run/orders.log 2>&1
python -I native/wild-runtime/campaign/qa/verify-player.py run >campaign-report.json
```

En Android, ejecutar el binario en un directorio escribible de pruebas dentro del emulador y recuperar los archivos antes de lanzar el verificador. Usar un directorio nuevo por ejecución. El segundo argumento indica segundos de tiempo real por tanda. El corte ocurre tras publicar la siguiente copia de amanecer. Si la tanda no alcanzó cien noches, pasar el último archivo `game-nightN.json` como tercer argumento, usar otro directorio de salida y pasar al verificador los directorios en orden.

El jugador vuelve a abrir la sesión cada cinco noches, al aparecer determinadas incursiones y al entrar en pospartida. El informe verifica cada amanecer, la secuencia de capítulos, el reloj, las entradas contables anteriores y el saldo. Exige una victoria y un cierre correcto del proceso. Los tiempos de cada orden incluyen la simulación y la producción del mensaje de respuesta. No miden la presentación.

## Controles con la aplicación

- `game-final.json`, si está disponible, se obtiene al quedar menos de cinco segundos de la noche 100 sin incursión activa. Abrir la copia intacta en el selector de la aplicación. Confirmar el acto 10, la victoria y el saldo frente a la campaña de prueba.
- Elegir Seguir jugando, contratar, guardar y abrir la nueva copia. Comprobar que la plantilla y el saldo se conservan y la película no vuelve a aparecer.
- `game-postgame.json` se obtiene al aceptar continuar, antes de contratar. Para verificar también la continuidad en el cliente C++, pasar esa copia como tercer argumento. Se contrata a dos trabajadores, se avanza cinco segundos y se guarda y reabre `game-continued.json`. Es un control independiente del informe de cien noches.

Los archivos de prueba se conservan fuera del árbol de producto. Una ejecución acelerada en un emulador no acredita que se hayan dibujado todos los fotogramas de las cien noches, el rendimiento de una GPU móvil, la descarga desde Google Play ni el funcionamiento en hardware ARM64.
