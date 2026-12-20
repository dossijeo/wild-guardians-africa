# Wild UI

El perfil WebGPU permite probar el santuario añadiendo `?wild-ui=1` a la URL de inicio. Sin el parámetro se mantiene la interfaz anterior mientras se verifica la sustitución. Si el navegador no ofrece WebGPU o falla el arranque del componente, el menú anterior sigue disponible.

## Límite del componente

- `src/ui/wild-ui/index.js` crea el renderizador Three.js y conecta entrada, tamaño, idioma, audio y ciclo de vida al anfitrión.
- `totem.js` carga la misma malla GLB que el menú original. Las cinco puertas se proyectan con la cámara en reposo. El foco mueve una luz sobre el modelo y al entrar en una sección la cámara se acerca a la puerta. La preferencia de movimiento reducido elimina ese desplazamiento animado.
- `journey.js` coordina el viaje de 1,7 segundos. El primer plano sale del encuadre, el valle apenas se amplía y la cámara del suelo y el tótem sigue un arco hacia la puerta elegida. Los controles se funden al salir y al llegar. Escape invierte el recorrido desde la posición actual. Durante el tramo sin controles, un toque, Enter o Espacio termina el viaje sin activar una opción oculta.
- `controls.js` y `menu.js` comparten las coordenadas lógicas de dibujo y pulsación. El estado de partida y las decisiones de guardado permanecen en la aplicación.
- `skin.js` rasteriza los elementos estáticos y los textos en superficies fuera de pantalla. `renderer.js` conserva texturas y mallas mientras su contenido no cambia. El renderizado en pantalla se hace en WebGPU.
- `loading.js` reutiliza el dispositivo del menú, muestra el progreso que facilita el juego y conserva la interacción con el diorama. Al terminar o cancelar se retira la interfaz de carga.

- La galería abre los actos desbloqueados en las partidas locales. En la biblioteca, la reproducción utiliza el dispositivo del menú. Durante la campaña, el visor se superpone al mundo y espera a que la autoridad confirme el cierre. Los dos casos comparten secuencia, voz, capas y sombreado de lápiz. Un rechazo permite reintentar sin repetir la orden durante la salida.

## Comprobación

Ejecutar `node --test tests/wild-ui.test.js` con Node 20. Para comprobar el paquete, construir con `npm run build:webgpu`, servir por HTTP local con las cabeceras de aislamiento del proyecto y abrir la URL de prueba. Verificar que aparece el canvas `#wild-ui`, que no existe el iframe `#native-menu` y que funcionan los siguientes recorridos.

1. Elegir bioma y cultura con puntero o con flechas y Enter. Ampliar con V, volver con Escape y comprobar que la carga puede cancelarse.
2. Cambiar opciones, revisar el idioma y la preferencia de movimiento reducido. Comprobar la biblioteca y la vuelta desde sus visores.
3. En un perfil de prueba, guardar, volver a la lista y cargar la misma ranura. Verificar que cancelar el borrado conserva el registro y que confirmar solo afecta a la ranura elegida.
4. Comprobar a distintas relaciones de aspecto el texto, los símbolos y la zona de pulsación. Verificar el juego tras terminar la carga.
5. Interrumpir el viaje con Escape y comprobar el regreso sin salto. Repetir hacia Juego nuevo, tocar donde aparecerá Continuar a mitad del recorrido y verificar que se muestra el selector de bioma. Con movimiento reducido debe abrirse de inmediato.

El HUD, las ventanas de partida, los laboratorios y las pruebas de escritorio que automatizan el menú anterior aún dependen de la interfaz existente. El canvas conserva navegación por teclado. La semántica individual de cada control para lectores de pantalla sigue pendiente. La página mínima que hospeda el canvas sigue siendo necesaria en navegador y WebView2.
