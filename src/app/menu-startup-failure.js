// The menu renderer is unavailable here. The host displays this as plain text.
export function menuStartupFailure(failure, locale='en-US') {
 const detail = String(failure?.message ?? failure);
 const webgpu = detail === 'WebGPU unavailable';
 if (locale.toLowerCase().startsWith('es')) {
  const recovery = webgpu
   ? 'No se pudo iniciar WebGPU. Vuelve a abrir la aplicación. Si el problema continúa, comprueba la compatibilidad de tu equipo con WebGPU.'
   : 'No se pudo iniciar el menú. Vuelve a abrir la aplicación.';
  return recovery + ' Si necesitas ayuda, comparte este mensaje. Wild UI · ' + detail;
 }
 const recovery = webgpu
  ? 'WebGPU could not start. Reopen the application. If the problem persists, check whether your device supports WebGPU.'
  : 'The menu could not start. Reopen the application.';
 return recovery + ' If you need help, share this message. Wild UI · ' + detail;
}
