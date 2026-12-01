# Cambios de IronLog

Historial de versiones, de la más reciente a la más antigua.

## Cambios de la versión 1.12.0

- Filas de series más limpias. Al marcar una serie, su número pasa a ★ si es récord o a ▲ si supera la misma serie de la última vez.
- Al pie de cada ejercicio, un resumen como «★ 1 récord · ▲ 2 de 3 mejoradas frente al 22 nov». Al pulsarlo se ve serie a serie lo de hoy, lo de la última vez, la mejora y el detalle del récord.
- La serie anterior y la propuesta del ghost aparecen como texto gris dentro de las casillas, en vez de en líneas aparte. Los discos y el 1RM estimado solo se muestran mientras escribes la serie.

## Cambios de la versión 1.11.1

- Si un descanso nuevo no consigue mostrar su notificación, el aviso en segundo plano del descanso anterior ya no salta a destiempo.
- Al dejar vacío el campo «⋯» de un descanso se conserva el tiempo que había, en vez de quitar el descanso. Un descanso de 0 se muestra como «Sin descanso».
- La gráfica de peso cuenta los periodos hasta hoy y la tarjeta «Actual» indica la fecha del último registro. Los registros con fecha no válida se descartan al importar una copia.

## Cambios de la versión 1.11.0

- Las superseries tienen dos descansos independientes: entre ejercicios (al terminar una serie y pasar al siguiente de la superserie) y entre rondas (al completar la ronda). Por defecto no hay pausa entre ejercicios, como hasta ahora.
- Los descansos se eligen con selectores de un toque: entre ejercicios «Sin descanso», 30 s o 1 min; entre rondas 1, 1:30, 2 o 3 min. «⋯» deja escribir cualquier otro tiempo.
- El final del descanso suena como la campana de un ring de boxeo: tres golpes metálicos que se oyen aunque haya música.
- El temporizador del cambio indica el siguiente ejercicio («Cambio → Remo con barra»). Ambos descansos se configuran en la rutina o durante el entrenamiento y se conservan al repetir una sesión o guardarla como rutina.
- Con la app en segundo plano, el final del descanso avisa con una notificación con sonido y vibración. Necesita tener las notificaciones de IronLog activadas. El aviso funciona en descansos de hasta unos 5 minutos, que es lo que Android deja vivo al proceso que lo programa.

## Cambios de la versión 1.10.0

- El inicio reúne lo importante: empezar a entrenar, la meta semanal, la racha y un calendario del mes con los días entrenados. Tocar un día muestra sus entrenos. Desaparece la pestaña Calendario.
- Nueva pantalla de peso corporal, desde la tarjeta del inicio o desde Progreso → Peso. Tiene una gráfica de evolución (1 mes, 3 meses, 6 meses, 1 año o todo), el cambio en el periodo, el mínimo y máximo, y el historial completo con la diferencia entre registros.
- Los discos por defecto ya no incluyen discos de 25 kg y traen 10 pares de 20, 15, 10, 5, 2,5 y 1,25 kg. Si nunca cambiaste la configuración de discos, se actualiza sola; si la personalizaste, se respeta.
- La copia de seguridad en JSON incluye sesiones, sesión en curso, rutinas, ejercicios propios, peso corporal, discos y meta semanal. Un test comprueba que todo lo que la app guarda va en la copia y que restaurarla en un dispositivo vacío lo recupera.
- Cada pantalla se abre arriba del todo, y al volver atrás recuperas la posición en la que estabas.

## Cambios de la versión 1.9.0

- Los ejercicios se reordenan manteniendo pulsada su cabecera y arrastrando. Las superseries se mueven como un bloque.
- Nuevo botón para cambiar un ejercicio por otro sin perder su posición, descanso ni número de series.
- Las notas de cada ejercicio empiezan vacías en cada sesión. Las notas de días anteriores aparecen en el historial de series; la nota de la rutina se muestra como referencia.
- Al terminar el descanso suena un aviso de tres notas, también con la app en segundo plano mientras el navegador mantenga el audio activo.
- Si una serie mejora la misma serie de la sesión anterior, el temporizador de descanso lo indica en una franja encima del contador.

## Cambios de la versión 1.8.1 (publicada el 4 de octubre de 2026)

- El gesto o botón Atrás de Android recorre las pantallas visitadas dentro de IronLog. Las flechas de la app consumen el mismo historial; no añaden pasos vacíos.
- Atrás cierra primero el buscador, la creación de ejercicios dentro del entrenamiento, el historial de series y los diálogos. También cierra los editores de discos y peso corporal y los avisos de récord.
- Volver desde un entrenamiento activo conserva la sesión, las series y la fecha de fin del descanso; se puede continuar desde el menú.
- Los editores de rutinas con cambios y de entrenamientos terminados piden confirmación antes de descartarse. Guardar o descartar una edición de entrenamiento regresa a su detalle.
- El resumen sustituye al entrenamiento terminado en el historial. En el inicio, Atrás conserva el comportamiento normal del sistema para salir.

## Cambios de la versión 1.8.0 (publicada el 4 de octubre de 2026)

- Buscar por nombre, material, alias o grupo muscular; cada resultado muestra su grupo.
- Historial de series desde la tarjeta del entrenamiento, con fecha, número original de serie, peso/reps y RIR. Solo incluye series completadas y no interrumpe el entrenamiento.
- Descanso inicial de 2 minutos en nuevos ejercicios y plantillas sin tiempo guardado. Un descanso configurado, incluido 0, se conserva.
- Comparación estricta por posición (serie 2 con serie 2), con resultado real y fecha de referencia. Ghost sigue siendo una propuesta separada y no usa otra posición cuando falta esa serie.
- Se distingue superar la serie anterior de un récord del historial: mayor peso, repeticiones con el mismo peso o mejor 1RM estimado. La primera marca se identifica por separado.
- Migración de datos del antiguo localStorage a IndexedDB cuando falta la clave. Los ejercicios personalizados se fusionan por ID al leer y guardar, conservando altas y archivados; los cambios nuevos llevan updatedAt. Una transacción evita sobrescrituras entre pestañas y se mantiene una segunda copia local de ejercicios. Importar JSON también fusiona por ID y versión. El borrado explícito elimina ambos almacenes.
- La conservación es local y requiere usar el mismo dominio y navegador. No recupera datos eliminados ni transfiere automáticamente datos desde una URL de preview: para cambiar de dominio se necesita exportar/importar una copia.

## Cambios de la versión 1.7.0 (incluidos en 1.8.0)

- Superseries en rutinas y entrenamientos: añade al menos dos ejercicios y pulsa **Superserie con siguiente**. Puedes añadir más ejercicios consecutivos, deshacer la agrupación y moverla como bloque. Cada tarjeta muestra su posición en la superserie; durante el entrenamiento se indica el siguiente ejercicio y serie de la ronda. El descanso compartido se inicia solo cuando se completa la ronda, incluso si marcas sus series en otro orden o hay distintos números de series. Las superseries se conservan en el historial, al repetir, al crear una rutina desde una sesión y en las copias JSON.
- El aviso de inicio de descanso respeta los ajustes de sonido y vibración del móvil, en lugar de forzarse como silencioso. Las actualizaciones del mismo descanso siguen siendo silenciosas. Ya no se borra desde la limpieza de la pantalla: se cierra al saltar el descanso, al terminarlo con la app visible o al guardar/descartar la sesión. Al tocarlo se abre o enfoca IronLog. La interfaz distingue permiso concedido de envío correcto y permite reintentar si falla.

## Cambios de la versión 1.6.0
- El entrenamiento vuelve a mostrar todos los ejercicios y series a la vez. Ghost y récords siguen disponibles en cada serie.
- El buscador de ejercicios permite crear uno desde una sesión activa o el editor de rutinas. Se guarda en el catálogo local y se añade a la sesión o plantilla.
- El descanso guarda su hora de finalización con la sesión. Al volver a la app, el contador refleja el tiempo transcurrido. Si el sistema permite notificaciones y el usuario concede permiso, muestra un aviso con la hora de fin. Una PWA no puede garantizar un aviso justo al terminar si el sistema la suspende o cierra.
- La primera serie completada de un ejercicio sin historial se celebra como **Primera marca**. Las series posteriores siguen detectando mejoras de peso, repeticiones y otras métricas.

## Cambios de la versión 1.5.0

- Meta semanal de 1 a 7 días distintos, con elección inicial y edición posterior en Ajustes. La semana va de lunes a domingo; solo cuentan entrenamientos con series completadas.
- Ocho mensajes de celebración que rotan al alcanzar la meta semanal.
- Resumen con volumen total y una equivalencia de masa ilustrativa calculada a partir de las series completadas.
- Aviso animado al confirmar una serie que supera una marca anterior de peso, repeticiones con el mismo peso o 1RM estimado. También se reconocen marcas de repeticiones, duración y distancia cuando el tipo de ejercicio corresponde.
- La meta semanal se incluye en la exportación JSON (formato v4). Las copias anteriores siguen pudiendo importarse.

La versión 1.6.0 está desplegada en Vercel. Los cambios posteriores se desplegarán solo cuando lo solicites.

## Cambios de la versión 1.4.0

- Propuesta **Ghost** antes de cada serie de fuerza. Usa series completadas del mismo ejercicio y prefiere la misma rutina. Si se alcanza el tope de repeticiones con el RIR previsto, propone un pequeño aumento de peso; en otros casos propone una repetición más o consolidar. Tiene en cuenta errores de ghosts anteriores y la serie previa del día. Siempre es una sugerencia: al marcar la serie se guarda el resultado real, no el ghost.
- Comparación con la última sesión de la misma rutina y consulta de la última general cuando difieren.
- Resumen tras guardar, con lo realizado y una propuesta inicial para la próxima vez.
- Botón **Repetir entrenamiento** en el detalle de cada sesión pasada.
- 85 ejercicios nuevos, para un catálogo de 165. El buscador acepta nombres, material y algunos alias, y permite filtrar por grupo muscular.

## Cambios de la versión 1.3.3

- Si falla la lectura del almacenamiento, la app se detiene y permite reintentar sin sobrescribir datos.
- Si falla una escritura, muestra un aviso para reintentar o exportar una copia JSON. Una sesión terminada solo se confirma después de guardarse.
- El volumen y las series por grupo muscular cuentan únicamente las series marcadas como completadas.
- El cambio de peso corporal de 7/30 días usa la medición más próxima anterior al periodo; si no existe, muestra un guion.
- Los ejercicios personalizados se archivan en lugar de borrarse. Siguen visibles en el historial y pueden recuperarse desde el catálogo.
- Las copias JSON incluyen también la sesión en curso.
