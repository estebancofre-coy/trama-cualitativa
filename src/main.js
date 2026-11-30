import './style.css';
import '@fontsource/libre-franklin/latin-400.css';
import '@fontsource/libre-franklin/latin-500.css';
import '@fontsource/libre-franklin/latin-600.css';
import '@fontsource/libre-franklin/latin-700.css';
import '@fontsource/libre-baskerville/latin-400.css';
import '@fontsource/libre-baskerville/latin-400-italic.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import { createElement, FileText, Tags, Quote, GitBranch, SquarePen, ClipboardCheck, History, Plus, Download, Upload, Undo2, Settings2, Pencil, Trash2, X, Check, Copy, FolderOpen, HelpCircle, Maximize2, Network, Link2, Clock, CircleAlert } from 'lucide';
import brandMark from './assets/trama-qda-mark.svg?inline';
import { uid, now, colors, relationTypes, escapeHTML as e, project, log, paragraphs, location, addQuote, deleteDocument, deleteCode, deleteCategory, mergeCodes, validateProject, codePath, promptText, promptManifest, exportPrompt, stageExternalResults, verifyExternalProposal, decideExternalResult, csv, demoProject, updateResearchBank, mapScopeNodes, mapScopeLabel } from './domain.js';
import { openDB, listProjects, saveProject, storageLabel, projectFileState, refreshProjectFileState, connectProjectFile, reconnectProjectFile } from './storage.js';
import { autoLayout, mapLayouts, scopedEdges, mapSignature, edgeGeometry } from './map-layout.js';
import { codebookFormats, exportCodebook } from './codebook-export.js';
import { version as appVersion } from '../package.json';
import { releaseNotes } from './release-notes.js';
import { mountFeedback } from './feedback-ui.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const releaseDialog = document.querySelector('#release-dialog');
const urlParams = new URLSearchParams(window.location.search);
const popupMapId = window.__TRAMA_WINDOW__?.mapId || urlParams.get('mapWindow');
const popupProjectId = window.__TRAMA_WINDOW__?.projectId || urlParams.get('project');
const syncChannel = 'BroadcastChannel' in window ? new BroadcastChannel('trama-qda-sync') : null;
let projects = [];
let current;
let tab = 'documents';
let docId;
let selection = null;
let quoteFilter = '';
let categoryFilter = '';
let documentSearch = '';
let quoteSearch = '';
let bookSearch = '';
let codingSearch = '';
let researchFilter = '';
let lastPrompt = '';
let lastPromptId;
let saving = false;
let undoSnapshot;
let undoProjectId;
let undoAction = '';
let noticeTimer;
let captureSelection;
let mapOrganizing = false;
let mapConnecting = false;
let mapSource;
let mapQuickOpen = true;
let mapClassicOpen = false;
let mapWindows = {};
let syncPending = false;
let syncDraftNotice = false;
let dirtyForm = false;
let bookFormat = 'csv';
let exportingBook = false;
let incompatibleProjects = [];
const localInstall = import.meta.env.PROD;
const offlineSupported = localInstall && window.isSecureContext && 'serviceWorker' in navigator;
const offlineLabels = {
  preparing: 'Preparando el uso sin conexión…',
  ready: 'Preparada para usar sin conexión.',
  error: 'Sin conexión no disponible. Conéctate y recarga.',
  unsupported: 'El uso sin conexión requiere un navegador compatible y una conexión segura.',
};
let offlineState = offlineSupported ? 'preparing' : 'unsupported';
let installPrompt;
let installed = window.matchMedia('(display-mode: standalone)').matches;
const privacySummary = 'Sin IA integrada. Sin envío de entrevistas.';
const tabs = [['documents', 'Documentos'], ['book', 'Libro de códigos'], ['quotes', 'Citas e insertos'], ['map', 'Mapa de relaciones'], ['prompts', 'Prompts sin API'], ['review', 'Revisión externa'], ['history', 'Bitácora']];
const findCode = id => current.codes.find(c => c.id === id);
const findNode = id => [...current.categories, ...current.codes].find(c => c.id === id);
const activeSavedMap = () => (current?.savedMaps || []).find(m => m.id === popupMapId);
const activeResearch = () => (current.researchQuestions || []).filter(q => !q.archived);
const researchItems = () => activeResearch().map(q => ({id:q.id,name:`${q.kind}: ${q.text}`}));
const researchText = quote => (current.researchQuestions || []).filter(q => (quote.researchQuestionIds || []).includes(q.id)).map(q => `${q.kind}: ${q.text}${q.archived?' (archivado)':''}`).join(' · ');
const icon = shape => createElement(shape,{width:'16',height:'16',class:'ui-icon','aria-hidden':'true',focusable:'false'}).outerHTML;
const actionIcons = {'new-project':Plus,'new-code':Plus,'new-category':Plus,'new-relation':Plus,'new-map':Plus,'backup':Download,'restore':Upload,'import-document':Upload,'paste-document':FileText,'edit-project':Settings2,'undo':Undo2,'help':HelpCircle,'close-dialog':X,'edit-code':Pencil,'edit-category':Pencil,'edit-quote':Pencil,'edit-relation':Pencil,'delete-quote':Trash2,'delete-relation':Trash2,'delete-map':Trash2,'export-book':Download,'export-quotes':Download,'export-report':Download,'export-map':Download,'export-map-png':Download,'download-prompt':Download,'copy-prompt':Copy,'organize-map':Network,'connect-map':Link2,'fit-map':Maximize2,'import-results':Upload,'choose-results':FolderOpen,'accept-result':Check,'reject-result':X,'result-source':FileText,'source':FileText,'load-prompt':FolderOpen,'open-map':FolderOpen,'save-map-window':Check,'close-map-window':X};
const button = (action, text, cls = '', attrs = '') => {
  const prefix = actionIcons[action] ? text.match(/^[+↑↓↶✓]\s*/)?.[0] || '' : '';
  return `<button type="button" class="${cls}" data-action="${action}" ${attrs} ${attrs.includes('title=')?'':`title="${e(text)}"`}>${actionIcons[action]?icon(actionIcons[action]):''}<span>${prefix?`<span class="sr-only">${prefix}</span>`:''}${text.slice(prefix.length)}</span></button>`;
};
const mapTip = (action, label, tip, shape = 'circle', attrs = '') => `<button type="button" class="icon-btn ${shape}" data-action="${action}" data-tip="${e(tip)}" aria-label="${e(label)}" ${attrs}>${actionIcons[action] ? icon(actionIcons[action]) : `<span class="icon-btn-text">${e(label)}</span>`}</button>`;
const brand = `<img class="brand-mark" src="${brandMark}" alt="" width="40" height="40"><div><span class="brand-name">TRAMA<span class="brand-suffix">-QDA</span></span><small>análisis cualitativo</small></div>`;
const empty = (title, text, action = '') => `<div class="empty"><span class="empty-symbol" aria-hidden="true">◇</span><h2>${title}</h2><p>${text}</p>${action}</div>`;
const options = (items, selected = '', blank = '') => (blank ? `<option value="">${blank}</option>` : '') + items.map(item => `<option value="${e(item.id)}" ${item.id === selected ? 'selected' : ''}>${e(item.name)}</option>`).join('');
const input = (label, name, value = '', required = false, type = 'text') => `<label>${label}<input name="${name}" type="${type}" value="${e(value)}" ${required ? 'required' : ''} maxlength="500"></label>`;
const textarea = (label, name, value = '', rows = 3) => `<label>${label}<textarea name="${name}" rows="${rows}">${e(value)}</textarea></label>`;
function notify(text, error = false) {
  clearTimeout(noticeTimer);
  const notice = document.querySelector('#notice');
  notice.textContent = text;
  notice.className = `visible ${error ? 'error' : ''}`;
  if (!error) noticeTimer = setTimeout(() => { notice.className = ''; }, 6000);
}
function report(error) {
  console.error(error);
  notify(error.message || 'No se pudo completar la operación. Inténtalo otra vez y conserva un respaldo.', true);
}
function validateProjects(records) {
  const valid = [], incompatible = [];
  for (const record of records) {
    try { valid.push(validateProject(record)); }
    catch (error) { console.error('Proyecto local incompatible:', error); incompatible.push(record); }
  }
  incompatibleProjects = incompatible;
  return valid;
}
function incompatibleRecovery(cls = '') {
  if (!incompatibleProjects.length) return '';
  return `<p>Hay ${incompatibleProjects.length} proyecto(s) incompatibles. Permanecen en este navegador; descarga una copia para recuperarlos.</p>${button('download-incompatible', 'Descargar copia de recuperación', cls)}`;
}
function installButton(cls = '') {
  return localInstall && !installed ? button('install-app', 'Instalar aplicación', cls) : '';
}
function offlineIndicator() {
  return localInstall ? `<p data-offline-state role="status">${offlineLabels[offlineState]}</p>` : '';
}
function setOfflineState(state) {
  offlineState = state;
  document.querySelectorAll('[data-offline-state]').forEach(element => { element.textContent = offlineLabels[state]; });
  if (state === 'error') notify('No se pudo preparar el uso sin conexión. Comprueba tu conexión y recarga la aplicación.', true);
}
async function mutate(action, { recordUndo = true, preserveLayoutHistory = false, beforeRender = () => {} } = {}) {
  if (saving) throw new Error('Espera a que termine el guardado anterior.');
  saving = true;
  updateSaveState();
  const before = structuredClone(current);
  const next = structuredClone(current);
  try {
    action(next);
    const actionLabel = next.history.at(-1)?.action || 'Último cambio';
    const changedLayouts = [];
    for (const map of next.savedMaps || []) {
      const nodes = mapScopeNodes(next, map.scope);
      const beforeMap = (before.savedMaps || []).find(m => m.id === map.id);
      const beforeNodes = beforeMap ? mapScopeNodes(before, beforeMap.scope) : [];
      const sigBefore = mapSignature(beforeNodes, scopedEdges(before, new Set(beforeNodes.map(n => n.id))));
      const sigAfter = mapSignature(nodes, scopedEdges(next, new Set(nodes.map(n => n.id))));
      if (map.mapLayout && sigBefore !== sigAfter) {
        if (preserveLayoutHistory && beforeMap?.mapLayout) changedLayouts.push({mapId:map.id, mapLayout:beforeMap.mapLayout});
        map.mapLayout.routes = {};
      }
    }
    if (changedLayouts.length) log(next, 'Rutas de mapa anteriores', JSON.stringify(changedLayouts));
    validateProject(next);
    const saved = await saveProject(next, current.updatedAt);
    current = saved;
    projects = projects.map(p => p.id === saved.id ? saved : p);
    syncChannel?.postMessage({ projectId: saved.id, updatedAt: saved.updatedAt });
    if (recordUndo) {
      undoSnapshot = before;
      undoProjectId = saved.id;
      undoAction = actionLabel;
    } else {
      undoSnapshot = undefined;
      undoProjectId = undefined;
      undoAction = '';
    }
    beforeRender();
    render();
  } catch (error) {
    throw new Error(`No se guardaron los cambios: ${error.message}`, { cause: error });
  } finally { saving = false; updateSaveState(); if (syncPending) refreshSyncedProject(); }
}
function updateSaveState() {
  const status=document.querySelector('#save-state');
  if(status) {
    const file = projectFileState(current?.id);
    const labels = { none:'Solo en este navegador · descarga un respaldo', saved:'Guardado en navegador y archivo', permission:'Archivo requiere permiso · cambios en navegador', pending:'Archivo pendiente · cambios en navegador', writing:'Actualizando archivo…', conflict:'Archivo modificado fuera de TRAMA-QDA', error:'Error al actualizar archivo · cambios en navegador' };
    status.innerHTML=`<span class="local-dot ${['permission','pending','conflict','error'].includes(file.status) ? 'needs-attention' : ''}" aria-hidden="true"></span> ${saving ? 'Guardando cambios…' : labels[file.status]}`;
    status.title = file.message || '';
  }
}
window.addEventListener('trama-file-state', event => {
  if (event.detail.id !== current?.id) return;
  updateSaveState();
  if (event.detail.status === 'error' || event.detail.status === 'conflict') notify(event.detail.message, true);
});
function download(name, content, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function fileName(s) { return s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 100) || 'proyecto'; }
function modal(title, content, onSubmit, submitLabel = 'Guardar') {
  dialog.innerHTML = `<form><header><h2>${title}</h2>${button('close-dialog', 'Cerrar', 'quiet')}</header><div class="dialog-body">${content}</div><footer><button type="button" data-action="close-dialog">Cancelar</button><button type="submit" class="primary">${submitLabel}</button></footer><p class="form-error" role="alert"></p></form>`;
  dialog.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    try { await onSubmit(new FormData(form)); dialog.close(); }
    catch (error) { form.querySelector('.form-error').textContent = error.message; }
    finally { submit.disabled = false; }
  });
  dialog.showModal();
}
function checklist(name, items, selected = []) {
  return items.length ? `<div class="checklist">${items.map(item => `<label><input type="checkbox" name="${name}" value="${e(item.id)}" ${selected.includes(item.id) ? 'checked' : ''}><span>${e(item.name)}</span></label>`).join('')}</div>` : '<p class="muted">No hay elementos disponibles.</p>';
}
function render() {
  dirtyForm = false;
  const previousTranscript = document.querySelector('#transcript');
  const transcriptPosition = previousTranscript ? {documentId:previousTranscript.dataset.document, top:previousTranscript.scrollTop, left:previousTranscript.scrollLeft} : null;
  captureSelection = undefined;
  if (popupMapId) { renderMapWindow(); return; }
  if (!current) { welcome(); return; }
  const canUndo = Boolean(undoSnapshot && current.id === undoProjectId);
  const undoControl = button('undo', '↶ Deshacer', 'quiet light', canUndo
    ? `aria-label="Deshacer: ${e(undoAction)}" title="Deshacer: ${e(undoAction)}"`
    : 'disabled aria-label="Deshacer última acción" title="No hay cambios para deshacer en este proyecto"');
  app.innerHTML = `<div class="shell">
    <aside class="rail">
      <a class="brand" href="#" data-action="home" aria-label="TRAMA-QDA, inicio">${brand}</a>
      <label class="project-switch">Proyecto<select id="project-select">${options(projects, current.id)}</select></label>
      ${button('new-project', '+ Nuevo proyecto', 'new-project')}
      <nav aria-label="Espacios del proyecto">${tabs.map(([id, name]) => `<button type="button" data-tab="${id}" class="${tab === id ? 'active' : ''}" ${tab === id ? 'aria-current="page"' : ''}><span aria-hidden="true">${icon(({documents:FileText,book:Tags,quotes:Quote,map:GitBranch,prompts:SquarePen,review:ClipboardCheck,history:History})[id])}</span>${name}${id === 'documents' ? `<small>${current.documents.length}</small>` : id === 'quotes' ? `<small>${current.quotes.length}</small>` : ''}</button>`).join('')}</nav>
      <div class="rail-bottom"><p id="save-state" role="status"></p><p>El guardado en el navegador no sustituye un respaldo descargado.</p>${offlineIndicator()}<p class="rail-note">${privacySummary}</p>${incompatibleRecovery('quiet light')}${undoControl}<details class="file-actions"><summary>Archivo del proyecto .trama</summary><p>Guardar en archivo conecta un archivo elegido; no sincroniza dispositivos. No lo edites simultáneamente en otro lugar.</p>${button('connect-file','Guardar en archivo .trama','rail-backup')}${button('reconnect-file','Autorizar archivo conectado','quiet light')}${button('backup-trama','Descargar archivo .trama','quiet light')}</details>${button('backup', '↓ Descargar respaldo', 'rail-backup')}${button('restore', 'Restaurar respaldo', 'quiet light')}${installButton('quiet light')}${button('help', 'Guía y privacidad', 'quiet light')}</div>
    </aside>
    <main>
      <header class="topbar"><div><h1>${e(current.name)}</h1><p>${e(current.question || 'Define tu pregunta de investigación en los ajustes del proyecto.')}</p></div>${button('edit-project', 'Ajustes', 'quiet')}</header>
      <div class="page-heading"><div><h2>${tabs.find(t => t[0] === tab)[1]}</h2><p>${({documents:'De la voz a la evidencia. Selecciona un fragmento y asígnale códigos.',book:'Define, organiza y afina tu interpretación sin perder el origen.',quotes:'Sigue el recorrido categoría → código → cita → documento.',map:'Abre uno o varios mapas en ventanas propias, conectadas en vivo con el proyecto.',prompts:'Preguntas elegidas, corpus acotado. Tú decides el alcance de cada solicitud.',review:'Propuestas externas y decisiones de revisión.',history:'Registro de cambios y solicitudes de este proyecto.'})[tab]}</p></div><div class="actions">${tabActions()}</div></div>
      <section id="workspace">${({documents:documentsView, book:bookView, quotes:quotesView, map:mapSelectorView, prompts:promptsView, review:reviewView, history:historyView})[tab]()}</section>
      <footer class="workspace-footer">TRAMA-QDA · Trabajo local, interpretación humana.<span>${current.codes.length} códigos · ${current.categories.length} categorías · ${current.quotes.length} citas</span></footer>
    </main></div>`;
  if (tab === 'documents') {
    setupSelection();
    const transcript = document.querySelector('#transcript');
    if (transcript && transcriptPosition?.documentId === transcript.dataset.document) {
      transcript.scrollTop = transcriptPosition.top;
      transcript.scrollLeft = transcriptPosition.left;
    }
    filterCodingCodes();
  }
  if (tab === 'book') filterBookCodes();
  if (tab === 'prompts') setupPrompt();
  updateSaveState();
}
function tabActions() {
  if (tab === 'documents') return button('paste-document', 'Pegar entrevista') + button('import-document', '↑ Importar TXT / DOCX', 'primary');
  if (tab === 'book') return `<div class="actions" role="group" aria-label="Exportación del libro de códigos"><label><span class="sr-only">Formato del libro de códigos</span><select id="book-format">${options(codebookFormats, bookFormat)}</select></label>${button('export-book', 'Exportar libro', '', exportingBook ? 'disabled' : '')}</div>` + button('merge-codes', 'Fusionar códigos', '', current.codes.length < 2 ? 'disabled aria-describedby="merge-unavailable" title="Necesitas al menos dos códigos para fusionar"' : '') + (current.codes.length < 2 ? '<span id="merge-unavailable" class="muted">Necesitas al menos dos códigos para fusionar.</span>' : '') + button('new-category', '+ Categoría') + button('new-code', '+ Código', 'primary');
  if (tab === 'quotes') return button('export-quotes', '↓ Matriz CSV') + button('export-report', '↓ Insertos HTML', 'primary');
  if (tab === 'map') return button('new-map', '+ Crear mapa', 'primary');
  if (tab === 'review' || tab === 'prompts') return button('import-results', '↑ Importar resultados JSON', 'primary');
  return '';
}
function welcome() {
  app.innerHTML = `<main class="welcome">
    <header class="welcome-header"><div class="brand dark">${brand}</div><div class="welcome-release"><span>Versión <b>${e(appVersion)}</b></span>${button('release-notes', 'Novedades', '', 'aria-haspopup="dialog" aria-controls="release-dialog"')}</div></header>
    <div class="welcome-intro"><h1>Tu espacio de investigación</h1><p>Lee, codifica y conecta entrevistas sin perder el origen de la evidencia.</p></div>
    <div class="welcome-grid"><section class="project-desk" aria-labelledby="home-project-title"><div id="home-projects"></div></section>
      <aside class="home-actions"><h2>Empezar o recuperar</h2><p>Crea una investigación nueva o restaura una copia independiente desde un respaldo JSON o .trama.</p><div class="actions">${button('new-project', 'Crear mi proyecto', 'primary')}${button('restore', 'Restaurar un respaldo')}</div><p>Las entrevistas TXT o DOCX se importan dentro de un proyecto.</p><div class="home-secondary">${button('demo', 'Explorar un ejemplo')}${button('help', 'Guía y privacidad')}${installButton()}<div class="home-feedback-shortcut"></div></div><p class="muted">El ejemplo contiene solo datos ficticios.</p>${offlineIndicator()}</aside></div>
    <section class="privacy-strip"><h2>Tu trabajo permanece en este navegador</h2><p>El guardado local no sustituye un respaldo. Descarga copias JSON o .trama y guárdalas de forma segura: borrar los datos del navegador puede eliminar los proyectos. Un archivo .trama conectado es opcional y no sincroniza dispositivos.</p><p>No hay cuentas, servidores para entrevistas ni IA integrada. Los prompts se preparan localmente; revisa anonimización y consentimientos antes de compartirlos en un chat externo.</p><div id="home-recovery">${incompatibleRecovery()}</div></section></main>`;
  renderHomeProjects();
  mountFeedback(app.querySelector('.welcome'), appVersion, releaseNotes);
}
function sortedProjects() {
  return [...projects].sort((a, b) => {
    const aTime = Date.parse(a.updatedAt), bTime = Date.parse(b.updatedAt);
    const aValid = Number.isFinite(aTime), bValid = Number.isFinite(bTime);
    return (bValid - aValid) || (aValid && bValid ? bTime - aTime : 0) || a.id.localeCompare(b.id);
  });
}
function projectUpdated(project) {
  const timestamp = Date.parse(project.updatedAt);
  return Number.isFinite(timestamp) ? `Modificado: ${e(new Date(timestamp).toLocaleString('es-CL'))}` : 'Fecha de modificación no disponible';
}
function renderHomeProjects() {
  const container = document.querySelector('#home-projects');
  if (!container) return;
  const [recent, ...others] = sortedProjects();
  container.innerHTML = `<h2 id="home-project-title">Tus proyectos</h2>${recent
    ? `<article class="recent-project"><p class="project-date">${projectUpdated(recent)}</p><h3>${e(recent.name)}</h3><p>${e(recent.question || 'Sin pregunta de investigación registrada.')}</p>${button('open-project', 'Abrir proyecto', 'primary', `data-id="${e(recent.id)}"`)}</article>${others.length ? `<h3 class="other-projects-title">Otros proyectos</h3><ul class="home-project-list">${others.map(project => `<li><div><strong>${e(project.name)}</strong><small>${projectUpdated(project)}</small></div>${button('open-project', 'Abrir', '', `data-id="${e(project.id)}" aria-label="Abrir proyecto ${e(project.name)}"`)}</li>`).join('')}</ul>` : ''}`
    : `<div class="home-empty"><h3>Comienza tu investigación</h3><p>Aún no hay proyectos en este navegador. Crea uno, restaura un respaldo o explora el ejemplo ficticio.</p></div>`}`;
}
function hasCodingDraft() {
  const form = document.querySelector('#coding-form');
  if (!form) return false;
  return Boolean(selection?.documentId === docId || hasCodingFields(form));
}
function hasCodingFields(form = document.querySelector('#coding-form')) {
  return Boolean(form && (form.querySelector('input[name="codeIds"]:checked, input[name="researchQuestionIds"]:checked') || form.elements.memo.value.trim()));
}
function confirmDiscardCoding() {
  return !hasCodingDraft() || window.confirm('La selección y la codificación en preparación no se han guardado. ¿Quieres descartarlas y continuar?');
}
function showReleaseNotes() {
  releaseDialog.querySelector('.release-history').innerHTML = releaseNotes.map(({version, changes}) =>
    `<section class="release-entry"><h3>Versión ${e(version)}${version === appVersion ? ' <span>En uso</span>' : ''}</h3><ul>${changes.map(change => `<li>${e(change)}</li>`).join('')}</ul></section>`
  ).join('');
  releaseDialog.showModal();
}
function documentsView() {
  if (!current.documents.length) return empty('Empieza por una entrevista', 'Importa un DOCX o TXT, o pega la transcripción. Se conserva el texto importado para anclar las citas; el archivo binario original no se almacena.', button('import-document', 'Importar entrevista', 'primary') + button('paste-document', 'Pegar texto'));
  let doc = current.documents.find(d => d.id === docId) || current.documents[0];
  docId = doc.id;
  return `<div class="reading-layout">
    <aside class="document-list"><h3>Corpus <span>${current.documents.length}</span></h3>${current.documents.map(d => `<button type="button" data-action="select-document" data-id="${e(d.id)}" class="document-item ${d.id === docId ? 'selected' : ''}" aria-pressed="${d.id === docId}"><strong>${e(d.name)}</strong><small>${paragraphs(d).length} párrafos · ${current.quotes.filter(q => q.documentId === d.id).length} citas</small></button>`).join('')}</aside>
    <div class="source-panel"><div class="source-toolbar"><strong>${e(doc.name)}</strong><label class="search"><span class="sr-only">Buscar en documento</span><input id="document-search" type="search" placeholder="Buscar en el texto…" value="${e(documentSearch)}"></label>${button('delete-document','Eliminar documento','quiet danger',`data-id="${doc.id}"`)}</div><div class="transcript" id="transcript" data-document="${doc.id}">${transcriptRows(doc)}</div></div>
    <aside class="inspector"><h3>Codificar selección</h3><div id="selection-preview">${selection?.documentId === docId ? `<blockquote>${e(doc.text.slice(selection.start, selection.end))}</blockquote><small>${selection.end-selection.start} caracteres · ${e(location(current,{documentId:docId,start:selection.start,end:selection.end}))}</small>` : '<p class="muted">Selecciona texto con el ratón o el teclado en la entrevista.</p>'}</div><p class="muted">Al crear un código desde una selección, se crea una cita vinculada automáticamente. También puedes asignar códigos existentes desde aquí. El texto subrayado en el documento ya está codificado.</p><form id="coding-form"><fieldset><legend>Códigos</legend><label class="code-search">Buscar códigos para asignar<input id="coding-search" type="search" placeholder="Buscar código…" value="${e(codingSearch)}"></label>${checklist('codeIds', current.codes)}<p id="coding-no-results" class="muted" hidden>Sin códigos coincidentes. Los códigos seleccionados permanecen asignados.</p></fieldset>${button('new-code', selection?.documentId === docId ? '+ Crear código y citar selección' : '+ Crear código', 'quiet')}<fieldset><legend>Preguntas / objetivos vinculados (opcional)</legend>${checklist('researchQuestionIds',researchItems())}</fieldset>${textarea('Memo de la cita (opcional)', 'memo', '', 3)}<button class="primary full" type="submit">Guardar cita y codificación</button></form><hr><h3>Conserva el contexto</h3><p class="muted">Una cita puede tener varios códigos. Las ubicaciones se refieren al texto importado, no a las páginas de Word.</p></aside>
    </div>`;
}
function transcriptRows(doc) {
  const matching = documentSearch.trim().toLocaleLowerCase();
  return paragraphs(doc).filter(part => !matching || part.text.toLocaleLowerCase().includes(matching)).map(part => {
    const quotes = current.quotes.filter(q => q.documentId === doc.id && q.end > part.start && q.start < part.end);
    return `<div class="paragraph-row"><span class="paragraph-number" title="Párrafo ${part.number}">${part.number}</span><p data-start="${part.start}" data-end="${part.end}">${highlightText(doc.text, part, quotes)}</p><span class="paragraph-codes">${[...new Set(quotes.flatMap(q => q.codeIds))].map(id => { const c = findCode(id); return c ? `<button type="button" class="tiny-tag" style="--code-color:${c.color}" data-action="code-quotes" data-id="${c.id}">${e(c.name)}</button>` : ''; }).join('')}</span></div>`;
  }).join('') || '<p class="muted">No hay párrafos que coincidan.</p>';
}
function highlightText(text, part, quotes) {
  const points = [...new Set([part.start, part.end, ...quotes.flatMap(q => [Math.max(part.start, q.start), Math.min(part.end, q.end)])])].sort((a,b) => a-b);
  return points.slice(0,-1).map((start,i) => {
    const end = points[i+1];
    return quotes.some(q => q.start < end && q.end > start) ? `<mark class="coded-text">${e(text.slice(start,end))}</mark>` : e(text.slice(start,end));
  }).join('');
}
function setupSelection() {
  const transcript = document.querySelector('#transcript');
  if (!transcript) return;
  const capture = () => {
    const selected = window.getSelection();
    if (!selected || selected.isCollapsed || !selected.rangeCount) return;
    const range = selected.getRangeAt(0);
    if (!transcript.contains(range.startContainer) || !transcript.contains(range.endContainer)) return;
    const point = (node, offset) => {
      const el = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement).closest('p[data-start]');
      if (!el) throw new Error('Selecciona solo el texto de la entrevista, no las etiquetas.');
      const prefix = document.createRange();
      prefix.setStart(el,0);
      prefix.setEnd(node, offset);
      return Number(el.dataset.start) + prefix.toString().length;
    };
    captureSelection = capture;
    try {
      const start = point(range.startContainer, range.startOffset);
      const end = point(range.endContainer, range.endOffset);
      if (end <= start) return;
      if (documentSearch.trim() && paragraphs(current.documents.find(d => d.id === docId)).filter(part => part.start < end && part.end > start).some(part => !part.text.toLocaleLowerCase().includes(documentSearch.trim().toLocaleLowerCase()))) throw new Error('Quita el filtro de búsqueda para seleccionar entre párrafos no consecutivos.');
      selection = { documentId: docId, start, end };
      document.querySelector('#selection-preview').innerHTML = `<blockquote>${e(current.documents.find(d => d.id === docId).text.slice(start,end))}</blockquote><small>${end-start} caracteres · ${e(location(current, selection))}</small>`;
      const createCodeButton = document.querySelector('#coding-form [data-action="new-code"]');
      if (createCodeButton) createCodeButton.textContent = '+ Crear código y citar selección';
    } catch (error) { report(error); }
  };
  transcript.addEventListener('mouseup', capture);
  transcript.addEventListener('keyup', capture);
  document.querySelector('#coding-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      if (!selection || selection.documentId !== docId) throw new Error('Selecciona primero un fragmento de esta entrevista.');
      const form = new FormData(event.currentTarget);
      await mutate(p => addQuote(p, selection.documentId, selection.start, selection.end, form.getAll('codeIds'), form.get('memo').trim(),form.getAll('researchQuestionIds')), { beforeRender: () => { selection = null; } });
      notify('Cita y códigos guardados en este navegador.');
    } catch (error) { report(error); }
  });
}
function bookView() {
  if (!current.codes.length && !current.categories.length) return empty('Un libro que crece con tu análisis', 'Crea códigos inductivos o registra tu libro deductivo con definiciones y criterios de inclusión y exclusión.', button('new-code', 'Crear primer código', 'primary'));
  return `<div class="book-search"><label>Buscar códigos en el libro<input id="book-search" type="search" placeholder="Buscar código…" value="${e(bookSearch)}"></label></div><div class="book-layout"><aside class="category-list"><h3>Categorías mayores</h3>${current.categories.map(c => `<div class="category-entry"><span class="code-dot" style="background:${c.color}"></span><div><strong>${e(c.name)}</strong><p>${e(c.description)}</p><small>${current.codes.filter(code => code.categoryId === c.id).length} códigos</small><div class="actions">${button('edit-category', 'Editar', 'quiet', `data-id="${c.id}"`)}${button('delete-category', 'Eliminar', 'quiet danger', `data-id="${c.id}" aria-label="Eliminar categoría ${e(c.name)}"`)}</div></div></div>`).join('') || '<p class="muted">Todavía no hay categorías. Puedes codificar primero y agrupar después.</p>'}</aside>
  <div class="code-table"><table><thead><tr><th>Código / jerarquía</th><th>Definición y criterios</th><th>Citas</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>${current.codes.map(c => `<tr><td><span class="tag" style="--code-color:${c.color}">${e(c.name)}</span><small class="path">${e(codePath(current, c.id))}</small></td><td><p>${e(c.description || 'Sin definición')}</p><small><strong>Incluir:</strong> ${e(c.inclusion || 'Sin definir')}<br><strong>Excluir:</strong> ${e(c.exclusion || 'Sin definir')}</small></td><td>${button('code-quotes', String(current.quotes.filter(q => q.codeIds.includes(c.id)).length), 'count-button', `data-id="${c.id}" aria-label="Ver citas de ${e(c.name)}"`)}</td><td>${button('edit-code', 'Editar', 'quiet', `data-id="${c.id}"`)}${button('delete-code', 'Eliminar', 'quiet danger', `data-id="${c.id}" aria-label="Eliminar código ${e(c.name)}"`)}</td></tr>`).join('')}</tbody></table><p id="book-no-results" class="muted search-empty" hidden>Sin códigos coincidentes.</p></div></div>`;
}
function filterBookCodes() {
  const rows = [...document.querySelectorAll('.code-table tbody tr')];
  const query = bookSearch.trim().toLocaleLowerCase();
  rows.forEach(row => { row.hidden = !row.cells[0].textContent.toLocaleLowerCase().includes(query); });
  const message = document.querySelector('#book-no-results');
  if (message) message.hidden = !query || rows.some(row => !row.hidden);
}
function filterCodingCodes() {
  const labels = [...document.querySelectorAll('#coding-form input[name="codeIds"]')].map(input => input.closest('label'));
  const query = codingSearch.trim().toLocaleLowerCase();
  labels.forEach(label => { label.hidden = !label.textContent.toLocaleLowerCase().includes(query); });
  const message = document.querySelector('#coding-no-results');
  if (message) message.hidden = !query || labels.some(label => !label.hidden);
}
function filteredQuotes() {
  return current.quotes.filter(q => (!quoteFilter || q.codeIds.includes(quoteFilter)) && (!categoryFilter || q.codeIds.some(id => findCode(id)?.categoryId === categoryFilter)) && (!researchFilter || (q.researchQuestionIds || []).includes(researchFilter)) && (!quoteSearch || `${q.text} ${q.memo} ${location(current,q)}`.toLocaleLowerCase().includes(quoteSearch.toLocaleLowerCase())));
}
function quotesView() {
  if (!current.quotes.length) return empty('Aquí empieza la trazabilidad', 'Guarda una cita desde Documentos. Después podrás volver al origen, reorganizar códigos y exportar insertos para tu informe.', button('go-documents', 'Ir a Documentos', 'primary'));
  const quotes = filteredQuotes();
  return `<div class="filterbar"><label>Filtrar por grupo / categoría<select id="category-filter">${options(current.categories, categoryFilter, 'Todos los grupos')}</select></label><label>Filtrar por código<select id="quote-filter">${options(current.codes, quoteFilter, 'Todos los códigos')}</select></label><label>Pregunta / objetivo<select id="research-filter">${options((current.researchQuestions||[]).map(q=>({id:q.id,name:`${q.text}${q.archived?' (archivado)':''}`})),researchFilter,'Todos')}</select></label><label>Buscar citas o memos<input type="search" id="quote-search" value="${e(quoteSearch)}" placeholder="Texto, entrevista o memo…"></label><span>${quotes.length} de ${current.quotes.length} citas</span></div><div class="quote-list">${quotes.map(q => `<article class="quote-card" id="quote-${q.id}"><header><span>${e(location(current,q))}</span>${button('source', 'Ver en contexto ↗', 'quiet', `data-id="${q.id}"`)}</header><blockquote>${e(q.text)}</blockquote><div class="quote-paths">${q.codeIds.map(id => `<span class="tag" style="--code-color:${findCode(id).color}">${e(codePath(current,id))}</span>`).join('')}</div>${researchText(q)?`<p class="memo"><strong>Preguntas / objetivos:</strong> ${e(researchText(q))}</p>`:''}${q.memo ? `<p class="memo"><strong>Memo:</strong> ${e(q.memo)}</p>` : ''}<footer><small>ID de cita: ${q.id}</small><div>${button('edit-quote', 'Editar códigos / memo', 'quiet', `data-id="${q.id}"`)}${button('delete-quote', 'Eliminar cita', 'quiet danger', `data-id="${q.id}"`)}</div></footer></article>`).join('') || empty('Sin coincidencias', 'Cambia los filtros para ver otras citas.')}</div>`;
}
function codeDialog(id) {
  const selectionToCode = !id && tab === 'documents' && selection?.documentId === docId ? {...selection} : null;
  const c = id ? findCode(id) : { name:'', description:'', inclusion:'', exclusion:'', color:colors[current.codes.length % colors.length], categoryId:null, parentId:null };
  const descendants = new Set(id ? [id] : []);
  let changed = true;
  while (changed) {
    changed = false;
    current.codes.forEach(code => { if (descendants.has(code.parentId) && !descendants.has(code.id)) { descendants.add(code.id); changed = true; } });
  }
  const quoteFields = selectionToCode ? `${textarea('Memo de la cita (opcional)','quoteMemo','')}<fieldset><legend>Preguntas / objetivos vinculados (opcional)</legend>${checklist('researchQuestionIds',researchItems())}</fieldset>` : '';
  modal(id ? 'Editar código' : 'Nuevo código', `${input('Nombre del código', 'name', c.name, true)}${textarea('Definición', 'description', c.description)}<div class="form-grid">${textarea('Criterios de inclusión','inclusion',c.inclusion)}${textarea('Criterios de exclusión','exclusion',c.exclusion)}</div><div class="form-grid"><label>Categoría mayor<select name="categoryId">${options(current.categories,c.categoryId,'Sin categoría')}</select></label><label>Código padre (subcódigo)<select name="parentId">${options(current.codes.filter(code => !descendants.has(code.id)),c.parentId,'Sin código padre')}</select></label></div>${input('Color', 'color', c.color, true, 'color')}${quoteFields}<p class="muted">Cambiar una agrupación conserva las citas y registra el cambio. La categoría se asigna explícitamente a cada código, también a los subcódigos.</p>`, async form => {
    const name = form.get('name').trim();
    if (!name) throw new Error('Escribe un nombre.');
    if (current.codes.some(code => code.id !== id && code.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error('Ya existe un código con ese nombre. Reutilízalo o distingue su significado.');
    await mutate(p => {
      const value = { id: id || uid(), name, description:form.get('description').trim(), inclusion:form.get('inclusion').trim(), exclusion:form.get('exclusion').trim(), categoryId:form.get('categoryId') || null, parentId:form.get('parentId') || null, color:form.get('color') };
      if (id) p.codes[p.codes.findIndex(code => code.id === id)] = value;
      else p.codes.push(value);
      if (selectionToCode) {
        const quote = addQuote(p, selectionToCode.documentId, selectionToCode.start, selectionToCode.end, [value.id], form.get('quoteMemo').trim(), form.getAll('researchQuestionIds'));
        log(p, 'Código creado y cita codificada', JSON.stringify({codeId:value.id,quoteId:quote.id}));
      } else log(p, id ? 'Código actualizado' : 'Código creado', JSON.stringify(value));
    }, { beforeRender: () => { if (selectionToCode) selection = null; } });
    if (selectionToCode) notify('Código creado y cita vinculada al fragmento seleccionado.');
  });
}
function categoryDialog(id) {
  const cat = current.categories.find(c => c.id === id) || { name:'', description:'', color:colors[current.categories.length % colors.length] };
  modal(id ? 'Editar categoría' : 'Nueva categoría mayor', `${input('Nombre','name',cat.name,true)}${textarea('Definición / principio de agrupación','description',cat.description)}${input('Color','color',cat.color,true,'color')}`, async form => {
    const name = form.get('name').trim();
    if (!name) throw new Error('Escribe un nombre.');
    if (current.categories.some(c => c.id !== id && c.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error('Ya existe una categoría con ese nombre.');
    await mutate(p => {
      const value = {id:id || uid(), name, description:form.get('description').trim(), color:form.get('color')};
      if (id) p.categories[p.categories.findIndex(c => c.id === id)] = value;
      else p.categories.push(value);
      log(p, id ? 'Categoría actualizada' : 'Categoría creada', JSON.stringify(value));
    });
  });
}
function mergeDialog() {
  modal('Fusionar códigos', `<p>Selecciona al menos dos códigos. Puedes conservar uno existente o crear un destino nuevo. Los códigos de origen se retirarán; sus definiciones, criterios, colores y agrupaciones quedarán en la bitácora.</p>
    <fieldset><legend>Códigos a fusionar</legend>${checklist('sourceIds',current.codes)}</fieldset>
    <label>Destino<select name="existingId">${options(current.codes,'','Crear código nuevo')}</select></label>
    ${input('Nombre del destino nuevo','name')}${textarea('Definición del destino nuevo','description')}${textarea('Criterios de inclusión del destino nuevo','inclusion')}${textarea('Criterios de exclusión del destino nuevo','exclusion')}
    <p id="merge-impact" role="status"></p><p class="muted">Las citas y relaciones se trasladarán sin duplicar asignaciones. Los subcódigos pasarán al destino. Las posiciones de origen se guardarán en la bitácora y las rutas de mapas afectados se descartarán; podrás volver a organizarlos. El destino nuevo hereda categoría, padre y color del primer código. Las solicitudes históricas, las relaciones internas o duplicadas y las agrupaciones incompatibles bloquean la fusión.</p>
    <label><input type="checkbox" name="confirm" required> Confirmo la fusión y sus efectos indicados arriba.</label>`, async form => {
    const sourceIds = form.getAll('sourceIds');
    const destination = {existingId:form.get('existingId'),name:form.get('name'),description:form.get('description'),inclusion:form.get('inclusion'),exclusion:form.get('exclusion')};
    await mutate(p => mergeCodes(p,sourceIds,destination), {preserveLayoutHistory:true});
    quoteFilter = ''; categoryFilter = '';
    notify('Códigos fusionados. Los metadatos de origen están en la bitácora.');
  }, 'Fusionar códigos');
  const form = dialog.querySelector('form');
  const updateImpact = () => {
    const data = new FormData(form);
    const ids = new Set(data.getAll('sourceIds'));
    if (data.get('existingId')) ids.add(data.get('existingId'));
    const names = current.codes.filter(c => ids.has(c.id)).map(c => c.name);
    const quotes = current.quotes.filter(q => q.codeIds.some(id => ids.has(id))).length;
    const relations = current.relations.filter(r => ids.has(r.source) || ids.has(r.target)).length;
    const destination = current.codes.find(c => c.id === data.get('existingId'));
    dialog.querySelector('#merge-impact').textContent = `${names.length} códigos: ${names.join(', ') || 'ninguno'}. Destino: ${destination?.name || data.get('name') || 'nuevo código sin nombre'}. Afecta ${quotes} citas y ${relations} relaciones.`;
    form.elements.confirm.checked = false;
  };
  form.addEventListener('change', event => { if (event.target.name !== 'confirm') updateImpact(); });
  form.addEventListener('input', event => { if (event.target.name === 'name') updateImpact(); });
  updateImpact();
}
function projectDialog(edit = false) {
  const bank=edit?activeResearch():[];
  modal(edit ? 'Ajustes del proyecto' : 'Crear proyecto', `${input('Nombre del proyecto','name',edit ? current.name : '',true)}${textarea('Pregunta u objetivo de investigación','question',edit ? current.question : '')}${textarea('Banco de preguntas (una por línea)','researchQuestions',bank.filter(q=>q.kind==='Pregunta').map(q=>q.text).join('\n'),4)}${textarea('Banco de objetivos (uno por línea)','researchObjectives',bank.filter(q=>q.kind==='Objetivo').map(q=>q.text).join('\n'),4)}<p class="muted">Registrar el banco completo no lo envía a la IA. Selecciona después los elementos pertinentes en cada prompt y cita. Quitar o reformular un elemento archiva su versión anterior para conservar referencias.</p><p class="muted">Los datos se guardan en este navegador. No uses modo incógnito y conserva respaldos fuera del equipo.</p>`, async form => {
    const name = form.get('name').trim();
    if (!name) throw new Error('Escribe un nombre para el proyecto.');
    if (edit) await mutate(p => { p.name = name; p.question = form.get('question').trim(); updateResearchBank(p,form.get('researchQuestions'),form.get('researchObjectives')); log(p,'Proyecto y banco de investigación actualizados',JSON.stringify({name,researchQuestions:p.researchQuestions})); });
    else {
      const p = project(name,form.get('question').trim());
      updateResearchBank(p,form.get('researchQuestions'),form.get('researchObjectives'));
      log(p,'Proyecto creado',name);
      const saved = await saveProject(p);
      projects.push(saved); syncChannel?.postMessage({ projectId: saved.id, updatedAt: saved.updatedAt }); current = saved; resetView(); render();
    }
  }, edit ? 'Guardar ajustes' : 'Crear proyecto');
}
function resetView() { docId = undefined; selection = null; quoteFilter = ''; categoryFilter = ''; quoteSearch = ''; bookSearch = ''; codingSearch = ''; researchFilter = ''; documentSearch = ''; lastPrompt = ''; lastPromptId = undefined; mapConnecting = false; mapSource = undefined; tab = 'documents'; }
async function importDocument() {
  const files = await chooseFiles('.txt,.docx',true);
  if (!files.length) return;
  notify('Leyendo documentos en tu equipo…');
  const docs = [];
  for (const file of files) {
    if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name}: el tamaño máximo es 20 MB. Divide el documento.`);
    let text;
    if (/\.docx$/i.test(file.name)) {
      const mammoth = await import('mammoth/mammoth.browser');
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      if (result.messages.length) notify(`Aviso al leer ${file.name}: ${result.messages.map(m => m.message).join(' ')}`, true);
      text = result.value;
    } else if (/\.txt$/i.test(file.name)) text = await file.text();
    else throw new Error('Formato no admitido. Importa TXT UTF-8 o DOCX.');
    text = text.replace(/\r\n?/g,'\n').replace(/\u0000/g,'');
    if (!text.trim()) throw new Error(`${file.name} no contiene texto legible. Si es un escaneo, necesita OCR antes de importarlo.`);
    docs.push({ id:uid(), name:file.name, text, createdAt:now() });
  }
  await mutate(p => { p.documents.push(...docs); docs.forEach(d => log(p,'Documento importado',d.name)); });
  docId = docs[0].id; selection = null; render();
  notify(`${docs.length} documento(s) importado(s). El texto se guarda localmente.`);
}
function chooseFiles(accept, multiple = false) {
  return new Promise(resolve => {
    const picker = document.createElement('input');
    picker.type = 'file'; picker.accept = accept; picker.multiple = multiple;
    picker.addEventListener('change', () => resolve([...picker.files]), {once:true});
    picker.addEventListener('cancel', () => resolve([]), {once:true});
    picker.click();
  });
}
function pasteDocument() {
  modal('Pegar entrevista', `${input('Nombre de la entrevista','name','',true)}${textarea('Transcripción','text','',12)}<p class="muted">El texto fuente no se edita después de importarlo para no desplazar las citas. Conserva también tu archivo original.</p>`, async form => {
    const text = form.get('text').replace(/\r\n?/g,'\n');
    if (!text.trim() || !form.get('name').trim()) throw new Error('Completa el nombre y la transcripción.');
    const d = {id:uid(), name:form.get('name').trim(), text, createdAt:now()};
    await mutate(p => { p.documents.push(d); log(p,'Documento pegado',d.name); });
    docId = d.id; selection = null; render();
  }, 'Importar texto');
}
function editQuote(id) {
  const q = current.quotes.find(q => q.id === id);
  modal('Revisar cita', `<blockquote>${e(q.text)}</blockquote><p class="muted">${e(location(current,q))}</p><fieldset><legend>Códigos asignados</legend>${checklist('codeIds',current.codes,q.codeIds)}</fieldset><fieldset><legend>Preguntas / objetivos vinculados</legend>${checklist('researchQuestionIds',(current.researchQuestions||[]).filter(r=>!r.archived||(q.researchQuestionIds||[]).includes(r.id)).map(r=>({id:r.id,name:`${r.kind}: ${r.text}${r.archived?' (archivado)':''}`})),q.researchQuestionIds||[])}</fieldset>${textarea('Memo analítico','memo',q.memo,4)}`, async form => {
    if (!form.getAll('codeIds').length) throw new Error('Asigna al menos un código, o elimina la cita desde el listado.');
    await mutate(p => { const quote = p.quotes.find(q => q.id === id); quote.codeIds = form.getAll('codeIds'); quote.researchQuestionIds=form.getAll('researchQuestionIds'); quote.memo = form.get('memo').trim(); log(p,'Cita revisada',JSON.stringify(quote)); });
  });
}
function exportRows() {
  return filteredQuotes().flatMap(q => q.codeIds.map(id => [current.name, codePath(current,id), id, q.id, q.text, location(current,q), q.memo,researchText(q)]));
}
function exportReport() {
  const quotes = filteredQuotes();
  if (!quotes.length) throw new Error('No hay citas en este filtro para exportar.');
  const researchFilterLabel = (current.researchQuestions || []).find(q=>q.id===researchFilter)?.text;
  const html = `<!doctype html><html lang="es"><meta charset="utf-8"><title>${e(current.name)}</title><style>body{font-family:Calibri,Arial,sans-serif;max-width:850px;margin:40px auto;line-height:1.6;color:#172d3a}article{margin:28px 0;page-break-inside:avoid}blockquote{font-size:18px}small{overflow-wrap:anywhere}h2{font-size:16px}</style><h1>${e(current.name)}</h1><p>${e(current.question)}</p><p>Exportado: ${e(new Date().toLocaleString('es-CL'))}. ${quotes.length} citas. ${e(quoteFilter ? `Filtro: ${findCode(quoteFilter).name}.` : '')} ${e(researchFilterLabel ? `Pregunta / objetivo: ${researchFilterLabel}.` : '')} ${e(quoteSearch ? `Búsqueda: ${quoteSearch}.` : '')}</p>${quotes.map(q => `<article><h2>${q.codeIds.map(id => e(codePath(current,id))).join('<br>')}</h2><blockquote>“${e(q.text)}”</blockquote><p>${e(location(current,q))}</p>${researchText(q)?`<p>Preguntas / objetivos: ${e(researchText(q))}</p>`:''}${q.memo ? `<p>Memo: ${e(q.memo)}</p>` : ''}<small>ID cita: ${q.id}</small></article>`).join('')}</html>`;
  download(`${fileName(current.name)}-insertos.html`,html,'text/html;charset=utf-8');
  notify('Insertos descargados. Ábrelos en Word o en el navegador; puedes imprimir a PDF.');
}
function quickRelationsView(scopeNodes) {
  const nodes=scopeNodes.map(node=>({...node,kind:node.kind==='category'?'Categoría':'Código'}));
  const picker=name=>`<label class="quick-search"><span class="sr-only">${name==='source'?'Buscar origen':'Buscar destino'}</span><input type="search" data-node-search="${name}" placeholder="Buscar código o categoría"></label><div class="quick-node-options">${nodes.map(node=>`<label class="quick-node"><input type="radio" name="${name}" value="${node.id}" required><span><small>${node.kind}</small><strong>${e(node.name)}</strong></span><i class="code-dot" style="background:${node.color}" aria-hidden="true"></i></label>`).join('')}</div>`;
  return `<aside class="map-builder"><details class="map-quick" open><summary>Relación rápida</summary><form id="quick-relation-form"><fieldset><legend>Origen</legend>${picker('source')}</fieldset><fieldset><legend>Destino</legend>${picker('target')}</fieldset><fieldset><legend>Vínculo</legend><div class="quick-relation-types">${relationTypes.map((type,index)=>`<label><input type="radio" name="type" value="${e(type)}" ${index===0?'checked':''}><span>${e(type)}</span></label>`).join('')}<label><input type="radio" name="type" value="custom"><span>Texto personalizado</span></label></div></fieldset><label>Nombre personalizado de la relación<input name="customType" maxlength="120" disabled></label>${textarea('Fundamento de la relación','memo','',3)}<details class="quick-evidence"><summary>Citas de respaldo</summary>${checklist('quoteIds',current.quotes.map(quote=>({id:quote.id,name:`${location(current,quote)}: ${quote.text.slice(0,100)}`})))}</details><button type="submit" class="primary full">${icon(Plus)}Crear relación</button><p class="form-error" role="alert"></p></form></details><details class="map-classic"><summary>Construcción con desplegables</summary>${button('new-relation','+ Relación','full')}</details></aside>`;
}
function mapSelectorView() {
  const maps = current.savedMaps || [];
  if (!maps.length) return empty('Crea tu primer mapa', 'Un mapa reúne los nodos de una categoría, o los códigos de una pregunta u objetivo, en una ventana propia conectada en vivo con este proyecto. Puedes abrir varios mapas en paralelo.', button('new-map', '+ Crear mapa', 'primary'));
  return `<div class="map-gallery">${maps.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(m => {
    let count = 0, broken = false;
    try { count = mapScopeNodes(current, m.scope).length; } catch { broken = true; }
    return `<article class="map-card"><h3>${e(m.name)}</h3><p>${e(mapScopeLabel(current, m.scope))}</p><p class="muted">${broken ? 'Alcance ya no disponible' : `${count} nodos`} · Actualizado ${new Date(m.updatedAt).toLocaleString('es-CL')}</p><div class="actions">${button('open-map', 'Abrir mapa', 'primary', `data-id="${m.id}"`)}${button('delete-map', 'Eliminar', 'quiet danger', `data-id="${m.id}"`)}</div></article>`;
  }).join('')}</div>`;
}
function newMapDialog() {
  const categories = current.categories;
  const questions = (current.researchQuestions || []).filter(q => !q.archived);
  if (!categories.length && !questions.length) throw new Error('Crea al menos una categoría, o una pregunta u objetivo, antes de crear un mapa.');
  modal('Crear mapa de relaciones', `<label>Nombre del mapa<input name="name" maxlength="120" required placeholder="p. ej., Articulación institucional"></label><fieldset class="map-scope-options"><legend>Alcance del mapa</legend><label><input type="radio" name="scopeType" value="category" ${categories.length ? 'checked' : 'disabled'}><span>Una categoría y sus códigos</span></label><label><input type="radio" name="scopeType" value="research" ${categories.length ? '' : 'checked'} ${questions.length ? '' : 'disabled'}><span>Códigos de una pregunta u objetivo</span></label></fieldset><label data-scope-field="category">Categoría<select name="categoryId">${options(categories, '', 'Seleccionar categoría')}</select></label><label data-scope-field="research" hidden>Pregunta / objetivo<select name="researchId">${options(questions.map(q => ({id:q.id,name:`${q.kind}: ${q.text}`})), '', 'Seleccionar pregunta u objetivo')}</select></label>`, async form => {
    const name = form.get('name').trim();
    if (!name) throw new Error('Escribe un nombre para el mapa.');
    const scopeType = form.get('scopeType');
    const scopeId = scopeType === 'category' ? form.get('categoryId') : form.get('researchId');
    if (!scopeId) throw new Error('Selecciona el alcance del mapa.');
    const id = uid(), stamp = now();
    const win = openMapWindow(id);
    try {
      await mutate(p => { p.savedMaps ??= []; p.savedMaps.push({id,name,scope:{type:scopeType,id:scopeId},positions:{},createdAt:stamp,updatedAt:stamp}); log(p, 'Mapa creado', name); });
      if (win) win.location.href = mapWindowURL(id);
    } catch (error) { win?.close(); delete mapWindows[`${current.id}:${id}`]; throw error; }
  }, 'Crear y abrir');
  const update = () => {
    const type = dialog.querySelector('[name=scopeType]:checked')?.value;
    dialog.querySelector('[data-scope-field=category]').hidden = type !== 'category';
    dialog.querySelector('[data-scope-field=research]').hidden = type !== 'research';
  };
  dialog.querySelectorAll('[name=scopeType]').forEach(input => input.addEventListener('change', update));
  update();
}
function mapWindowURL(mapId) {
  const url = new URL(window.__TRAMA_WINDOW__?.appUrl || window.location.href);
  url.search = `?mapWindow=${encodeURIComponent(mapId)}&project=${encodeURIComponent(current.id)}`;
  return url.toString();
}
function openMapWindow(mapId) {
  const key = `${current.id}:${mapId}`;
  const existing = mapWindows[key];
  if (existing && !existing.closed) { existing.focus(); return existing; }
  const saved = (current.savedMaps || []).some(m => m.id === mapId);
  const win = window.open(saved ? mapWindowURL(mapId) : 'about:blank', `map-${current.id}-${mapId}`, 'width=1180,height=820');
  if (win) mapWindows[key] = win;
  else notify('El navegador bloqueó la ventana emergente. Permite ventanas emergentes para este sitio.', true);
  return win;
}
function renderMapWindow() {
  const map = activeSavedMap();
  if (!current || !map) {
    app.innerHTML = `<main class="welcome"><h1>Este mapa ya no está disponible</h1><p>Puede haber sido eliminado desde la ventana principal.</p><button type="button" data-action="close-map-window">Cerrar ventana</button></main>`;
    return;
  }
  document.title = `${map.name} · TRAMA-QDA`;
  let nodes = [], scopeError;
  try { nodes = mapScopeNodes(current, map.scope); } catch (error) { scopeError = error; }
  const unavailable = scopeError || !nodes.length ? 'disabled' : '';
  app.innerHTML = `<div class="map-window"><header class="map-window-bar"><div class="map-window-title"><strong>${e(map.name)}</strong><span>${e(mapScopeLabel(current, map.scope))}</span><p id="save-state" role="status">${storageLabel()}</p></div><div class="map-window-tools">${mapTip('save-map-window', 'Guardar mapa', 'Renombrar y guardar; los cambios se guardan automáticamente')}${mapTip('connect-map', 'Conectar nodos', 'Selecciona el nodo de origen y luego el de destino', 'square', `${unavailable} aria-pressed="${mapConnecting}"`)}${mapTip('fit-map', 'Ajustar a pantalla', 'Ajustar el mapa a la ventana', 'square', unavailable)}${mapTip('export-map', '↓ Mapa SVG', 'Descargar este mapa como SVG', 'square', unavailable)}${mapTip('export-map-png', '↓ Mapa PNG', 'Descargar este mapa como imagen PNG', 'square', unavailable)}${mapTip('close-map-window', 'Cerrar ventana', 'Cerrar esta ventana', 'square')}</div></header><div class="map-window-body">${scopeError ? empty('Alcance no disponible', e(scopeError.message)) : mapEditorView(map, nodes)}</div></div>`;
  if (!scopeError) setupMapEditor(map, nodes);
}
function mapEditorView(map, nodes) {
  if (!nodes.length) return empty('Sin nodos en este alcance', 'Agrega códigos a esta categoría, o etiqueta citas con esta pregunta u objetivo, desde la ventana principal del proyecto.');
  const nodeIds = new Set(nodes.map(n => n.id));
  const edges = scopedEdges(current, nodeIds);
  const categoryNodes = nodes.filter(n => n.kind === 'category'), codeNodes = nodes.filter(n => n.kind === 'code');
  const categoryRows = Math.ceil(categoryNodes.length / 3);
  const positions = Object.fromEntries(nodes.map(n => {
    const index = n.kind === 'category' ? categoryNodes.findIndex(c => c.id === n.id) : codeNodes.findIndex(c => c.id === n.id);
    const initial = { x: n.kind === 'category' && categoryNodes.length === 1 ? 440 : 70 + (index % 3) * 370, y: 65 + Math.floor(index / 3) * 190 + (n.kind === 'code' ? Math.max(1, categoryRows) * 230 : 0) };
    return [n.id, map.positions[n.id] || initial];
  }));
  const svgNodes = nodes.map(n => {
    const pos = positions[n.id]; const count = current.quotes.filter(q => (map.scope.type !== 'research' || (q.researchQuestionIds || []).includes(map.scope.id)) && (q.codeIds.includes(n.id) || q.codeIds.some(id => findCode(id)?.categoryId === n.id))).length;
    const lines = wrap(n.name,27).slice(0,3);
    return `<g class="map-node" data-node="${n.id}" data-kind="${n.kind}" transform="translate(${pos.x} ${pos.y})" tabindex="0" role="button" aria-label="${e(n.name)}, ${count} citas." style="--code-color:${n.color}"><title>${e(n.name)}</title><rect width="280" height="100" rx="${n.kind==='category'?2:6}" fill="${n.kind === 'category' ? '#16302b' : '#ffffff'}" stroke="${n.color}" stroke-width="${n.kind === 'category' ? 2 : 1}"/><text x="16" y="21" class="node-kind">${n.kind === 'category' ? 'CATEGORÍA' : 'CÓDIGO'} · ${count} citas</text>${lines.map((line,i) => `<text x="16" y="${43+i*18}" class="node-name" ${line.length>30?'textLength="248" lengthAdjust="spacingAndGlyphs"':''}>${e(line)}</text>`).join('')}</g>`;
  }).join('');
  const routePoints = Object.values(map.mapLayout?.routes || {}).flatMap(route => [...route.points,...(route.label ? [route.label] : [])]);
  const maxX = Math.max(600,...Object.values(positions).map(pos=>pos.x+340),...routePoints.map(point=>point.x+100));
  const maxY = Math.max(450,...Object.values(positions).map(pos=>pos.y+160),...routePoints.map(point=>point.y+60));
  const preset = map.mapLayout?.mode || 'manual';
  const controls = `<div class="map-controls"><label>Organización<select id="map-layout">${mapLayouts.map(layout=>`<option value="${layout.id}" ${preset===layout.id?'selected':''}>${layout.name}</option>`).join('')}</select></label>${button('organize-map',mapOrganizing?'Organizando…':'Organizar mapa','',mapOrganizing?'disabled':'')}<label>Conexiones<select id="map-routing"><option value="straight" ${map.mapLayout?.routing!=='orthogonal'?'selected':''}>Rectas</option><option value="orthogonal" ${map.mapLayout?.routing==='orthogonal'?'selected':''}>Ortogonales</option></select></label><label>Zoom<select id="map-zoom"><option value="1" selected>100%</option><option value="0.75">75%</option><option value="0.5">50%</option><option value="1.25">125%</option></select></label></div>`;
  const svgEdges = edges.map((relation,index) => `<g class="map-edge ${relation.structural?'structural':'editable'}" data-source="${relation.source}" data-target="${relation.target}" data-edge="${relation.id}" ${relation.structural?'':`data-action="edit-relation" data-id="${relation.id}" tabindex="0" role="button" aria-label="Editar relación: ${e(relation.type)}"`}><title>${e(relation.type)}</title><path class="edge-hit" fill="none" stroke="transparent" stroke-width="16"/><path id="edge-${index}" class="edge-path" fill="none" stroke="${relation.structural?'#98adb5':'#486572'}" ${relation.structural?'stroke-dasharray="6 5"':''} stroke-width="1.5" marker-end="url(#arrow)"/><text class="edge-label" text-anchor="middle">${e(relation.type)}</text></g>`).join('');
  return `<div class="map-toolbar">${controls}<span><span class="line-key"></span> Jerarquía del libro <span class="line-key solid"></span> Relación interpretativa</span></div><div class="map-workbench">${quickRelationsView(nodes)}<div class="map-scroll"><svg id="relation-map" xmlns="http://www.w3.org/2000/svg" width="${maxX}" height="${maxY}" viewBox="0 0 ${maxX} ${maxY}" role="img" aria-label="Mapa de categorías y códigos"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#607985"/></marker></defs>${svgEdges}${svgNodes}</svg></div></div><div class="relationship-list"><h3>Relaciones interpretativas <span>${edges.filter(r=>!r.structural).length}</span></h3>${edges.filter(r=>!r.structural).map(relation => `<article><div><strong>${e(findNode(relation.source).name)}</strong> <span>${e(relation.type)} →</span> <strong>${e(findNode(relation.target).name)}</strong><p>${e(relation.memo || 'Sin memo interpretativo')} · ${relation.quoteIds.length} citas de respaldo</p></div>${button('edit-relation','Revisar','quiet',`data-id="${relation.id}"`)}${button('delete-relation','Eliminar','quiet danger',`data-id="${relation.id}"`)}</article>`).join('') || '<p class="muted">Sin relaciones interpretativas en este alcance.</p>'}</div>`;
}
function wrap(text, length) {
  const words = text.split(/\s+/); const lines = [''];
  for (const word of words) {
    const i = lines.length-1;
    if ((lines[i]+' '+word).trim().length > length && lines[i]) lines.push(word);
    else lines[i] = (lines[i]+' '+word).trim();
  }
  return lines;
}
function mapBounds(svg) {
  const boxes = [...svg.querySelectorAll('.map-node,.map-edge')].map(element=>{
    const box=element.getBBox();
    const transform=element.transform.baseVal.consolidate()?.matrix;
    return {x:box.x+(transform?.e || 0),y:box.y+(transform?.f || 0),width:box.width,height:box.height};
  });
  const x=Math.min(0,...boxes.map(box=>box.x))-30, y=Math.min(0,...boxes.map(box=>box.y))-30;
  return {x,y,width:Math.max(500,Math.max(...boxes.map(box=>box.x+box.width))+30-x),height:Math.max(400,Math.max(...boxes.map(box=>box.y+box.height))+30-y)};
}
function mapExportImage() {
  const svg=document.querySelector('#relation-map');
  if(!svg)throw new Error('Primero crea códigos para generar el mapa.');
  const bounds=mapBounds(svg), clone=svg.cloneNode(true);
  clone.setAttribute('viewBox',`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);clone.setAttribute('width',String(bounds.width));clone.setAttribute('height',String(bounds.height));
  clone.querySelectorAll('.edge-hit').forEach(path=>path.remove());
  clone.querySelectorAll('[tabindex]').forEach(element=>{element.removeAttribute('tabindex');element.removeAttribute('data-action');});
  clone.querySelectorAll('text').forEach(text=>{text.setAttribute('font-family','Libre Franklin, Segoe UI, sans-serif');text.setAttribute('font-size',text.classList.contains('node-kind')?'10':text.classList.contains('edge-label')?'11':'14');const category=text.closest('[data-kind=category]');text.setAttribute('fill',category?'#f4f8f5':text.classList.contains('node-kind')?'#5d665f':'#16302b');if(text.classList.contains('node-name'))text.setAttribute('font-weight','600');});
  return {bounds,source:new XMLSerializer().serializeToString(clone)};
}
function exportMap() {
  const {source}=mapExportImage();
  download(`${fileName(activeSavedMap()?.name || current.name)}-mapa.svg`,source,'image/svg+xml');
}
async function exportMapPNG() {
  await document.fonts.ready;
  const {bounds,source}=mapExportImage();
  const scale=Math.min(2,8192/bounds.width,8192/bounds.height,Math.sqrt(24000000/(bounds.width*bounds.height)));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.floor(bounds.width*scale));canvas.height=Math.max(1,Math.floor(bounds.height*scale));
  const context=canvas.getContext('2d');
  if(!context)throw new Error('El navegador no pudo preparar el PNG. Usa la exportación SVG.');
  const url=URL.createObjectURL(new Blob([source],{type:'image/svg+xml;charset=utf-8'}));
  try {
    const image=new Image();
    image.src=url;
    await image.decode();
    context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw new Error('No se pudo generar el PNG. Usa la exportación SVG.');
    const downloadURL=URL.createObjectURL(blob);
    const link=document.createElement('a');link.href=downloadURL;link.download=`${fileName(activeSavedMap()?.name || current.name)}-mapa.png`;link.click();
    setTimeout(()=>URL.revokeObjectURL(downloadURL),1000);
    notify(`Mapa PNG exportado: ${canvas.width} × ${canvas.height} píxeles.`);
  } finally {URL.revokeObjectURL(url);}
}
async function mutateSavedMap(fn) {
  await mutate(p => {
    const map = (p.savedMaps || []).find(m => m.id === popupMapId);
    if (!map) throw new Error('Este mapa ya no existe.');
    fn(p, map);
    map.updatedAt = now();
  });
}
function setupMapEditor(map, nodes) {
  const svg = document.querySelector('#relation-map');
  if (!svg) return;
  setupQuickRelations(svg);
  const positions = {};
  svg.querySelectorAll('[data-node]').forEach(node => {
    const transform = node.transform.baseVal.getItem(0).matrix;
    positions[node.dataset.node] = {x:transform.e,y:transform.f};
  });
  let useSavedRoutes = true;
  const updateEdges = () => svg.querySelectorAll('.map-edge').forEach(edge => {
    const a=positions[edge.dataset.source], b=positions[edge.dataset.target];
    const route = useSavedRoutes ? map.mapLayout?.routes?.[edge.dataset.edge] : undefined;
    const geometry = edgeGeometry(a,b,map.mapLayout?.routing || 'straight',route);
    edge.querySelectorAll('path').forEach(path=>path.setAttribute('d',geometry.path));
    edge.querySelector('text').setAttribute('transform',`translate(${geometry.label.x} ${geometry.label.y})`);
    const label = edge.querySelector('text').getBBox();
    const rectangle = edge.querySelector('.edge-label-bg') || document.createElementNS('http://www.w3.org/2000/svg','rect');
    rectangle.setAttribute('class','edge-label-bg');rectangle.setAttribute('x',String(geometry.label.x+label.x-5));rectangle.setAttribute('y',String(geometry.label.y+label.y-3));rectangle.setAttribute('width',String(label.width+10));rectangle.setAttribute('height',String(label.height+6));rectangle.setAttribute('fill','#f9fbfc');rectangle.setAttribute('rx','3');
    edge.insertBefore(rectangle,edge.querySelector('text'));
  });
  updateEdges();
  svg.querySelectorAll('.map-edge.editable').forEach(edge=>edge.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();relationDialog(edge.dataset.id);}}));
  document.querySelector('#map-routing').addEventListener('change',async event=>{
    try {await mutateSavedMap((p,m)=>{m.mapLayout={mode:m.mapLayout?.mode || 'manual',routing:event.target.value,routes:{}};log(p,'Conexiones del mapa actualizadas',event.target.value);});}
    catch(error){report(error);render();}
  });
  document.querySelector('#map-zoom').addEventListener('change',event=>{
    if(event.target.value==='fit') { actions['fit-map'](); return; }
    const scale=Number(event.target.value);
    svg.setAttribute('width',String(svg.viewBox.baseVal.width*scale));
    svg.setAttribute('height',String(svg.viewBox.baseVal.height*scale));
  });
  svg.querySelectorAll('[data-node]').forEach(node => {
    let drag;
    node.addEventListener('pointerdown',event => {
      if (mapConnecting || mapOrganizing || saving) return;
      if (event.button !== 0) return;
      drag={x:event.clientX,y:event.clientY,start:{...positions[node.dataset.node]},moved:false};
      node.setPointerCapture(event.pointerId);
    });
    node.addEventListener('pointermove',event => {
      if (!drag) return;
      const scale=svg.viewBox.baseVal.width/svg.getBoundingClientRect().width;
      const x=Math.max(0,Math.min(100000,drag.start.x+(event.clientX-drag.x)*scale));
      const y=Math.max(0,Math.min(100000,drag.start.y+(event.clientY-drag.y)*scale));
      if (Math.abs(event.clientX-drag.x)+Math.abs(event.clientY-drag.y)>4) drag.moved=true;
      positions[node.dataset.node]={x,y};
      useSavedRoutes = false;
      node.setAttribute('transform',`translate(${x} ${y})`); updateEdges();
    });
    const finish = async () => {
      if (!drag) return;
      const moved=drag.moved; drag=null;
      if (!moved) return;
      try { await mutateSavedMap((p,m) => { m.positions[node.dataset.node]=positions[node.dataset.node]; if(m.mapLayout)m.mapLayout.routes={}; log(p,'Nodo reubicado',node.dataset.node); }); }
      catch(error) { report(error); render(); }
    };
    node.addEventListener('pointerup',finish);
    node.addEventListener('pointercancel',() => { drag=null; render(); });
    const inspect = () => {
      if (mapConnecting) return;
      const id=node.dataset.node;
      const code=findCode(id);
      const codes=code ? [id] : current.codes.filter(c=>c.categoryId===id).map(c=>c.id);
      const quotes=current.quotes.filter(q=>q.codeIds.some(id=>codes.includes(id)) && (map.scope.type!=='research' || (q.researchQuestionIds||[]).includes(map.scope.id)));
      modal(code ? 'Evidencia del código' : 'Evidencia de la categoría',quotes.map(q=>`<blockquote>${e(q.text)}</blockquote><p class="muted">${e(location(current,q))}</p>`).join('') || '<p>Todavía no hay citas vinculadas en este alcance.</p>',async()=>{},'Cerrar');
    };
    node.addEventListener('dblclick',inspect);
    const connect = () => {
      if (!mapConnecting || saving || mapOrganizing) return;
      const id = node.dataset.node;
      if (!mapSource) {mapSource=id;node.classList.add('connection-source');notify(`Origen: ${findNode(id).name}. Selecciona el destino.`);return;}
      if (mapSource===id) {notify('Elige un nodo de destino diferente.',true);return;}
      const source=mapSource;mapSource=undefined;mapConnecting=false;
      document.querySelector('[data-action=connect-map]')?.setAttribute('aria-pressed','false');
      svg.querySelectorAll('.connection-source').forEach(selected=>selected.classList.remove('connection-source'));
      relationDialog(undefined,{source,target:id});
    };
    node.addEventListener('click',connect);
    node.addEventListener('keydown',event => { if(event.key==='Enter') {event.preventDefault();if(mapConnecting)connect();else inspect();} });
  });
}
async function organizeMap() {
  if (saving || mapOrganizing) throw new Error('Espera a que termine la operación anterior.');
  const map = activeSavedMap();
  if (!map) throw new Error('Este mapa ya no existe.');
  const projectId=current.id, updatedAt=current.updatedAt;
  const mode=document.querySelector('#map-layout').value;
  const nodes=mapScopeNodes(current,map.scope), nodeIds=new Set(nodes.map(n=>n.id));
  const edges=scopedEdges(current,nodeIds);
  mapOrganizing=true;mapConnecting=false;mapSource=undefined;
  const control=document.querySelector('[data-action=organize-map]');if(control){control.disabled=true;control.textContent='Organizando…';}
  try {
    const result=await autoLayout(nodes,edges,mode);
    if(current?.id!==projectId || current.updatedAt!==updatedAt)throw new Error('El proyecto cambió durante la organización. Vuelve a intentarlo.');
    await mutateSavedMap((p,m)=>{m.positions=result.positions;m.mapLayout=result.mapLayout;log(p,'Mapa organizado',mapLayouts.find(layout=>layout.id===mode).name);});
    actions['fit-map']();
    notify('Organización guardada. Códigos, relaciones y citas conservados.');
  } finally {mapOrganizing=false;if(current){const next=document.querySelector('[data-action=organize-map]');if(next){next.disabled=false;next.textContent='Organizar mapa';}}if(syncPending)refreshSyncedProject();}
}
async function saveRelation(form, id) {
  if(form.get('source')===form.get('target')) throw new Error('Elige dos nodos diferentes.');
  const type=form.get('type')==='custom' ? form.get('customType')?.trim() : form.get('type');
  if(!type || type.length>120) throw new Error('Escribe un vínculo de hasta 120 caracteres.');
  if(!form.get('memo').trim() && !form.getAll('quoteIds').length) throw new Error('Añade al menos una cita de respaldo o un memo interpretativo.');
  if(type==='es causa de' && !form.get('memo').trim()) throw new Error('Explicita en el memo el fundamento de la relación causal.');
  await mutate(p=>{
    const value={id:id||uid(),source:form.get('source'),target:form.get('target'),type,memo:form.get('memo').trim(),quoteIds:form.getAll('quoteIds')};
    if(id) p.relations[p.relations.findIndex(relation=>relation.id===id)]=value; else p.relations.push(value);
    log(p,id?'Relación revisada':'Relación creada',JSON.stringify(value));
  });
}
function setupQuickRelations(svg) {
  const form=document.querySelector('#quick-relation-form');
  if(!form)return;
  const quick=form.closest('details'), classic=document.querySelector('.map-classic');
  quick.open=mapQuickOpen;classic.open=mapClassicOpen;
  quick.addEventListener('toggle',()=>{mapQuickOpen=quick.open;});
  classic.addEventListener('toggle',()=>{mapClassicOpen=classic.open;});
  form.querySelectorAll('[data-node-search]').forEach(search=>search.addEventListener('input',()=>{
    const text=search.value.trim().toLocaleLowerCase();
    form.querySelectorAll(`input[name="${search.dataset.nodeSearch}"]`).forEach(input=>{
      const label=input.closest('.quick-node');
      label.hidden=!input.checked && !label.textContent.toLocaleLowerCase().includes(text);
    });
  }));
  form.addEventListener('change',()=>{
    const selected=new FormData(form);
    const custom=form.querySelector('[name=customType]');
    custom.disabled=selected.get('type')!=='custom';custom.required=!custom.disabled;
    svg.querySelectorAll('.map-node').forEach(node=>{
      node.classList.toggle('quick-source',node.dataset.node===selected.get('source'));
      node.classList.toggle('quick-target',node.dataset.node===selected.get('target'));
    });
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const submit=form.querySelector('[type=submit]');submit.disabled=true;
    try {await saveRelation(new FormData(form));notify('Relación creada y guardada desde el panel rápido.');}
    catch(error){form.querySelector('.form-error').textContent=error.message;}
    finally{submit.disabled=false;}
  });
}
function relationDialog(id, endpoints = {}) {
  const r=current.relations.find(r=>r.id===id) || {source:'',target:'',type:relationTypes[0],memo:'',quoteIds:[],...endpoints};
  const nodes=[...current.categories.map(c=>({...c,name:`Categoría: ${c.name}`})),...current.codes.map(c=>({...c,name:`Código: ${c.name}`}))];
  if(nodes.length<2) throw new Error('Crea al menos dos códigos o categorías antes de relacionarlos.');
  const customType = !relationTypes.includes(r.type);
  modal(id ? 'Revisar relación' : 'Nueva relación',`<div class="form-grid"><label>Desde<select name="source" required>${options(nodes,r.source,'Seleccionar origen')}</select></label><label>Hacia<select name="target" required>${options(nodes,r.target,'Seleccionar destino')}</select></label></div><div class="form-grid"><label>Vinculación<select name="type">${relationTypes.map(type=>`<option value="${e(type)}" ${r.type===type?'selected':''}>${e(type)}</option>`).join('')}<option value="custom" ${customType?'selected':''}>Texto personalizado</option></select></label><label data-custom-type-field ${customType?'':'hidden'}>Texto del vínculo<input name="customType" value="${customType?e(r.type):''}" maxlength="120" ${customType?'required':''} placeholder="p. ej., facilita en ciertos contextos"></label></div>${textarea('Memo / fundamento interpretativo','memo',r.memo)}<fieldset><legend>Citas de respaldo</legend>${checklist('quoteIds',current.quotes.map(q=>({id:q.id,name:`${location(current,q)}: ${q.text.slice(0,130)}`})),r.quoteIds)}</fieldset><p class="muted">La dirección es origen → destino. También puedes relacionar grupos y códigos. Las vinculaciones causales requieren fundamento interpretativo.</p>`,async form=>{
    await saveRelation(form,id);
  });
  const typeSelect=dialog.querySelector('[name=type]');
  const customField=dialog.querySelector('[data-custom-type-field]');
  const customInput=dialog.querySelector('[name=customType]');
  const updateCustomType=()=>{const enabled=typeSelect.value==='custom';customField.hidden=!enabled;customInput.disabled=!enabled;customInput.required=enabled;};
  typeSelect.addEventListener('change',updateCustomType);
  updateCustomType();
}
function promptsView() {
  return `<div class="prompt-layout"><form id="prompt-form" class="prompt-config"><fieldset><legend>Preguntas / objetivos autorizados para esta solicitud</legend>${checklist('researchQuestionIds',researchItems())}</fieldset><p class="muted">El banco completo permanece fuera del prompt. Selecciona uno o varios elementos; si eliges varios, los resultados se pedirán separados. Administra el banco en Ajustes.</p>${textarea('Consulta focalizada (opcional si seleccionas preguntas)','question',activeResearch().length?'':current.question,3)}<div class="form-grid"><label>Modalidad<select name="mode"><option>Inductiva</option><option>Deductiva</option><option>Mixta</option></select></label><label>Operación<select name="operation" id="prompt-operation"><option>Codificar</option><option>Proponer subcódigos</option><option>Proponer categorías mayores</option><option>Comparar o fusionar códigos</option></select></label></div>
    <label><input type="checkbox" name="externalMaterial" checked> Usar originales en IA externa: excluir texto del corpus</label>
    <label>Material autorizado<select name="scope" id="prompt-scope"><option value="selection" ${selection?'selected':''}>Fragmento seleccionado en Documentos</option><option value="documents" ${!selection?'selected':''}>Documentos elegidos explícitamente</option><option value="quotes">Citas previamente codificadas</option></select></label>
    <div id="scope-selection" class="scope-panel"><p>${selection ? `${e(current.documents.find(d=>d.id===selection.documentId)?.name)} · ${selection.end-selection.start} caracteres` : 'Sin selección. Ve a Documentos y selecciona el fragmento antes de volver aquí.'}</p></div>
    <div id="scope-documents" class="scope-panel"><p class="muted">Ningún documento se incluye por defecto. Elegir un documento incluye todos sus párrafos.</p>${checklist('documentIds',current.documents)}</div>
    <div id="scope-quotes" class="scope-panel"><label>Mostrar citas de un código<select id="prompt-code-filter">${options(current.codes,'','Todos')}</select></label>${checklist('quoteIds',current.quotes.map(q=>({id:q.id,name:`${location(current,q)}: ${q.text.slice(0,150)}`})))}</div>
    <details><summary>Libro de códigos incluido en el prompt</summary><p class="muted">Incluye solo lo pertinente. En deductiva debes seleccionar al menos un código.</p>${checklist('codeIds',current.codes)}</details>
    <label>Máximo de códigos nuevos propuestos<input type="number" name="budget" value="5" min="0" max="50" required></label><p class="muted">Límite de revisión, no cuota metodológica. Se permiten cero propuestas. En deductiva no se autoriza crear códigos.</p><button class="primary full" type="submit">Preparar prompt y guardar solicitud</button>
    </form><div class="prompt-output"><div class="output-heading"><h3>Paquete para un chat externo</h3>${button('copy-prompt','Copiar', '',lastPrompt?'':'disabled')}<label>Formato de exportación<select id="prompt-format"><option value="json">JSON</option><option value="txt">TXT</option><option value="md">Markdown (.md)</option></select></label>${button('download-prompt','↓ Exportar prompt','quiet',lastPrompt?'':'disabled')}</div><p class="privacy-note">Preparar no envía nada. Revisa y anonimiza antes de copiar. Una suscripción de chat no equivale a una API privada.</p><label><span class="sr-only">Prompt generado</span><textarea id="prompt-output" readonly placeholder="Tu solicitud aparecerá aquí, con instrucciones y referencias de origen.">${e(lastPrompt)}</textarea></label><p id="prompt-size" class="muted">${lastPrompt ? `${lastPrompt.length.toLocaleString('es-CL')} caracteres · no es un conteo de tokens` : 'No se ha preparado ninguna solicitud en esta sesión.'}</p><details><summary>Solicitudes guardadas (${current.prompts.length})</summary>${current.prompts.slice().reverse().map(r=>`<div class="prompt-record"><strong>${e(r.question)}</strong><small>${new Date(r.createdAt).toLocaleString('es-CL')} · ${e(r.operation)} · ${e(r.mode)} · ${r.externalMaterial ? 'Sin texto del corpus' : 'Contiene texto del corpus'}</small>${button('load-prompt','Abrir paquete','quiet',`data-id="${r.id}"`)}</div>`).join('') || '<p class="muted">Sin solicitudes guardadas.</p>'}</details></div></div>`;
}
function setupPrompt() {
  const scope=document.querySelector('#prompt-scope');
  const update=()=>document.querySelectorAll('.scope-panel').forEach(panel=>{panel.hidden=panel.id!==`scope-${scope.value}`;});
  scope.addEventListener('change',update); update();
  document.querySelector('#prompt-operation').addEventListener('change',event=>{
    if(event.target.value!=='Codificar') {scope.value='quotes';update();}
  });
  document.querySelector('#prompt-code-filter').addEventListener('change',event=>{
    const id=event.target.value;
    document.querySelectorAll('#scope-quotes input[name=quoteIds]').forEach(input=>{
      const q=current.quotes.find(q=>q.id===input.value);
      const visible=!id||q.codeIds.includes(id);
      input.closest('label').hidden=!visible;
      if(!visible) input.checked=false;
    });
  });
  document.querySelector('#prompt-form').addEventListener('submit',async event=>{
    event.preventDefault();
    try {
      const f=new FormData(event.currentTarget);
      const config={requestId:uid(),externalMaterial:f.has('externalMaterial'),question:f.get('question').trim(),researchQuestionIds:f.getAll('researchQuestionIds'),mode:f.get('mode'),operation:f.get('operation'),scope:f.get('scope'),budget:Number(f.get('budget')),codeIds:f.getAll('codeIds'),documentIds:f.getAll('documentIds'),quoteIds:f.getAll('quoteIds'),selection};
      const text=promptText(current,config);
      const record={id:config.requestId,manifest:promptManifest(current,config),externalMaterial:config.externalMaterial,createdAt:now(),question:config.question||activeResearch().filter(q=>config.researchQuestionIds.includes(q.id)).map(q=>q.text).join(' / '),researchQuestionIds:config.researchQuestionIds,mode:config.mode,operation:config.operation,scope:config.scope,text};
      await mutate(p=>{p.prompts.push(record);log(p,'Prompt preparado',JSON.stringify({id:record.id,question:record.question,scope:record.scope}));});
      lastPrompt=text; lastPromptId=record.id; render(); notify('Prompt preparado y guardado. No se envió nada a una IA.');
    } catch(error) {report(error);}
  });
}
function reviewView() {
  const batches = current.externalReviews || [];
  const labels = {pending:'Pendiente',invalid:'Bloqueada',accepted:'Aceptada',rejected:'Rechazada'};
  return `<div class="external-review"><p class="privacy-note">Verificación literal local; la pertinencia metodológica requiere revisión humana.</p>${batches.slice().reverse().map(batch => `<section class="review-batch"><h3>Solicitud ${e(batch.promptId)}</h3><p class="muted">${e(new Date(batch.createdAt).toLocaleString('es-CL'))} · ${batch.items.length} propuestas</p>${batch.items.map(item => {
    const proposal = item.proposal;
    let reason = item.reason, valid = false;
    if (['pending','invalid'].includes(item.status)) {
      try { verifyExternalProposal(current,current.prompts.find(r => r.id === batch.promptId),proposal); valid = true; }
      catch(error) { reason = error.message; }
    }
    const doc = current.documents.find(d => d.id === proposal.documentId);
    const codeName = proposal.code?.name || findCode(proposal.code?.existingId)?.name || 'Código no reconocido';
    const attrs = `data-id="${batch.id}:${item.id}"`;
    const unresolved = ['pending','invalid'].includes(item.status);
    return `<article class="quote-card" data-review-item="${item.id}" data-state="${unresolved ? valid?'pending':'invalid':item.status}"><header><strong>${e(codeName)}</strong><span class="review-status">${icon(unresolved ? valid?Clock:CircleAlert:item.status==='accepted'?Check:X)}${unresolved ? valid ? 'Pendiente' : 'Bloqueada' : labels[item.status]}</span></header><blockquote>${e(proposal.text)}</blockquote><p>${e(doc?.name || 'Documento desconocido')} · ${e(proposal.documentId)}</p>${proposal.code?.description ? `<p><strong>Definición:</strong> ${e(proposal.code.description)}</p><p><strong>Incluir:</strong> ${e(proposal.code.inclusion)}</p><p><strong>Excluir:</strong> ${e(proposal.code.exclusion)}</p>` : ''}<p><strong>Fundamento:</strong> ${e(proposal.memo)}</p><p class="memo">${e(reason)}</p><footer><small>ID propuesta: ${e(proposal.id)}</small><div>${unresolved ? button('accept-result','✓ Aceptar','',`${attrs} ${valid?'':'disabled'}`) + button('reject-result','Rechazar','quiet danger',attrs) : ''}${doc ? button('result-source','Ver documento ↗','quiet',attrs) : ''}</div></footer></article>`;
  }).join('')}</section>`).join('') || empty('Sin propuestas externas','') }</div>`;
}
function importResults() {
  modal('Importar resultados externos JSON', `${textarea('Resultados JSON','results','',12)}${button('choose-results','↑ Seleccionar archivo JSON','quiet')}<label class="auto-validation"><input type="checkbox" name="autoValidate"> Autovalidar y aceptar propuestas verificables</label><p class="privacy-note">Desactivado por defecto. La autovalidación no evalúa calidad metodológica ni acepta citas ambiguas, inventadas o fuera del alcance. Máximo 2 MB y 500 propuestas.</p>`, async form => {
    const batch = stageExternalResults(current,form.get('results'));
    await mutate(p => {
      p.externalReviews ||= [];
      p.externalReviews.push(batch);
      log(p,'Resultados externos importados',JSON.stringify({batchId:batch.id,promptId:batch.promptId,autoValidate:form.has('autoValidate')}));
      if (form.has('autoValidate')) for (const item of batch.items) {
        if (item.status !== 'pending') continue;
        try { decideExternalResult(p,batch.id,item.id,true); }
        catch(error) { item.status = 'invalid'; item.reason = error.message; }
      }
    });
    tab = 'review'; render();
    notify('Resultados importados. Las propuestas bloqueadas no modifican códigos ni citas.');
  },'Importar JSON');
}
function reviewItem(id) {
  const [batchId,itemId] = id.split(':');
  const batch = (current.externalReviews || []).find(b => b.id === batchId);
  const item = batch?.items.find(item => item.id === itemId);
  if (!item) throw new Error('Propuesta no disponible.');
  return {batchId,itemId,item,batch};
}
function historyView() {
  return `<div class="history-list"><p class="muted">Las acciones se registran con la hora del equipo. Deshacer revierte el último cambio solo durante esta sesión; la bitácora conserva la acción y su reversión. Los respaldos JSON incluyen la bitácora completa.</p>${current.history.slice().reverse().map(h=>`<article><time datetime="${e(h.at)}">${e(new Date(h.at).toLocaleString('es-CL'))}</time><div><strong>${e(h.action)}</strong><p>${e(h.detail)}</p></div></article>`).join('') || empty('Sin cambios todavía','Las acciones del proyecto aparecerán aquí.')}</div>`;
}
function help() {
  modal('Guía de uso y privacidad',`<div class="help"><h3>Corpus y codificación</h3><p>Importa TXT UTF-8, DOCX o pega texto. Se conserva el texto extraído, no páginas ni formato del Word. Selecciona fragmentos en Documentos y asigna códigos desde el inspector lateral. Usa definiciones, criterios y memos para registrar decisiones.</p><h3>Evidencia y relaciones</h3><p>Las citas conservan su documento, párrafos y posiciones. Puedes consultarlas por código, categoría o pregunta, volver al origen y exportar CSV, HTML o mapas SVG. Las relaciones dirigidas requieren citas o fundamento interpretativo.</p><h3>Prompts y revisión externa</h3><p>Los nuevos prompts excluyen por defecto el texto del corpus y se exportan en JSON, TXT o Markdown. Adjunta los originales directamente en el chat externo y conserva los IDs del contrato. Importa únicamente respuestas JSON vinculadas a una solicitud de este proyecto. En Revisión externa puedes aceptar, rechazar o consultar el origen. Las citas deben coincidir literalmente y estar dentro del alcance autorizado; las citas repetidas requieren offsets exactos.</p><p>La autovalidación está desactivada por defecto en cada importación. Al activarla, se aceptan solo propuestas verificables; no se evalúa la pertinencia metodológica. Los bloqueos nunca se omiten. Categorías, jerarquías y fusiones sugeridas en memos se deciden manualmente en el libro.</p><h3>Privacidad y respaldos</h3><p>No hay llamadas a IA ni envío automático de entrevistas. Los originales que adjuntes al chat quedan sujetos a sus condiciones: anonimiza y revisa consentimientos. Los proyectos locales usan IndexedDB; borrar datos del sitio o cambiar de dispositivo puede hacerlos inaccesibles. Descarga respaldos JSON sin cifrar y consérvalos de forma segura. Restaurar crea una copia independiente y requiere nuevos prompts para nuevas importaciones externas. No hay edición colaborativa, OCR ni importación propietaria de ATLAS.ti; no estamos afiliados a ATLAS.ti.</p></div>`,async()=>{},'Entendido');
}
async function restore() {
  const [file]=await chooseFiles('.json,.trama,application/json');
  if(!file) return;
  if(file.size>100*1024*1024) {
    modal('Respaldo grande', '<p>Este archivo supera 100 MB. Restaurarlo puede tardar y requiere mucha memoria; el navegador podría cerrarse. Conserva el archivo original y los demás respaldos.</p>', async()=>restoreFile(file), 'Restaurar igualmente');
    return;
  }
  await restoreFile(file);
}
async function restoreFile(file) {
  let restored;
  try {restored=validateProject(JSON.parse(await file.text()));}
  catch {throw new Error('El archivo no es un respaldo válido de TRAMA-QDA versión 1. No se modificaron los proyectos.');}
  restored.id=uid(); restored.name=`${restored.name} (restaurado)`;
  log(restored,'Respaldo restaurado',`Archivo: ${file.name}`);
  const saved = await saveProject(restored); projects.push(saved); syncChannel?.postMessage({ projectId: saved.id, updatedAt: saved.updatedAt }); current=saved; resetView(); render();
  notify('Respaldo restaurado como proyecto independiente.');
}
function showSource(id) {
  const q=current.quotes.find(q=>q.id===id);
  docId=q.documentId; documentSearch=''; selection={documentId:q.documentId,start:q.start,end:q.end};tab='documents';render();
  const para=[...document.querySelectorAll('p[data-start]')].find(el=>Number(el.dataset.end)>q.start);
  para?.scrollIntoView({block:'center',behavior:'smooth'});
}
async function undoLastAction() {
  if (!undoSnapshot || current.id !== undoProjectId) throw new Error('No hay cambios para deshacer en este proyecto.');
  const snapshot = structuredClone(undoSnapshot);
  const history = structuredClone(current.history);
  const action = undoAction;
  const previousUndo = { snapshot: undoSnapshot, projectId: undoProjectId, action: undoAction };
  undoSnapshot = undefined;
  undoProjectId = undefined;
  undoAction = '';
  try {
    await mutate(project => {
      Object.assign(project, snapshot);
      project.history = history;
      log(project, 'Cambio deshecho', `Se revirtió: ${action}`);
    }, { recordUndo: false });
  } catch (error) {
    undoSnapshot = previousUndo.snapshot;
    undoProjectId = previousUndo.projectId;
    undoAction = previousUndo.action;
    render();
    throw error;
  }
  notify('Último cambio del proyecto deshecho.');
}
const actions = {
  'home':async()=>{projects=validateProjects(await listProjects());current=undefined;welcome();},
  'release-notes':showReleaseNotes,
  'open-project':async id=>{
    projects=validateProjects(await listProjects());
    const selected=projects.find(p=>p.id===id);
    if(!selected) {renderHomeProjects();throw new Error('El proyecto ya no está disponible en este navegador.');}
    current=selected;resetView();render();await refreshProjectFileState(current);
  },
  'new-project':()=>projectDialog(), 'edit-project':()=>projectDialog(true),
  'demo':async()=>{const p=demoProject();const saved=await saveProject(p);projects.push(saved);syncChannel?.postMessage({ projectId: saved.id, updatedAt: saved.updatedAt });current=saved;resetView();render();},
  'close-dialog':()=>dialog.close(),
  'undo':undoLastAction,
  'import-document':importDocument, 'paste-document':pasteDocument,
  'select-document':id=>{docId=id;selection=null;documentSearch='';render();},
  'delete-document':id=>{
    const doc = current.documents.find(d=>d.id===id);
    const quotes = current.quotes.filter(q=>q.documentId===id);
    const quoteIds = new Set(quotes.map(q=>q.id));
    const relations = current.relations.filter(r=>r.quoteIds.some(q=>quoteIds.has(q))).length;
    modal('Eliminar documento', `<p>Se eliminará <strong>${e(doc.name)}</strong>, su texto y ${quotes.length} citas; se retirarán sus respaldos de ${relations} relaciones. Los códigos y relaciones permanecerán. Las rutas de mapas afectados se descartarán y quedarán registradas en la bitácora. Las solicitudes o revisiones históricas vinculadas impiden esta acción.</p><p>Descarga un respaldo antes de continuar.</p>`, async()=>{
      await mutate(p=>deleteDocument(p,id), {preserveLayoutHistory:true});
      docId=undefined;selection=null;documentSearch='';render();
    },'Eliminar documento');
  },
  'new-code':()=>codeDialog(), 'edit-code':codeDialog,
  'new-category':()=>categoryDialog(), 'edit-category':categoryDialog,
  'delete-code':id=>modal('Eliminar código', `<p>Se eliminará <strong>${e(findCode(id).name)}</strong> y su posición en mapas. Las posiciones y rutas afectadas quedarán en la bitácora. Se bloquea si tiene citas, categoría, jerarquía, relaciones o referencias históricas.</p>`,async()=>{await mutate(p=>deleteCode(p,id),{preserveLayoutHistory:true}); if(quoteFilter===id)quoteFilter='';},'Eliminar código'),
  'delete-category':id=>modal('Eliminar categoría', `<p>Se eliminará <strong>${e(current.categories.find(c=>c.id===id).name)}</strong>. Sus ${current.codes.filter(c=>c.categoryId===id).length} códigos conservarán sus citas y quedarán sin categoría. Las relaciones y mapas de esta categoría impiden su eliminación. Las posiciones y rutas afectadas quedarán en la bitácora.</p>`,async()=>{await mutate(p=>deleteCategory(p,id),{preserveLayoutHistory:true});if(categoryFilter===id)categoryFilter='';},'Eliminar categoría'),
  'merge-codes':mergeDialog,
  'go-documents':()=>{tab='documents';render();},'go-book':()=>{tab='book';render();},
  'code-quotes':id=>{quoteFilter=id;categoryFilter='';quoteSearch='';tab='quotes';render();},
  'source':showSource,'edit-quote':editQuote,
  'delete-quote':id=>modal('Eliminar cita', '<p>Se eliminará esta cita y sus vínculos de respaldo en relaciones. El texto fuente y los códigos permanecerán. Esta acción no tiene deshacer.</p>',async()=>{await mutate(p=>{p.quotes=p.quotes.filter(q=>q.id!==id);p.relations.forEach(r=>{r.quoteIds=r.quoteIds.filter(q=>q!==id);});log(p,'Cita eliminada',id);});},'Eliminar cita'),
  'backup':()=>{download(`${fileName(current.name)}-${now().slice(0,10)}.json`,JSON.stringify(current,null,2),'application/json');notify('Respaldo descargado. Contiene entrevistas y citas: guárdalo de forma segura.');},
  'backup-trama':()=>{download(`${fileName(current.name)}-${now().slice(0,10)}.trama`,JSON.stringify(current,null,2),'application/json');notify('Respaldo descargado. Contiene entrevistas y citas: guárdalo de forma segura.');},
  'download-incompatible':()=>{download(`TRAMA-recuperacion-${now().slice(0,10)}.json`,JSON.stringify(incompatibleProjects,null,2),'application/json');notify('Copia de recuperación descargada. Puede contener entrevistas y requiere revisión antes de restaurarse.');},
  'install-app':async()=>{
    if (offlineState === 'preparing') throw new Error('La aplicación aún se prepara para usarla sin conexión. Espera a que termine.');
    if (offlineState === 'error') throw new Error('No se pudo preparar el uso sin conexión. Conéctate y recarga antes de instalar.');
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = undefined;
      await prompt.prompt();
      const result = await prompt.userChoice;
      if (result.outcome === 'dismissed') notify('Instalación cancelada. Puedes intentarlo de nuevo desde el menú del navegador.');
    } else {
      modal('Instalar TRAMA-QDA', '<p>En Chrome o Edge, abre el menú del navegador y busca <strong>Instalar aplicación</strong> o <strong>Aplicaciones → Instalar este sitio como aplicación</strong>. Si ya está instalada, ábrela desde el menú Inicio.</p><p>La instalación necesita una dirección HTTPS y conexión inicial; no descarga un instalador .exe. No sustituye los respaldos del proyecto.</p>', async()=>{}, 'Entendido');
    }
  },
  'connect-file':async()=>{try {await connectProjectFile(current,`${fileName(current.name)}.trama`);} catch(error) {if(error.name !== 'AbortError') throw error;}},
  'reconnect-file':async()=>{await reconnectProjectFile(current);},
  'restore':restore,'help':help,
  'export-book':async()=>{
    const format = bookFormat;
    const name = `${fileName(current.name)}-libro.${format}`;
    exportingBook = true;
    document.querySelector('[data-action=export-book]').disabled = true;
    try {
      const { content, type } = await exportCodebook(current, format);
      download(name, content, type);
    } finally {
      exportingBook = false;
      const control = document.querySelector('[data-action=export-book]');
      if (control) control.disabled = false;
    }
  },
  'export-quotes':()=>download(`${fileName(current.name)}-matriz.csv`,csv([['Proyecto','Categoría → código','ID código','ID cita','Cita literal','Origen','Memo','Preguntas / objetivos'],...exportRows()]),'text/csv;charset=utf-8'),
  'export-report':exportReport,
  'new-relation':()=>relationDialog(), 'edit-relation':relationDialog,
  'new-map':()=>newMapDialog(),
  'open-map':id=>openMapWindow(id),
  'delete-map':id=>modal('Eliminar mapa','<p>Se eliminará este mapa guardado y su disposición de nodos. Las categorías, códigos y relaciones del proyecto permanecerán intactos.</p>',async()=>{await mutate(p=>{p.savedMaps=p.savedMaps.filter(m=>m.id!==id);log(p,'Mapa eliminado',id);});},'Eliminar mapa'),
  'save-map-window':()=>{
    const map=activeSavedMap();
    if(!map)return;
    modal('Guardar mapa',`<label>Nombre del mapa<input name="name" value="${e(map.name)}" maxlength="120" required></label>`,async form=>{
      const name=form.get('name').trim();
      if(!name)throw new Error('Escribe un nombre para el mapa.');
      await mutateSavedMap((p,m)=>{m.name=name;log(p,'Mapa renombrado',name);});
      notify('Mapa guardado.');
    },'Guardar');
  },
  'close-map-window':()=>window.close(),
  'organize-map':organizeMap,
  'connect-map':()=>{mapConnecting=!mapConnecting;mapSource=undefined;document.querySelector('[data-action=connect-map]')?.setAttribute('aria-pressed',String(mapConnecting));document.querySelectorAll('.connection-source').forEach(node=>node.classList.remove('connection-source'));if(mapConnecting)notify('Selecciona el nodo de origen y luego el de destino.');},
  'delete-relation':id=>modal('Eliminar relación','<p>Se eliminará solo esta relación interpretativa. Sus códigos y citas permanecerán.</p>',async()=>{await mutate(p=>{p.relations=p.relations.filter(r=>r.id!==id);log(p,'Relación eliminada',id);});},'Eliminar relación'),
  'export-map':exportMap,
  'export-map-png':exportMapPNG,
  'fit-map':()=>{const svg=document.querySelector('#relation-map');if(!svg)return;const bounds=mapBounds(svg);svg.setAttribute('viewBox',`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);svg.setAttribute('width',String(document.querySelector('.map-scroll').clientWidth));svg.setAttribute('height',String(document.querySelector('.map-scroll').clientWidth*bounds.height/bounds.width));const zoom=document.querySelector('#map-zoom');if(!zoom.querySelector('[value=fit]'))zoom.add(new Option('Ajustado','fit',false,true));zoom.value='fit';},
  'copy-prompt':async()=>{try{await navigator.clipboard.writeText(lastPrompt);notify('Prompt copiado. Revisa los datos antes de enviarlos a un chat.');}catch{throw new Error('El navegador no permitió copiar. Selecciona el texto del paquete y cópialo manualmente, o descarga TXT.');}},
  'download-prompt':()=>{const format=document.querySelector('#prompt-format').value;const record=current.prompts.find(p=>p.id===lastPromptId);if(!record)throw new Error('Abre o prepara una solicitud antes de exportar.');download(`${fileName(current.name)}-prompt.${format}`,exportPrompt(record,format),format==='json'?'application/json':'text/plain;charset=utf-8');},
  'load-prompt':id=>{lastPrompt=current.prompts.find(p=>p.id===id).text;lastPromptId=id;render();},
  'import-results':importResults,
  'choose-results':async()=>{const [file]=await chooseFiles('.json,application/json');if(!file)return;if(!/\.json$/i.test(file.name)||file.size>2*1024*1024)throw new Error('Selecciona un archivo .json de hasta 2 MB.');dialog.querySelector('[name=results]').value=await file.text();},
  'accept-result':async id=>{const {batchId,itemId}=reviewItem(id);await mutate(p=>decideExternalResult(p,batchId,itemId,true));},
  'reject-result':async id=>{const {batchId,itemId}=reviewItem(id);await mutate(p=>decideExternalResult(p,batchId,itemId,false));},
  'result-source':id=>{const {item,batch}=reviewItem(id);docId=item.proposal.documentId;documentSearch='';selection=null;try{const result=verifyExternalProposal(current,current.prompts.find(r=>r.id===batch.promptId),item.proposal);selection={documentId:docId,start:result.start,end:result.end};}catch{}tab='documents';render();const para=[...document.querySelectorAll('p[data-start]')].find(el=>selection&&Number(el.dataset.end)>selection.start);para?.scrollIntoView({block:'center'});},
};
document.addEventListener('click',async event=>{
  const target=event.target.closest('[data-action], [data-tab]');
  if(!target) return;
  event.preventDefault();
  try {
    if(saving || mapOrganizing) throw new Error('Espera a que termine el guardado o la organización antes de cambiar de tarea.');
    if(target.dataset.tab) {
      if (target.dataset.tab === tab) return;
      if (!confirmDiscardCoding()) return;
      selection=null;tab=target.dataset.tab;render();window.scrollTo(0,0);if(syncPending) await refreshSyncedProject();return;
    }
    const action = target.dataset.action;
    if (action === 'select-document' && target.dataset.id === docId) return;
    if (['home','select-document','code-quotes','go-book','new-project','restore','import-document','paste-document','delete-document','edit-project','undo'].includes(action) && !confirmDiscardCoding()) return;
    if (action === 'new-code' && hasCodingFields() && !window.confirm('Los códigos y el memo en preparación no se guardarán al crear un código. ¿Quieres continuar?')) return;
    if (action === 'code-quotes' || action === 'go-book') selection=null;
    await actions[target.dataset.action]?.(target.dataset.id);
    if (syncPending) await refreshSyncedProject();
  } catch(error) {report(error);}
});
document.addEventListener('change',event=>{
  if(event.target.closest('form') && !event.target.closest('dialog')) dirtyForm=true;
  if(event.target.id==='project-select') {
    if (saving || mapOrganizing) {event.target.value=current.id;notify('Espera a que termine el guardado o la organización antes de cambiar de proyecto.', true);return;}
    if (!confirmDiscardCoding()) {event.target.value=current.id;return;}
    current=projects.find(p=>p.id===event.target.value);resetView();render();refreshProjectFileState(current).then(() => refreshSyncedProject()).catch(report);
  }
  if(event.target.id==='quote-filter') {quoteFilter=event.target.value;render();}
  if(event.target.id==='category-filter') {categoryFilter=event.target.value;render();}
  if(event.target.id==='research-filter') {researchFilter=event.target.value;render();}
  if(event.target.id==='book-format') bookFormat=event.target.value;
});
document.addEventListener('input',event=>{
  if(event.target.closest('form') && !event.target.closest('dialog')) dirtyForm=true;
  if(event.target.id==='document-search') {
    documentSearch=event.target.value;
    document.querySelector('#transcript').innerHTML=transcriptRows(current.documents.find(d=>d.id===docId));
  }
  if(event.target.id==='book-search') {bookSearch=event.target.value;filterBookCodes();}
  if(event.target.id==='coding-search') {codingSearch=event.target.value;filterCodingCodes();}
  if(event.target.id==='quote-search') {quoteSearch=event.target.value;refreshSearch('quote-search');}
});
document.addEventListener('selectionchange',()=>{
  if(tab==='documents' && !dialog.open) captureSelection?.();
});
function refreshSearch(id) {
  const el=document.getElementById(id);
  const start=el.selectionStart, end=el.selectionEnd, direction=el.selectionDirection;
  render();
  const next=document.getElementById(id);next.focus();
  next.setSelectionRange(start,end,direction);
}
window.addEventListener('error',event=>report(event.error || new Error(event.message)));
window.addEventListener('unhandledrejection',event=>{event.preventDefault();report(event.reason);});
window.addEventListener('beforeunload',event=>{
  if(saving || hasCodingDraft()) {event.preventDefault();event.returnValue='';}
});
async function start() {
  try {
    await openDB();
    projects=validateProjects(await listProjects());
    current=undefined;render();
    if (incompatibleProjects.length) notify('Hay proyectos locales incompatibles. No se borraron; descarga una copia de recuperación.', true);
    await Promise.all(projects.map(project => refreshProjectFileState(project).catch(report)));
    if (navigator.storage?.persist) navigator.storage.persist().catch(error => console.error('No se pudo solicitar almacenamiento persistente:', error));
  } catch(error) {
    app.innerHTML='<main class="welcome"><h1>No se pudo abrir el almacenamiento local</h1><p>No borres los datos del sitio. Prueba abrirlo en el navegador habitual, con almacenamiento permitido y fuera del modo incógnito.</p><button type="button" onclick="location.reload()">Reintentar</button></main>';
    report(error);
  }
}
if (localInstall) {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    installPrompt = undefined;
    document.querySelectorAll('[data-action="install-app"]').forEach(element => element.remove());
    notify('TRAMA-QDA se instaló. Conserva respaldos de tus proyectos.');
  });
}
if (offlineSupported) {
  navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).then(registration => {
    const watch = worker => {
      if (!worker) return;
      const update = () => {
        if (worker.state === 'activated') setOfflineState('ready');
        else if (worker.state === 'redundant' && !registration.active) setOfflineState('error');
      };
      worker.addEventListener('statechange', update);
      update();
    };
    registration.addEventListener('updatefound', () => watch(registration.installing));
    watch(registration.active);
    watch(registration.installing);
    watch(registration.waiting);
    if (!registration.active && !registration.installing && !registration.waiting) setOfflineState('error');
  }).catch(error => {
    console.error('No se pudo preparar el uso sin conexión:', error);
    setOfflineState('error');
  });
}
async function startMapWindow() {
  try {
    await openDB();
    const found = (await listProjects()).find(p => p.id === popupProjectId);
    if (!found) throw new Error('No se encontró el proyecto de este mapa.');
    current = validateProject(found);
    render();
  } catch (error) {
    app.innerHTML = `<main class="welcome"><h1>No se pudo abrir este mapa</h1><p>${e(error.message)}</p><button type="button" data-action="close-map-window">Cerrar ventana</button></main>`;
  }
}
async function refreshSyncedProject() {
  if (!syncPending || saving || dialog.open || mapOrganizing) return;
  syncPending = false;
  const id = popupMapId ? popupProjectId : current?.id;
  try {
    const refreshed = validateProjects(await listProjects());
    if (!popupMapId) projects = refreshed;
    if (!current && !popupMapId) {
      renderHomeProjects();
      const recovery = document.querySelector('#home-recovery');
      if (recovery) recovery.innerHTML = incompatibleRecovery();
      return;
    }
    if (current?.id !== id) return;
    const projectSelect = document.querySelector('#project-select');
    if (projectSelect) projectSelect.innerHTML = options(projects, current.id);
    const updated = refreshed.find(p => p.id === id);
    if (!updated || updated.updatedAt === current?.updatedAt) return;
    if (hasCodingDraft()) {
      syncPending = true;
      if (!syncDraftNotice) notify('El proyecto cambió en otra pestaña. Tu borrador permanece aquí; guarda una copia de lo que necesites y descártalo antes de actualizar.', true);
      syncDraftNotice = true;
      return;
    }
    syncDraftNotice = false;
    current = validateProject(updated);
    await refreshProjectFileState(current);
    undoSnapshot = undefined;
    undoProjectId = undefined;
    undoAction = '';
    if (!dirtyForm) render();
  } catch (error) { report(error); }
}
dialog.addEventListener('close', refreshSyncedProject);
syncChannel?.addEventListener('message', event => {
  const id = popupMapId ? popupProjectId : current?.id;
  if (!event.data?.projectId) return;
  if (popupMapId && event.data.projectId !== id) return;
  if (event.data.projectId === id && event.data.updatedAt === current.updatedAt) return;
  syncPending = true;
  refreshSyncedProject();
});
if (popupMapId) startMapWindow(); else start();
