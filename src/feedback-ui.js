import { escapeHTML as e } from './domain.js';
import { listFeedback, changeFeedback } from './storage.js';
import { feedbackTypes, feedbackStatuses, validateFeedback, parseFeedback, exportFeedback, feedbackCsv, mergeFeedback } from './feedback.js';

async function decodeImage(data) {
  const image = new Image();
  image.src = data;
  await image.decode().catch(() => { throw new Error('No se pudo leer la imagen; comprueba que sea un archivo raster válido.'); });
  if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth > 4096 || image.naturalHeight > 4096 || image.naturalWidth * image.naturalHeight > 16000000) throw new Error('La imagen supera el límite de 4096 píxeles por lado o 16 megapíxeles.');
  return image;
}
async function prepareImage(file) {
  if (file.size > 2 * 1024 * 1024) throw new Error('Cada archivo de imagen debe pesar hasta 2 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const png = bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n);
  const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp = bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  if (!png && !jpeg && !webp) throw new Error('Selecciona imágenes PNG, JPEG o WebP auténticas; no se aceptan SVG ni otros archivos.');
  const url = URL.createObjectURL(file);
  let image;
  try { image = await decodeImage(url); } finally { URL.revokeObjectURL(url); }
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  canvas.getContext('2d').drawImage(image, 0, 0);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('No se pudo preparar la imagen.');
  const encoded = new Uint8Array(await blob.arrayBuffer());
  const parts = [encoded.slice(0, 8)];
  for (let offset = 8; offset + 12 <= encoded.length;) {
    const length = new DataView(encoded.buffer).getUint32(offset);
    if (length > encoded.length - offset - 12) throw new Error('No se pudo preparar el PNG.');
    const type = String.fromCharCode(...encoded.slice(offset + 4, offset + 8));
    if (['IHDR', 'IDAT', 'IEND'].includes(type)) parts.push(encoded.slice(offset, offset + 12 + length));
    offset += 12 + length;
  }
  const cleaned = new Blob(parts, { type: 'image/png' });
  if (cleaned.size > 1024 * 1024) throw new Error('La imagen preparada supera 1 MB. Reduce su tamaño antes de adjuntarla.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('No se pudo leer la imagen preparada.'));
    reader.readAsDataURL(cleaned);
  });
}
export function mountFeedback(container, appVersion, releaseNotes) {
  const section = document.createElement('section');
  section.className = 'feedback-section';
  section.id = 'feedback-pilotaje';
  section.tabIndex = -1;
  section.innerHTML = `<h2>Feedback de pilotaje</h2>
    <p>Registra sugerencias y experiencias actuales o anteriores. Los reportes son independientes de los proyectos y solo se guardan en este navegador.</p>
    <p><strong>No incluyas nombres, datos de contacto ni datos o citas de investigaciones.</strong> Usa solo un seudónimo o código libre si lo deseas. La referencia a Novedades no demuestra causalidad ni resultados de uso.</p>
    <p>Al borrar los datos del navegador, perder el equipo o cambiar de navegador puedes perder estos reportes. Descarga un respaldo JSON de feedback: los respaldos de proyectos no lo incluyen. Los archivos no están cifrados; compártelos manualmente y de forma segura. El CSV no incluye las imágenes.</p>
    <div class="actions"><button type="button" data-feedback="new" class="primary">Escribir feedback</button><button type="button" data-feedback="json">Exportar JSON</button><button type="button" data-feedback="csv">Exportar CSV</button><button type="button" data-feedback="import">Importar feedback JSON</button><input type="file" accept=".json,application/json" hidden></div>
    <p class="feedback-message" role="status" aria-live="polite"></p>
    <div class="feedback-editor"></div>
    <div class="feedback-filters"><label>Filtrar por tipo<select data-filter="type"><option value="">Todos</option>${feedbackTypes.map(x => `<option>${e(x)}</option>`).join('')}</select></label><label>Filtrar por versión de experiencia<select data-filter="version"><option value="">Todas</option></select></label><label>Filtrar por origen<select data-filter="origin"><option value="">Todos</option><option>Local</option><option>Importado</option></select></label></div>
    <div class="feedback-list"></div>`;
  container.append(section);
  const shortcut = document.createElement('button');
  shortcut.type = 'button';
  shortcut.textContent = 'Feedback de pilotaje';
  shortcut.addEventListener('click', () => { section.scrollIntoView({ block: 'start' }); section.focus({ preventScroll: true }); });
  container.querySelector('.home-feedback-shortcut').append(shortcut);
  const editor = section.querySelector('.feedback-editor');
  const list = section.querySelector('.feedback-list');
  const message = section.querySelector('.feedback-message');
  const fileInput = section.querySelector('input[type=file]');
  let records = [];
  let editing;
  let attachments = [];
  const releases = releaseNotes.flatMap(({ version, changes }) => changes.map((text, index) => ({ id: `${version}:${index}`, version, text })));
  const say = (text, error = false) => { message.textContent = text; message.classList.toggle('error', error); };
  const download = (name, data, type) => {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const link = document.createElement('a'); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  function drawList() {
    const type = section.querySelector('[data-filter=type]').value;
    const versionSelect = section.querySelector('[data-filter=version]');
    const version = versionSelect.value;
    const versions = [...new Set(records.map(x => x.report.experienceVersion).filter(Boolean))].sort();
    versionSelect.innerHTML = `<option value="">Todas</option><option value="unknown">No recuerda</option>${versions.map(x => `<option value="${e(x)}">${e(x)}</option>`).join('')}`;
    versionSelect.value = version && (version === 'unknown' || versions.includes(version)) ? version : '';
    const origin = section.querySelector('[data-filter=origin]').value;
    const visible = records.filter(({ report: r, origin: o }) => (!type || r.type === type) && (!versionSelect.value || (versionSelect.value === 'unknown' ? !r.experienceVersion : r.experienceVersion === versionSelect.value)) && (!origin || origin === o));
    list.innerHTML = `<h3>Reportes (${visible.length} de ${records.length})</h3>${visible.length ? visible.map(({ report: r, origin, importedAt }) => `<article class="feedback-record"><div><strong>${e(r.type)}</strong> · ${e(r.timing)} · ${e(origin)}${importedAt ? ` · importado ${e(importedAt)}` : ''}<p>${e(r.description)}</p><p class="muted">Creado: ${e(r.createdAt)} · envío: ${e(r.submissionVersion)} · experiencia: ${e(r.experienceVersion || 'No recuerda')} · período: ${e(r.period || 'No recuerda')} · estado: ${e(r.status)}</p><details><summary>Ver detalles</summary><p>Participante: ${e(r.participant || 'No indicado')}<br>Función o tarea: ${e(r.task || 'No indicada')}<br>Resultado o cambio solicitado: ${e(r.result || 'No indicado')}<br>Novedad: ${e(r.releaseVersion ? `${r.releaseVersion} · ${r.releaseText}` : 'No vinculada')}</p><div class="feedback-images">${r.attachments.map(image => `<figure class="feedback-image"><img src="${image.data}" alt="${e(image.name)} adjunta al feedback"><figcaption>${e(image.name)}</figcaption></figure>`).join('')}</div></details></div><div class="actions">${origin === 'Local' ? `<button type="button" data-feedback="edit" data-id="${e(r.id)}">Editar</button>` : ''}<button type="button" data-feedback="delete" data-id="${e(r.id)}">Eliminar</button></div></article>`).join('') : '<p class="muted">No hay reportes para mostrar. Escribe uno o importa un archivo de feedback.</p>'}`;
  }
  async function refresh() { records = await listFeedback(); records.sort((a, b) => b.report.createdAt.localeCompare(a.report.createdAt)); drawList(); }
  function form(record) {
    editing = record;
    attachments = structuredClone(record?.report.attachments || []);
    const r = record?.report || {};
    const choice = (items, value) => items.map(item => `<option ${item === value ? 'selected' : ''}>${e(item)}</option>`).join('');
    const oldRelease = r.releaseId && !releases.some(item => item.id === r.releaseId && item.text === r.releaseText) ? `<option value="saved" selected>${e(r.releaseVersion)} · ${e(r.releaseText)} (referencia guardada)</option>` : '';
    editor.innerHTML = `<form class="feedback-form"><h3>${record ? 'Editar feedback propio' : 'Nuevo feedback'}</h3>
      <label>Tipo de reporte<select name="type">${choice(feedbackTypes, r.type)}</select></label>
      <label>Función o tarea afectada (opcional)<input name="task" maxlength="200" value="${e(r.task || '')}"></label>
      <label>Descripción<textarea name="description" rows="3" maxlength="4000" required>${e(r.description || '')}</textarea></label>
      <label>Resultado de la experiencia o cambio solicitado (opcional)<textarea name="result" rows="3" maxlength="4000">${e(r.result || '')}</textarea></label>
      <div class="feedback-grid"><label>Estado autodeclarado<select name="status">${choice(feedbackStatuses, r.status)}</select></label><label>Experiencia<select name="timing">${choice(['Actual', 'Retrospectiva'], r.timing)}</select></label>
      <label>Fecha o período de experiencia (opcional; vacío = no recuerda)<input name="period" maxlength="120" value="${e(r.period || '')}" placeholder="Ej.: mediados de 2025"></label>
      <label>Versión de experiencia (opcional; vacío = no recuerda)<input name="experienceVersion" maxlength="80" list="feedback-versions" value="${e(r.experienceVersion || '')}" placeholder="Ej.: 1.0.1"><datalist id="feedback-versions">${releaseNotes.map(n => `<option value="${e(n.version)}">`).join('')}</datalist></label></div>
      <label>Participante: seudónimo o código, sin nombre ni contacto (opcional)<input name="participant" maxlength="80" value="${e(r.participant || '')}"></label>
      <label>Vincular una novedad concreta (opcional)<select name="release"><option value="">Sin vincular</option>${oldRelease}${releases.map(item => `<option value="${e(item.id)}" ${item.id === r.releaseId && item.text === r.releaseText ? 'selected' : ''}>${e(item.version)} · ${e(item.text)}</option>`).join('')}</select></label>
      <label>Adjuntar imágenes manualmente (opcional)<input type="file" name="images" accept="image/png,image/jpeg,image/webp" multiple></label>
      <p class="muted">Hasta 3 imágenes PNG, JPEG o WebP; máximo 2 MB por archivo original y 1 MB por imagen preparada, 4096 píxeles por lado. Recorta u oculta nombres, entrevistas, citas y datos sensibles antes de adjuntar: no se anonimizan automáticamente. Se convierten localmente a PNG sin metadatos originales.</p>
      <div class="feedback-images" data-previews></div>
      <p class="muted">La fecha y versión de envío se registran por separado; no cambian al editar. El estado lo declara quien escribe.</p>
      <div class="actions"><button class="primary" type="submit">Guardar feedback</button><button type="button" data-feedback="cancel">Cancelar</button></div><p class="feedback-error" role="alert"></p></form>`;
    editor.querySelector('textarea[name=description]').focus();
    drawPreviews();
  }
  function drawPreviews() {
    editor.querySelector('[data-previews]').innerHTML = attachments.map((image, index) => `<figure class="feedback-image"><img src="${image.data}" alt="Vista previa ${index + 1}"><figcaption>${e(image.name)}</figcaption><button type="button" data-feedback="remove-image" data-index="${index}">Quitar imagen ${index + 1}</button></figure>`).join('');
  }
  section.addEventListener('change', async event => {
    if (event.target.dataset.filter) { drawList(); return; }
    if (event.target.name === 'images') {
      const formElement = event.target.form;
      const submit = formElement.querySelector('[type=submit]');
      const cancel = formElement.querySelector('[data-feedback=cancel]');
      submit.disabled = true;
      cancel.disabled = true;
      event.target.disabled = true;
      try {
        const files = [...event.target.files];
        if (attachments.length + files.length > 3) throw new Error('Cada reporte admite hasta 3 imágenes.');
        const prepared = [];
        for (const file of files) prepared.push(await prepareImage(file));
        if (!formElement.isConnected) return;
        attachments.push(...prepared.map((data, index) => ({ name: `Imagen ${attachments.length + index + 1}.png`, data })));
        if (formElement.isConnected) { drawPreviews(); formElement.querySelector('.feedback-error').textContent = ''; }
      } catch (error) { console.error(error); formElement.querySelector('.feedback-error').textContent = error.message; }
      finally { event.target.value = ''; event.target.disabled = false; submit.disabled = false; cancel.disabled = false; }
      return;
    }
    if (event.target !== fileInput || !fileInput.files.length) return;
    try {
      const file = fileInput.files[0];
      if (!/\.json$/i.test(file.name) || file.size > 32 * 1024 * 1024) throw new Error('Selecciona un JSON de feedback de hasta 32 MB.');
      const reports = parseFeedback(await file.text());
      for (const report of reports) for (const image of report.attachments) await decodeImage(image.data);
      const outcome = await changeFeedback(existing => mergeFeedback(existing, reports, new Date().toISOString()));
      await refresh(); say(`Importación completa: ${outcome.added} nuevos, ${outcome.skipped} duplicados idénticos omitidos.`);
    } catch (error) { console.error(error); say(error.message, true); }
    finally { fileInput.value = ''; }
  });
  section.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = event.target.querySelector('[type=submit]'); submit.disabled = true;
    try {
      const values = new FormData(event.target);
      const release = values.get('release') === 'saved' ? { id: editing.report.releaseId, version: editing.report.releaseVersion, text: editing.report.releaseText } : releases.find(item => item.id === values.get('release'));
      const report = validateFeedback({ id: editing?.id || crypto.randomUUID(), createdAt: editing?.report.createdAt || new Date().toISOString(), submissionVersion: editing?.report.submissionVersion || appVersion, participant: values.get('participant').trim(), type: values.get('type'), task: values.get('task').trim(), description: values.get('description').trim(), result: values.get('result').trim(), status: values.get('status'), timing: values.get('timing'), period: values.get('period').trim(), experienceVersion: values.get('experienceVersion').trim(), releaseVersion: release?.version || '', releaseId: release?.id || '', releaseText: release?.text || '', attachments });
      await changeFeedback(existing => {
        const previous = existing.find(item => item.id === report.id);
        if (editing && (!previous || previous.origin !== 'Local' || JSON.stringify(previous) !== JSON.stringify(editing))) throw new Error('El reporte cambió en otra pestaña. Recarga antes de editarlo.');
        if (!editing && (previous || existing.length >= 500)) throw new Error('No se pudo crear el reporte: ID repetido o límite de 500 reportes alcanzado.');
        if (JSON.stringify([...existing.filter(item => item.id !== report.id).map(item => item.report), report]).length > 20 * 1024 * 1024) throw new Error('El feedback supera el límite total de 20 MB. Descarga y conserva un respaldo antes de eliminar reportes.');
        return { put: [{ id: report.id, report, origin: 'Local', importedAt: '' }] };
      });
      editor.innerHTML = ''; editing = undefined; await refresh(); say('Feedback guardado en este navegador. Descarga un respaldo JSON.');
    } catch (error) { console.error(error); editor.querySelector('.feedback-error').textContent = error.message; }
    finally { submit.disabled = false; }
  });
  section.addEventListener('click', async event => {
    const control = event.target.closest('[data-feedback]');
    if (!control) return;
    try {
      const action = control.dataset.feedback;
      if (action === 'new') form();
      if (action === 'cancel') { editor.innerHTML = ''; editing = undefined; }
      if (action === 'remove-image') { attachments.splice(Number(control.dataset.index), 1); attachments = attachments.map((item, index) => ({ ...item, name: `Imagen ${index + 1}.png` })); drawPreviews(); }
      if (action === 'edit') { await refresh(); const record = records.find(item => item.id === control.dataset.id && item.origin === 'Local'); if (!record) throw new Error('El reporte ya no está disponible.'); form(structuredClone(record)); }
      if (action === 'delete') {
        const record = records.find(item => item.id === control.dataset.id);
        if (!record) throw new Error('El reporte ya no está disponible.');
        if (!window.confirm('¿Eliminar este reporte de este navegador? Esta acción no se puede deshacer ni afecta el archivo original.')) return;
        await changeFeedback(existing => {
          const previous = existing.find(item => item.id === record.id);
          if (!previous || JSON.stringify(previous) !== JSON.stringify(record)) throw new Error('El reporte cambió en otra pestaña. Recarga antes de eliminarlo.');
          return { remove: [record.id] };
        });
        if (editing?.id === record.id) { editor.innerHTML = ''; editing = undefined; }
        await refresh(); say('Reporte eliminado.');
      }
      if (action === 'import') fileInput.click();
      if (action === 'json' || action === 'csv') {
        await refresh();
        download(`TRAMA-feedback-${new Date().toISOString().slice(0, 10)}.${action}`, action === 'json' ? exportFeedback(records) : feedbackCsv(records), action === 'json' ? 'application/json' : 'text/csv;charset=utf-8');
        say('Archivo descargado. Contiene el texto escrito manualmente; compártelo de forma segura.');
      }
    } catch (error) { console.error(error); say(error.message, true); }
  });
  refresh().catch(error => { console.error(error); say(`No se pudo leer el feedback: ${error.message}`, true); });
}
