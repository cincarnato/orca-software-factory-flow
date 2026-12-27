# Manual de usuario

Abrí **Software Factory** en la barra lateral derecha de Orca. En **Ejecuciones** podés consultar por ticket o título, filtrar proyecto y estado, y ordenar por inicio o última actividad. Los contadores muestran ejecuciones activas, completadas, bloqueadas, fallidas y solicitudes humanas pendientes.

Cada ticket abre un flujo de etapas ordenadas. El Orchestrator se mantiene visible arriba. La tarjeta activa tiene un borde destacado y un reloj que se actualiza. Una tarjeta puede mostrar un estado técnico completado y un resultado funcional rechazado. Los retornos se indican en naranja con una línea discontinua. Los controles del flujo ajustan orientación, zoom, desplazamiento, enfoque y pantalla completa. El seguimiento se suspende mientras se inspecciona una tarjeta.

Seleccioná el nombre de una etapa para ver los datos de ejecución, o **Entrada** y **Salida** para consultar los artefactos reportados. Elegí el intento en el selector superior del detalle. Las pestañas **Perfil** y **Actividad** muestran las instrucciones registradas y los eventos observables. En las pantallas anchas, arrastrá el tirador del panel o usá sus flechas con el teclado. Cerrá el panel con Escape.

Ante una solicitud humana, abrí **Ver solicitud**. Si la sesión coincide con un terminal visible, **Responder en Orca** enfoca ese terminal. Si ese botón no está disponible, localizá la sesión original. La confirmación se registra al recibir el evento correspondiente del Orchestrator.

## Demo

- #1758 y #1786 muestran ejecuciones activas simultáneas.
- #1762 muestra una entrega completa.
- #1765 solicita aclaración del análisis.
- #1768 pasa por una corrección de revisión y #1771 por una de QA.
- #1774 agota dos correcciones y solicita intervención humana.
- #1776 omite arquitectura.
- #1780 falla, y #1783 queda bloqueado.
- Para verificar reconexión, interrumpí la red desde el navegador y restablecela. La UI conserva el último estado visible y recupera el snapshot al volver.

La actualización de actividad de la demo se emite cada minuto. Usá **Cambiar tema** para alternar claro y oscuro. La primera apertura toma el tema del host o del sistema.
