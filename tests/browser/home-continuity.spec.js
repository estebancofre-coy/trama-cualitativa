import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { demoProject } from '../../src/domain.js';

async function createProject(page, name) {
  await page.getByRole('button', { name: 'Crear mi proyecto' }).click();
  await page.getByLabel('Nombre del proyecto').fill(name);
  await page.locator('#dialog').getByRole('button', { name: 'Crear proyecto', exact: true }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}

test('inicio permite retomar el proyecto modificado y elegir los demás', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByText('Aún no hay proyectos en este navegador.')).toBeVisible();
  await createProject(page, 'Proyecto A');
  await page.locator('[data-tab=book]').click();
  await expect(page.getByRole('button', { name: 'Fusionar códigos' })).toBeDisabled();
  await expect(page.getByText('Necesitas al menos dos códigos para fusionar.')).toBeVisible();
  await page.getByRole('link', { name: 'TRAMA-QDA, inicio' }).click();
  await createProject(page, 'Proyecto B');
  await page.getByRole('link', { name: 'TRAMA-QDA, inicio' }).click();
  await expect(page.locator('.recent-project')).toContainText('Proyecto B');
  await page.getByRole('button', { name: 'Abrir proyecto Proyecto A' }).click();
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await page.getByLabel('Pregunta u objetivo de investigación').fill('Pregunta sintética');
  await page.locator('#dialog').getByRole('button', { name: 'Guardar ajustes' }).click();
  await expect(page.locator('#dialog')).toBeHidden();
  await page.reload();
  await expect(page.locator('.recent-project')).toContainText('Proyecto A');
  await expect(page.locator('.home-project-list')).toContainText('Proyecto B');
  await expect(page.getByRole('button', { name: 'Restaurar un respaldo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novedades' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Feedback de pilotaje' })).toBeVisible();
  if (process.env.TRAMA_SCREENSHOTS) {
    for (const width of [1440, 1100]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({ path: join(process.env.TRAMA_SCREENSHOTS, `home-${width}.png`), fullPage: true });
    }
  }

  const second = await context.newPage();
  await second.goto(page.url());
  await second.getByRole('button', { name: 'Abrir proyecto Proyecto B' }).click();
  await second.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await second.getByLabel('Pregunta u objetivo de investigación').fill('Cambio en otra pestaña');
  await second.locator('#dialog').getByRole('button', { name: 'Guardar ajustes' }).click();
  await expect(page.locator('.recent-project')).toContainText('Proyecto B');
  await page.getByRole('button', { name: 'Abrir proyecto', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Proyecto B', exact: true })).toBeVisible();
  await expect(page.getByText('Cambio en otra pestaña')).toBeVisible();
});

test('cancelar navegación conserva el borrador y confirmar lo descarta', async ({ page }) => {
  await page.goto('/');
  await createProject(page, 'Otro proyecto');
  await page.getByRole('link', { name: 'TRAMA-QDA, inicio' }).click();
  await page.getByRole('button', { name: 'Explorar un ejemplo' }).click();
  await page.getByRole('button', { name: 'Pegar entrevista', exact: true }).first().click();
  await page.getByLabel('Nombre de la entrevista').fill('Entrevista ficticia adicional');
  await page.getByLabel('Transcripción', { exact: true }).fill('Texto ficticio para una segunda entrevista.');
  await page.getByRole('button', { name: 'Importar texto' }).click();
  await page.locator('.document-item').first().click();
  await page.locator('#transcript p[data-start]').first().evaluate(p => {
    const range = document.createRange();
    range.selectNodeContents(p);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    p.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await page.locator('#coding-form input[name=codeIds]').first().check();
  await page.getByLabel('Memo de la cita (opcional)').fill('Memo en preparación');
  await expect(page.locator('#selection-preview blockquote')).toBeVisible();
  expect(await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  })).toBe(true);

  for (const navigate of [
    () => page.locator('[data-tab=book]').click(),
    () => page.getByRole('link', { name: 'TRAMA-QDA, inicio' }).click(),
    () => page.locator('#project-select').selectOption({ label: 'Otro proyecto' }),
    () => page.locator('.document-item').last().click(),
    () => page.getByRole('button', { name: '+ Crear código y citar selección' }).click(),
  ]) {
    page.once('dialog', dialog => dialog.dismiss());
    await navigate();
    await expect(page.getByLabel('Memo de la cita (opcional)')).toHaveValue('Memo en preparación');
    await expect(page.locator('#coding-form input[name=codeIds]').first()).toBeChecked();
    await expect(page.locator('#selection-preview blockquote')).toBeVisible();
    await expect(page.locator('#project-select')).toHaveValue(await page.locator('#project-select option').filter({ hasText: 'Mi primer análisis' }).getAttribute('value'));
  }
  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-tab=book]').click();
  await expect(page.getByRole('heading', { name: 'Libro de códigos' })).toBeVisible();
  await page.locator('[data-tab=documents]').click();
  await expect(page.getByLabel('Memo de la cita (opcional)')).toHaveValue('');
  await expect(page.locator('#selection-preview blockquote')).toHaveCount(0);
});

test('fechas inválidas no desplazan proyectos con modificación conocida', async ({ page }) => {
  await page.goto('/');
  await createProject(page, 'Fecha válida');
  const project = demoProject();
  project.name = 'Fecha desconocida';
  project.updatedAt = 'no disponible';
  await page.evaluate(project => new Promise((resolve, reject) => {
    const request = indexedDB.open('trama-cualitativa');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction('projects', 'readwrite');
      tx.objectStore('projects').put(project);
      tx.oncomplete = () => { request.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), project);
  await page.reload();
  await expect(page.locator('.recent-project')).toContainText('Fecha válida');
  await expect(page.locator('.home-project-list')).toContainText('Fecha de modificación no disponible');
});

test('portada usable con teclado y contraste suficiente en escritorio', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Tu espacio de investigación' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Novedades' })).toBeFocused();
  expect(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)).not.toBe('none');
  for (const width of [1440, 1100]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const failures = await page.evaluate(() => {
      const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => {
        const c = value / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
      const background = element => {
        for (let node = element; node; node = node.parentElement) {
          const color = getComputedStyle(node).backgroundColor;
          const channels = color.match(/[\d.]+/g).map(Number);
          if (channels.length === 3 || channels[3] === 1) return color;
        }
        return 'rgb(255,255,255)';
      };
      return [...document.querySelectorAll('.welcome h1, .welcome h2, .welcome h3, .welcome p, .welcome button, .welcome small')]
        .filter(element => element.getBoundingClientRect().width && element.textContent.trim())
        .map(element => {
          const a = luminance(getComputedStyle(element).color), b = luminance(background(element));
          return { text: element.textContent.trim().slice(0, 60), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
        }).filter(result => result.ratio < 4.5);
    });
    expect(failures).toEqual([]);
  }
});

test('guardar una cita elimina el aviso de borrador', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explorar un ejemplo' }).click();
  await page.locator('#transcript p[data-start]').first().evaluate(p => {
    const range = document.createRange();
    range.selectNodeContents(p);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    p.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await page.locator('#coding-form input[name=codeIds]').first().check();
  await page.getByRole('button', { name: 'Guardar cita y codificación' }).click();
  await expect(page.locator('#notice')).toContainText('Cita y códigos guardados');
  expect(await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  })).toBe(false);
  await page.locator('[data-tab=book]').click();
  await expect(page.getByRole('heading', { name: 'Libro de códigos' })).toBeVisible();
});

test('un cambio externo no reemplaza silenciosamente un borrador de codificación', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explorar un ejemplo' }).click();
  await page.locator('#transcript p[data-start]').first().evaluate(p => {
    const range = document.createRange();
    range.selectNodeContents(p);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    p.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await page.locator('#coding-form input[name=codeIds]').first().check();
  await page.getByLabel('Memo de la cita (opcional)').fill('Borrador local');
  const second = await context.newPage();
  await second.goto(page.url());
  await second.getByRole('button', { name: 'Abrir proyecto', exact: true }).click();
  await second.locator('[data-tab=book]').click();
  await second.getByRole('button', { name: '+ Código', exact: true }).click();
  await second.getByLabel('Nombre del código').fill('Código externo');
  await second.locator('#dialog').getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.locator('#notice')).toContainText('cambió en otra pestaña');
  await page.getByRole('button', { name: 'Guardar cita y codificación' }).click();
  await expect(page.locator('#notice')).toContainText('No se guardaron los cambios');
  await expect(page.getByLabel('Memo de la cita (opcional)')).toHaveValue('Borrador local');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-tab=book]').click();
  await expect(page.locator('#workspace')).toContainText('Código externo');
});

test('cambios en otro proyecto no bloquean la codificación actual', async ({ page, context }) => {
  await page.goto('/');
  await createProject(page, 'Proyecto independiente');
  await page.getByRole('link', { name: 'TRAMA-QDA, inicio' }).click();
  await page.getByRole('button', { name: 'Explorar un ejemplo' }).click();
  await page.locator('#transcript p[data-start]').first().evaluate(p => {
    const range = document.createRange();
    range.selectNodeContents(p);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    p.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await page.locator('#coding-form input[name=codeIds]').first().check();
  await page.getByLabel('Memo de la cita (opcional)').fill('Borrador independiente');
  const second = await context.newPage();
  await second.goto(page.url());
  await second.getByRole('button', { name: 'Abrir proyecto Proyecto independiente' }).click();
  await second.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await second.getByLabel('Nombre del proyecto').fill('Proyecto independiente actualizado');
  await second.locator('#dialog').getByRole('button', { name: 'Guardar ajustes' }).click();
  await expect(page.locator('#project-select')).toContainText('Proyecto independiente actualizado');
  await expect(page.locator('#notice')).not.toContainText('cambió en otra pestaña');
  await page.getByRole('button', { name: 'Guardar cita y codificación' }).click();
  await expect(page.locator('#notice')).toContainText('Cita y códigos guardados');
});
