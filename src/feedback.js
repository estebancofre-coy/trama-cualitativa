import { csv } from './domain.js';

export const feedbackTypes = ['Sugerencia', 'Problema', 'Experiencia', 'Mejora solicitada previamente'];
export const feedbackStatuses = ['No determinado', 'Pendiente', 'Resuelto', 'Parcial'];
const fields = ['id', 'createdAt', 'submissionVersion', 'participant', 'type', 'task', 'description', 'result', 'status', 'timing', 'period', 'experienceVersion', 'releaseVersion', 'releaseId', 'releaseText', 'attachments'];
const limits = { participant: 80, task: 200, description: 4000, result: 4000, period: 120, releaseText: 2000 };
const versionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateFeedback(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== fields.length || fields.some(key => !Object.hasOwn(value, key)) || fields.filter(key => key !== 'attachments').some(key => typeof value[key] !== 'string')) throw new Error('El reporte tiene campos inválidos o desconocidos.');
  if (!uuidPattern.test(value.id) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value.createdAt) || !Number.isFinite(Date.parse(value.createdAt)) || new Date(value.createdAt).toISOString() !== value.createdAt) throw new Error('El ID o la fecha de creación del reporte no son válidos.');
  if (!versionPattern.test(value.submissionVersion) || value.submissionVersion.length > 80 || (value.experienceVersion && (!versionPattern.test(value.experienceVersion) || value.experienceVersion.length > 80)) || (value.releaseVersion && (!versionPattern.test(value.releaseVersion) || value.releaseVersion.length > 80))) throw new Error('Usa versiones válidas como 1.0.1.');
  for (const [key, limit] of Object.entries(limits)) if (value[key].length > limit) throw new Error(`El campo ${key} supera el límite permitido.`);
  if (!feedbackTypes.includes(value.type) || !feedbackStatuses.includes(value.status) || !['Actual', 'Retrospectiva'].includes(value.timing) || !value.description.trim()) throw new Error('Completa una descripción y selecciona opciones válidas.');
  if (value.releaseId.length > 100 || Boolean(value.releaseId) !== Boolean(value.releaseVersion) || Boolean(value.releaseId) !== Boolean(value.releaseText) || (value.releaseId && (!/^[0-9A-Za-z.+-]+:\d+$/.test(value.releaseId) || !value.releaseId.startsWith(`${value.releaseVersion}:`)))) throw new Error('La referencia a Novedades está incompleta o es inválida.');
  if (!Array.isArray(value.attachments) || value.attachments.length > 3) throw new Error('Cada reporte admite hasta 3 imágenes.');
  for (const image of value.attachments) {
    if (!image || typeof image !== 'object' || Array.isArray(image) || Object.keys(image).sort().join(',') !== 'data,name' || typeof image.name !== 'string' || !/^Imagen [1-3]\.png$/.test(image.name) || typeof image.data !== 'string' || !/^data:image\/png;base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(image.data) || image.data.length > 1400000) throw new Error('La imagen adjunta es inválida o supera 1 MB.');
    let bytes;
    try { bytes = Uint8Array.from(atob(image.data.slice(22)), c => c.charCodeAt(0)); } catch { throw new Error('La imagen adjunta no es válida.'); }
    if (bytes.length > 1024 * 1024 || bytes.length < 45 || ![137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n)) throw new Error('La imagen adjunta no es un PNG válido de hasta 1 MB.');
    const dimensions = new DataView(bytes.buffer);
    const width = dimensions.getUint32(16), height = dimensions.getUint32(20);
    if (!width || !height || width > 4096 || height > 4096 || width * height > 16000000) throw new Error('La imagen supera el límite de dimensiones permitido.');
    let offset = 8, seenHeader = false, seenData = false, seenEnd = false;
    while (offset + 12 <= bytes.length) {
      const length = new DataView(bytes.buffer).getUint32(offset);
      if (length > bytes.length - offset - 12) break;
      const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
      if (type === 'IHDR' && !seenHeader && offset === 8 && length === 13) seenHeader = true;
      else if (type === 'IDAT' && seenHeader && !seenEnd) seenData = true;
      else if (type === 'IEND' && seenData && !seenEnd && length === 0) seenEnd = true;
      else throw new Error('El PNG contiene datos o metadatos no admitidos.');
      offset += length + 12;
      if (seenEnd) break;
    }
    if (!seenEnd || offset !== bytes.length) throw new Error('La imagen PNG está incompleta.');
  }
  return Object.fromEntries(fields.map(key => [key, key === 'attachments' ? value.attachments.map(({ name, data }) => ({ name, data })) : value[key]]));
}
export function parseFeedback(text) {
  let envelope;
  try { envelope = JSON.parse(text); } catch { throw new Error('El archivo no contiene JSON válido.'); }
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope) || Object.keys(envelope).sort().join(',') !== 'format,reports,schemaVersion' || envelope.format !== 'trama-feedback' || envelope.schemaVersion !== 1 || !Array.isArray(envelope.reports) || envelope.reports.length > 500) throw new Error('El archivo no es un respaldo de feedback válido (máximo 500 reportes).');
  return envelope.reports.map(validateFeedback);
}
export function exportFeedback(records) {
  return JSON.stringify({ format: 'trama-feedback', schemaVersion: 1, reports: records.map(record => validateFeedback(record.report)) }, null, 2);
}
export function feedbackCsv(records) {
  return csv([['ID', 'Fecha creación', 'Fecha importación', 'Origen', 'Participante (seudónimo)', 'Experiencia', 'Período', 'Versión envío', 'Versión experiencia', 'Versión novedad', 'ID novedad', 'Cambio referenciado', 'Tipo', 'Función o tarea', 'Descripción', 'Resultado o cambio solicitado', 'Estado autodeclarado', 'Cantidad imágenes', 'Imágenes (CSV sin archivos)'], ...records.map(({ report: r, origin, importedAt }) => [r.id, r.createdAt, importedAt || '', origin, r.participant, r.timing, r.period, r.submissionVersion, r.experienceVersion, r.releaseVersion, r.releaseId, r.releaseText, r.type, r.task, r.description, r.result, r.status, r.attachments.length, r.attachments.map(x => x.name).join(', ')])]);
}
export function mergeFeedback(existing, reports, importedAt) {
  const byId = new Map(existing.map(record => [record.id, record]));
  const pending = new Map();
  const conflicts = [];
  for (const report of reports) {
    const previous = byId.get(report.id)?.report || pending.get(report.id);
    if (previous && JSON.stringify(validateFeedback(previous)) !== JSON.stringify(report)) conflicts.push(report.id);
    else if (!previous) pending.set(report.id, report);
  }
  if (conflicts.length) throw new Error(`Conflicto en ${conflicts.length} ID(s): ${conflicts.join(', ')}. No se importó ningún reporte ni se sobrescribió información.`);
  const put = [...pending.values()].map(report => ({ id: report.id, report, origin: 'Importado', importedAt }));
  if (existing.length + put.length > 500) throw new Error('El almacenamiento admite hasta 500 reportes. No se importó ningún reporte.');
  if (JSON.stringify([...existing, ...put].map(x => x.report)).length > 20 * 1024 * 1024) throw new Error('El feedback supera el límite total de 20 MB. No se importó ningún reporte.');
  return { put, added: put.length, skipped: reports.length - put.length };
}
