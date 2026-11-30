import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateFeedback, parseFeedback, exportFeedback, feedbackCsv, mergeFeedback } from '../src/feedback.js';

const report = () => ({
  id: '550e8400-e29b-41d4-a716-446655440000', createdAt: '2026-01-02T03:04:05.000Z',
  submissionVersion: '1.0.4', participant: 'P1', type: 'Sugerencia', task: 'Buscar',
  description: '=Texto; "citado"', result: 'Más claro', status: 'No determinado',
  timing: 'Retrospectiva', period: '', experienceVersion: '1.0.1', releaseVersion: '1.0.1',
  releaseId: '1.0.1:0', releaseText: 'Una novedad', attachments: [],
});

test('feedback JSON is distinct, validated and deduplicated without overwrites', () => {
  const r = validateFeedback(report());
  const existing = [{ id: r.id, report: r, origin: 'Local', importedAt: '' }];
  const exported = exportFeedback(existing);
  assert.deepEqual(parseFeedback(exported), [r]);
  assert.deepEqual(mergeFeedback(existing, [r, r], '2026-01-03T00:00:00.000Z').put, []);
  const newReport = { ...r, id: '550e8400-e29b-41d4-a716-446655440001' };
  assert.throws(() => mergeFeedback(existing, [newReport, { ...r, description: 'Distinto' }], 'now'), /Conflicto/);
  assert.throws(() => parseFeedback(JSON.stringify({ schemaVersion: 1, projectId: 'p', proposals: [] })), /respaldo de feedback/);
  assert.throws(() => validateFeedback({ ...r, experienceVersion: 'no recuerdo' }), /versiones válidas/);
  assert.throws(() => validateFeedback({ ...r, releaseId: '1.0.2:0' }), /referencia/);
  assert.throws(() => validateFeedback({ ...r, attachments: [{ name: 'Imagen 1.png', data: 'data:image/png;base64,SG9sYQ==' }] }), /PNG/);
  assert.throws(() => validateFeedback({ ...r, extra: 'datos externos' }), /campos inválidos/);
});

test('feedback CSV protects formulas and quotes without adding corpus', () => {
  const r = report();
  const output = feedbackCsv([{ id: r.id, report: r, origin: 'Local', importedAt: '' }]);
  assert.match(output, /^﻿/);
  assert.match(output, /"'=Texto; ""citado"""/);
  assert.match(output, /Cantidad imágenes/);
  assert.doesNotMatch(output, /transcripción ficticia/);
});
