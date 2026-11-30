import { test, expect } from '@playwright/test';
import { addQuote, demoProject } from '../../src/domain.js';
import { readFile } from 'node:fs/promises';

async function openFixture(page) {
  const fixture = demoProject();
  const doc = fixture.documents[0];
  doc.text = Array.from({length: 80}, (_, i) => `Párrafo ${i + 1}: contenido ficticio para analizar y codificar.`).join('\n');
  fixture.quotes = [];
  fixture.relations = [];
  const start = doc.text.indexOf('contenido ficticio', doc.text.indexOf('Párrafo 55:'));
  addQuote(fixture, doc.id, start, start + 'contenido ficticio'.length, [fixture.codes[0].id]);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', {name:'Restaurar un respaldo'}).click();
  await (await chooser).setFiles({name:'fixture.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(fixture))});
  await expect(page.locator('#transcript p[data-start]')).toHaveCount(80);
  return fixture;
}

async function selectParagraph(page, index) {
  await page.locator('#transcript p[data-start]').nth(index).evaluate(p => {
    const range = document.createRange();
    range.selectNodeContents(p);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    p.dispatchEvent(new MouseEvent('mouseup', {bubbles:true}));
  });
}

test('los filtros de códigos conservan las selecciones y no restringen el libro', async ({page}) => {
  const fixture = await openFixture(page);
  await selectParagraph(page, 0);
  const search = page.getByLabel('Buscar códigos para asignar');
  await page.getByLabel(fixture.codes[0].name, {exact:true}).check();
  await search.fill(fixture.codes[1].name);
  await expect(page.getByLabel(fixture.codes[0].name, {exact:true})).toBeHidden();
  await page.getByLabel(fixture.codes[1].name, {exact:true}).check();
  await page.getByLabel('Memo de la cita (opcional)').fill('Memo conservado');
  await search.fill('sin coincidencias');
  await expect(page.locator('#coding-no-results')).toBeVisible();
  await page.getByRole('button', {name:'Guardar cita y codificación'}).click();
  await page.locator('[data-tab="quotes"]').click();
  const quote = page.locator('.quote-card').filter({hasText:'Memo conservado'});
  await expect(quote).toContainText(fixture.codes[0].name);
  await expect(quote).toContainText(fixture.codes[1].name);
  const quoteSearch = page.getByLabel('Buscar citas o memos');
  await quoteSearch.pressSequentially('Memo conservado');
  await expect(quoteSearch).toHaveValue('Memo conservado');
  await expect(quote).toBeVisible();
  await page.getByRole('button', {name:'Libro de códigos', exact:true}).click();
  const bookSearch = page.getByLabel('Buscar códigos en el libro');
  await bookSearch.pressSequentially(fixture.codes[0].name);
  await expect(page.locator('.code-table tbody tr:visible')).toHaveCount(1);
  await expect(page.locator('.code-table tbody tr:visible')).toContainText(fixture.codes[0].name);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', {name:'Exportar libro'}).click();
  const exported = await readFile(await (await pending).path(), 'utf8');
  expect(exported).toContain(fixture.codes[1].name);
  await bookSearch.fill('sin coincidencias');
  await expect(page.locator('#book-no-results')).toBeVisible();
  await bookSearch.clear();
  await expect(page.locator('.code-table tbody tr:visible')).toHaveCount(fixture.codes.length);
});

test('buscar texto mantiene el orden y el formulario; guardar mantiene posición y marcas', async ({page}) => {
  const fixture = await openFixture(page);
  const search = page.getByLabel('Buscar en documento');
  await page.getByLabel(fixture.codes[0].name, {exact:true}).check();
  await page.getByLabel('Memo de la cita (opcional)').fill('Conservar borrador');
  await search.pressSequentially('Párrafo 55');
  await expect(search).toHaveValue('Párrafo 55');
  await expect(page.locator('#transcript p[data-start]')).toHaveCount(1);
  await expect(page.locator('#transcript mark')).toHaveText('contenido ficticio');
  await expect(page.getByLabel(fixture.codes[0].name, {exact:true})).toBeChecked();
  await expect(page.getByLabel('Memo de la cita (opcional)')).toHaveValue('Conservar borrador');
  await search.clear();
  const transcript = page.locator('#transcript');
  await transcript.evaluate(el => { el.scrollTop = el.scrollHeight * 0.7; });
  await selectParagraph(page, 55);
  const position = await transcript.evaluate(el => el.scrollTop);
  expect(position).toBeGreaterThan(0);
  await page.getByRole('button', {name:'Guardar cita y codificación'}).click();
  await expect(page.locator('#notice')).toContainText('Cita y códigos guardados');
  expect(await transcript.evaluate(el => el.scrollTop)).toBeCloseTo(position, 0);
  await expect(page.locator('#transcript p[data-start]').nth(55).locator('mark')).toHaveText('Párrafo 56: contenido ficticio para analizar y codificar.');
  await expect(page.locator('#selection-preview')).toContainText('Selecciona texto');
  await page.reload();
  await page.getByRole('button',{name:'Abrir proyecto',exact:true}).click();
  await expect(page.locator('#transcript p[data-start]').nth(55).locator('mark')).toBeVisible();
});

test('crear código desde la selección mantiene la posición del lector', async ({page}) => {
  await openFixture(page);
  const transcript = page.locator('#transcript');
  await transcript.evaluate(el => { el.scrollTop = el.scrollHeight * 0.65; });
  await selectParagraph(page, 52);
  const position = await transcript.evaluate(el => el.scrollTop);
  await page.getByRole('button', {name:'+ Crear código y citar selección'}).click();
  await page.getByLabel('Nombre del código').fill('Nuevo código');
  await page.locator('#dialog').getByRole('button', {name:'Guardar', exact:true}).click();
  await expect(page.locator('#dialog')).toBeHidden();
  expect(await transcript.evaluate(el => el.scrollTop)).toBeCloseTo(position, 0);
  await expect(page.locator('#transcript p[data-start]').nth(52).locator('mark')).toBeVisible();
});

test('seleccionar texto ya marcado conserva offsets y rechaza saltos por el filtro', async ({page}) => {
  const fixture = await openFixture(page);
  const paragraph = page.locator('#transcript p[data-start]').nth(54);
  await paragraph.evaluate(p => {
    const marked = p.querySelector('mark').firstChild;
    const range = document.createRange();
    range.setStart(marked, 0);
    range.setEnd(marked, 9);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    p.dispatchEvent(new MouseEvent('mouseup', {bubbles:true}));
  });
  await expect(page.locator('#selection-preview blockquote')).toHaveText('contenido');
  await page.getByLabel(fixture.codes[1].name, {exact:true}).check();
  await page.getByRole('button', {name:'Guardar cita y codificación'}).click();
  await expect(page.locator('#notice')).toContainText('Cita y códigos guardados');
  await page.locator('[data-tab="quotes"]').click();
  await expect(page.locator('.quote-card blockquote').filter({hasText:'contenido'})).toHaveCount(2);
  await expect(page.locator('.quote-card').filter({has:page.locator('blockquote:text-is("contenido")')})).toContainText(fixture.codes[1].name);
  await page.locator('[data-tab="documents"]').click();
  await page.getByLabel('Buscar en documento').fill('Párrafo 1:');
  await expect(page.locator('#transcript p[data-start]')).toHaveCount(1);
  await page.getByLabel('Buscar en documento').fill('contenido');
  await expect(page.locator('#transcript p[data-start]')).toHaveCount(80);
  await page.getByLabel('Buscar en documento').fill('Párrafo 1');
  await page.locator('#transcript').evaluate(el => {
    const paragraphs = el.querySelectorAll('p[data-start]');
    const range = document.createRange();
    range.setStart(paragraphs[0].firstChild, 0);
    range.setEnd(paragraphs[1].firstChild, 4);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    el.dispatchEvent(new MouseEvent('mouseup', {bubbles:true}));
  });
  await expect(page.locator('#notice')).toContainText('Quita el filtro de búsqueda');
});
