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

## Biblioteca en WebGPU

Los tres laboratorios se cargan bajo demanda y comparten el canvas y el dispositivo del santuario. Cada uno tiene su propia escena y cámara. El título del panel abre el índice de herramientas y las flechas cambian de página. El botón de ajustes oculta el panel. Las flechas del teclado recorren los controles, Enter activa el seleccionado y Escape cierra primero el diálogo abierto y después el laboratorio. El botón de la casa vuelve al santuario. La rueda acerca la cámara, el arrastre derecho desplaza la vista y el izquierdo gira, salvo al trazar muros. Los selectores de archivo y las descargas se delegan al navegador. No se monta un visor HTML.

- **Cultivos** usa los modelos y las transiciones de crecimiento V4 del juego. Toca la parcela, añade una muestra o revisa las cinco etapas de cada especie. Se puede ajustar el crecimiento, cosechar y exportar o importar la parcela en JSON. La madurez se indica con aros. Al apagar el viento se congela la oscilación. Se omiten los contadores de diagnóstico del visor antiguo.
- **Bastión** admite trazos, puertas, daño, reparación, inspección, historial, catálogo de 20 piezas y escenas guardadas. Se puede girar en los modos de inspección, golpe y reparación. La tecla D activa el trazado, I la inspección, G el golpe y R la reparación. El modo cenital usa una cámara en perspectiva. La vida se muestra con barras. La captura PNG exporta la escena sin controles.
- **Destrucción** usa las cinco casas del catálogo original y la deformación WebGPU de la campaña. Se puede golpear, reproducir, derrumbar, reconstruir y ajustar los efectos. El interior se oscurece en las caras interiores del propio material. La selección usa la malla de referencia y puede perder precisión cerca de una abertura deformada.
- **Persistencia**. Los editores conservan sus propios formatos y claves de almacenamiento local. No escriben en las ranuras de la campaña. La galería consulta los desbloqueos sin modificarlos.

## Comprobación

Ejecutar `node --test tests/wild-ui.test.js tests/wild-ui-labs.test.js` con Node 20. Para comprobar el paquete, construir con `npm run build:webgpu`, servir por HTTP local con las cabeceras de aislamiento del proyecto y abrir la URL de prueba. Verificar que aparece el canvas `#wild-ui`, que no existe el iframe `#native-menu` y que funcionan los siguientes recorridos.

1. Elegir bioma y cultura con puntero o con flechas y Enter. Ampliar con V, volver con Escape y comprobar que la carga puede cancelarse.
2. Cambiar opciones, revisar el idioma y la preferencia de movimiento reducido. Comprobar la biblioteca y la vuelta desde sus visores.
3. En un perfil de prueba, guardar, volver a la lista y cargar la misma ranura. Verificar que cancelar el borrado conserva el registro y que confirmar solo afecta a la ranura elegida.
4. Comprobar a distintas relaciones de aspecto el texto, los símbolos y la zona de pulsación. Verificar el juego tras terminar la carga.
5. Interrumpir el viaje con Escape y comprobar el regreso sin salto. Repetir hacia Juego nuevo, tocar donde aparecerá Continuar a mitad del recorrido y verificar que se muestra el selector de bioma. Con movimiento reducido debe abrirse de inmediato.

6. En Cultivos, plantar, abrir la vista de etapas, guardar y volver a cargar el JSON. En Bastión, trazar, golpear, guardar, cargar y cancelar el vaciado. En Destrucción, provocar un impacto, derrumbar, reconstruir y abrir las cinco casas. Probar la salida desde cada laboratorio y comprobar que el menú responde.
7. Con una copia de una ranura del día 50 con 49 noches completadas, verificar que se ofrecen los actos I a IV. Reproducir el primero, volver, cambiar de página y comprobar que la ranura sigue idéntica.

La comprobación en Edge con WebGPU de NVIDIA Turing cubrió estos recorridos de biblioteca, la exportación PNG y el cambio de idioma. El acto completo se probó con el visor de campaña aislado y un rechazo de cierre simulado. No se verificó un hito de una partida en curso, el funcionamiento táctil en Android ni la descarga de archivos desde Tauri.

El HUD, las ventanas de partida y las pruebas de escritorio que automatizan el menú anterior aún dependen de la interfaz existente. El canvas conserva navegación por teclado. La semántica individual de cada control para lectores de pantalla sigue pendiente. La página mínima que hospeda el canvas sigue siendo necesaria en navegador y WebView2.
