export const releaseNotes = [
  {
    version: '1.0.5',
    changes: [
      'La portada permite abrir el proyecto modificado más recientemente, elegir otros proyectos, crear uno nuevo o restaurar un respaldo como copia independiente.',
      'La aplicación avisa antes de descartar una codificación en preparación y distingue el guardado en el navegador de los respaldos y del archivo .trama conectado.',
    ],
  },
  {
    version: '1.0.4',
    changes: [
      'En la portada puedes registrar feedback de pilotaje actual o retrospectivo, vincularlo opcionalmente a una novedad y adjuntar imágenes elegidas manualmente.',
      'Los reportes se guardan aparte de los proyectos; puedes exportarlos en JSON o CSV e importar JSON para consolidarlos sin sobrescribir conflictos.',
    ],
  },
  {
    version: '1.0.3',
    changes: [
      'Busca códigos por nombre o jerarquía en el libro y por nombre en el inspector de codificación. Los códigos seleccionados se conservan aunque el filtro los oculte; la búsqueda no limita la exportación del libro.',
      'Al guardar una cita o crear un código desde una selección, el lector conserva su posición. Los fragmentos ya codificados se muestran resaltados y subrayados.',
      'Se corrigió la escritura en las búsquedas del documento y de citas. Al buscar en el documento se conservan los códigos seleccionados y el memo en preparación.',
    ],
  },
  {
    version: '1.0.2',
    changes: [
      'En Documentos puedes eliminar una entrevista: se eliminan también sus citas y se retiran como respaldo de relaciones. Las solicitudes o revisiones históricas vinculadas impiden la eliminación.',
      'En el libro de códigos puedes eliminar categorías y códigos cuando sus vínculos lo permitan. Al eliminar una categoría, sus códigos y citas se conservan; los códigos quedan sin categoría.',
      'Puedes fusionar dos o más códigos en uno existente o nuevo. Las citas y relaciones se trasladan, las asignaciones repetidas se deduplican y los subcódigos se reasignan. La bitácora conserva los datos de origen y las rutas de mapas afectados pueden organizarse de nuevo.',
      'La fusión se bloquea ante referencias históricas, agrupaciones incompatibles o relaciones internas o duplicadas. Descarga un respaldo antes de eliminar o fusionar.',
      'La aplicación funciona exclusivamente en el navegador; ya no incluye la instalación privada de Google Apps Script, Drive y Sheets.',
    ],
  },
  {
    version: '1.0.1',
    changes: [
      'La portada muestra la versión que estás usando, para que puedas identificarla al comparar cambios o informar un problema.',
      'El botón «Novedades» abre el historial de la aplicación sin salir de la portada. Las notas no modifican tus proyectos ni sus respaldos.',
      'En la versión web, instala TRAMA-QDA desde Chrome o Edge y comprueba cuándo terminó la preparación para usarla sin conexión.',
      'Los cambios entre pestañas se protegen frente a sobrescrituras silenciosas; los respaldos grandes piden confirmación antes de restaurarse.',
      'Los proyectos locales incompatibles se conservan y pueden descargarse para revisión sin bloquear los demás proyectos.',
    ],
  },
];
