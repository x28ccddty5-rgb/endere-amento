import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStockBalanceHistoryPdfRow,
  createStockBalanceHistorySpreadsheetRow,
  getStockBalanceHistoryPdfHeaders,
} from '../src/lib/stockBalanceHistoryExportProjection.ts';

const record = {
  reference: '33101G',
  description: 'Prato raso stoneware',
  pieces_e1: 120,
  pieces_e2: 240,
  pieces_e3: 360,
  total_pieces: 720,
  occupied_addresses: 18,
  is_unidentified: false,
  created_at: '2026-12-12T23:00:00.000Z',
};

const formatNumber = value => Number(value || 0).toLocaleString('pt-BR');
const formatTimestamp = value => value ? '12/12/2026 20:00' : '-';

test('daily history PDF body has exactly the same number of cells as its advanced headers', () => {
  const headers = getStockBalanceHistoryPdfHeaders(true);
  const body = createStockBalanceHistoryPdfRow(record, true, formatNumber, formatTimestamp);
  assert.equal(headers.length, 9);
  assert.equal(body.length, headers.length);
  assert.deepEqual(body, [
    '33101G', 'Prato raso stoneware', 'Identificada', '12/12/2026 20:00',
    '120', '240', '360', '720', '18',
  ]);
});

test('daily history mobile PDF projection retains seven matching columns', () => {
  const headers = getStockBalanceHistoryPdfHeaders(false);
  const body = createStockBalanceHistoryPdfRow(record, false, formatNumber, formatTimestamp);
  assert.equal(headers.length, 7);
  assert.equal(body.length, headers.length);
});

test('daily history XLSX advanced projection contains only expected business fields', () => {
  const row = createStockBalanceHistorySpreadsheetRow(record, true);
  assert.deepEqual(Object.keys(row), [
    'Referencia', 'Descricao', 'Situacao_Referencia', 'Capturado_Em',
    'Saldo_E1_Pecas', 'Saldo_E2_Pecas', 'Saldo_E3_Pecas', 'Saldo_Total_Pecas', 'Posicoes_Com_Saldo',
  ]);
  assert.equal(row.Saldo_Total_Pecas, 720);
  assert.equal(Object.hasOwn(row, 'slot_id'), false);
});
