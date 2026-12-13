import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStockSearchSpreadsheetRow,
  createStockSearchPdfRow,
  getStockSearchPdfHeaders,
  getStockSearchExportColumns,
} from '../src/lib/stockSearchExportProjection.ts';
import { applyAdvancedTableFilters } from '../src/lib/advancedTableModel.ts';
import { STOCK_SEARCH_TABLE_COLUMNS } from '../src/lib/advancedTableColumns.ts';

const slot = {
  id: '2-19-B1::ITEM::12345G::outra',
  estoque: '2',
  modulo: '19',
  posicao: 'B1',
  referencia: '12345G',
  descricao: 'Produto de teste',
  saldo: 250,
  dataChacote: '2026-10-20',
  ultimaData: '2026-10-28',
  ultimaHora: '14:30',
  ultimoResponsavel: 'Operador Teste',
  galpao: '3',
  restricao: 'outra',
  observacao: 'Informação interna',
};

const expectedHeaders = [
  'Estoque', 'Módulo/Rua', 'Posição', 'SKU', 'Descrição', 'Saldo',
  'Data Chacote', 'Última Movimentação', 'Responsável', 'Galpão', 'Restrição', 'Observação',
];

test('XLSX exports the fixed operational projection and never exposes the technical slot ID', () => {
  const row = createStockSearchSpreadsheetRow(slot);
  assert.deepEqual(Object.keys(row), [
    'Estoque', 'Modulo_Rua', 'Posicao', 'Referencia_SKU', 'Descricao_Produto',
    'Saldo_Pecas', 'Data_Chacote', 'Ultima_Movimentacao', 'Ultimo_Responsavel',
    'Galpao', 'Restricao', 'Observacao',
  ]);
  assert.equal(row.Referencia_SKU, '12345G');
  assert.equal(row.Modulo_Rua, '19');
  assert.equal(row.Ultima_Movimentacao, '2026-10-28 14:30');
  assert.equal(row.Saldo_Pecas, 250);
  assert.equal(row.Galpao, '3');
  assert.equal(Object.hasOwn(row, 'id'), false);
  assert.equal(Object.hasOwn(row, 'ID'), false);
});

test('PDF and XLSX expose the same 12 operational fields in the same logical order', () => {
  const pdfRow = createStockSearchPdfRow(slot);
  assert.deepEqual(getStockSearchPdfHeaders(), expectedHeaders);
  assert.equal(pdfRow.length, expectedHeaders.length);
  assert.equal(Object.keys(createStockSearchSpreadsheetRow(slot)).length, expectedHeaders.length);
  assert.deepEqual(pdfRow, [
    'E2', '19', 'B1', '12345G', 'Produto de teste', '250',
    '2026-10-20', '2026-10-28 14:30', 'Operador Teste', '3', 'outra', 'Informação interna',
  ]);
});

test('restriction label preserves the operational rule for warehouse 12', () => {
  assert.equal(createStockSearchSpreadsheetRow({ ...slot, galpao: '12', restricao: 'nenhuma' }).Restricao, 'autorizacao');
  assert.equal(createStockSearchPdfRow({ ...slot, galpao: '12', restricao: 'nenhuma' })[10], 'autorizacao');
});


test('XLSX and PDF exports use only the visible columns in the same order as the table', () => {
  const options = {
    visibleColumnKeys: ['estoque', 'modulo', 'referencia', 'saldo'],
    showStockDetails: true,
    showSlotMetadata: false,
  };
  const spreadsheetRow = createStockSearchSpreadsheetRow(slot, options);
  const pdfHeaders = getStockSearchPdfHeaders(options);
  const pdfRow = createStockSearchPdfRow(slot, options);

  assert.deepEqual(Object.keys(spreadsheetRow), [
    'Estoque', 'Modulo_Rua', 'Referencia_SKU', 'Saldo_Pecas',
  ]);
  assert.deepEqual(pdfHeaders, ['Estoque', 'Módulo/Rua', 'SKU', 'Saldo']);
  assert.equal(pdfRow.length, pdfHeaders.length);
  assert.deepEqual(getStockSearchExportColumns(options).map(column => column.key), [
    'estoque', 'modulo', 'referencia', 'saldo',
  ]);
});

test('exported rows remain the same filtered subset used by the Pesquisa de Estoque model', () => {
  const secondSlot = { ...slot, id: '2-20-A1::ITEM::999G::outra', referencia: '999G', modulo: '20' };
  const filters = [{ id: 'sku-filter', columnKey: 'referencia', operator: 'equals', value: '12345G' }];
  const filteredRows = applyAdvancedTableFilters(
    [slot, secondSlot],
    filters,
    STOCK_SEARCH_TABLE_COLUMNS,
    (row, key) => row[key],
  );
  const options = {
    visibleColumnKeys: ['referencia', 'saldo'],
    showStockDetails: true,
    showSlotMetadata: false,
  };

  assert.equal(filteredRows.length, 1);
  assert.equal(filteredRows[0].referencia, '12345G');
  const spreadsheetRows = filteredRows.map(row => createStockSearchSpreadsheetRow(row, options));
  const pdfRows = filteredRows.map(row => createStockSearchPdfRow(row, options));
  assert.deepEqual(spreadsheetRows, [{ Referencia_SKU: '12345G', Saldo_Pecas: 250 }]);
  assert.deepEqual(pdfRows, [['12345G', '250']]);
});

test('role visibility gates prevent metadata and stock-detail fields from entering exports', () => {
  const options = {
    visibleColumnKeys: ['estoque', 'galpao', 'modulo', 'restricao', 'descricao', 'saldo', 'dataChacote', 'ultimaMov'],
    showStockDetails: false,
    showSlotMetadata: false,
  };
  assert.deepEqual(Object.keys(createStockSearchSpreadsheetRow(slot, options)), [
    'Estoque', 'Modulo_Rua', 'Descricao_Produto',
  ]);
});
